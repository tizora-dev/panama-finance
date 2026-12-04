// Puts a payment's money onto a loan's instalments (and, when asked, carries an unpaid balance to the
// next instalment). Used when a payment is entered as confirmed, and when the Owner later confirms a
// pending one. Call it inside a transaction that already holds the loan's row lock.
//
// With `write: false` it only works out whether the payment can be applied (a dry run).

import type { Prisma } from "@/generated/prisma/client";
import type { Result } from "@/lib/loans/schedule";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";
import {
  allocateManual,
  allocatePayment,
  type AllocationLine,
  type AllocationResult,
  type ManualEntry,
  type OpenInstalment,
} from "@/lib/payments/allocate";
import { applyPayment, type CarryInstalment, type CarryMove } from "@/lib/payments/carry";
import { allocateReducingPayment } from "@/lib/loans/reducing";
import { rebuildReducingLoan, reducingRowsFor } from "@/lib/loans/reducing-sync";
import { formatDate } from "@/lib/loans/summary";
import { nowLocalIn } from "@/lib/time";

type Tx = Prisma.TransactionClient;

type LoanWithInstalments = Prisma.CashLoanGetPayload<{ include: { instalments: true } }>;

export type SettleInput = {
  companyId: string;
  loan: LoanWithInstalments;
  amountPaise: number;
  firstInstalment: number | null;
  carryForward: boolean;
  /** The Owner's own split of the money. When set, the usual order is not used. */
  manual?: ManualEntry[] | null;
  /** The Owner does not charge the rest of the interest on the instalment being paid. */
  waiveInterest?: boolean;
  /** Needed when writing. */
  paymentId?: string;
  receiptNumber: string;
  actorUserId: string;
  write: boolean;
  /** The day the money was received (YYYY-MM-DD, company calendar); today when left out. */
  paidOn?: string;
};

export type Settled = {
  lines: AllocationLine[];
  moves: CarryMove[];
  outstandingAfterPaise: number;
  /** Interest given up with this payment. */
  waivedPaise: number;
};

const toCarry = (item: LoanWithInstalments["instalments"][number]): CarryInstalment => ({
  id: item.id,
  number: item.number,
  principalDuePaise: decimalToPaise(item.principalDue),
  interestDuePaise: decimalToPaise(item.interestDue),
  penaltyPaise: decimalToPaise(item.penalty),
  principalPaidPaise: decimalToPaise(item.principalPaid),
  interestPaidPaise: decimalToPaise(item.interestPaid),
  penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
  replaced: item.supersededAt !== null,
});

/**
 * A reducing-balance loan as it stood on the day of the payment, so money entered late counts as
 * it would have on that day. Only held in memory: the schedule is worked out again after saving.
 */
async function asOfPaymentDay(
  tx: Tx,
  input: SettleInput & { paidOn: string },
): Promise<Result<LoanWithInstalments>> {
  const { loan } = input;
  const later = await tx.payment.findMany({
    where: { cashLoanId: loan.id, status: "CONFIRMED", isOpening: false },
    select: { receiptNumber: true, paidAt: true },
    orderBy: { paidAt: "desc" },
    take: 1,
  });
  const company = await tx.company.findUniqueOrThrow({
    where: { id: loan.companyId },
    select: { timezone: true },
  });
  // A payment dated ahead was received on or before today, so it counts as today's here. Without
  // this the schedule would be worked out for a day that has not come, and later entries refused.
  const today = nowLocalIn(company.timezone).slice(0, 10);
  const capped = (day: string) => (day > today ? today : day);
  const latest = later[0] ? nowLocalIn(company.timezone, later[0].paidAt).slice(0, 10) : null;
  if (latest && capped(latest) > capped(input.paidOn)) {
    return {
      ok: false,
      error: `A later payment (${later[0].receiptNumber}, ${formatDate(latest)}) is already entered. Reverse it first, then enter the payments oldest first.`,
    };
  }
  const full = await tx.cashLoan.findUniqueOrThrow({
    where: { id: loan.id },
    include: { instalments: { orderBy: { number: "asc" } }, topUps: true, restructures: true },
  });
  const rows = reducingRowsFor(full, capped(input.paidOn));
  if (!rows) return { ok: true, value: loan };
  const byNumber = new Map(rows.map((row) => [row.number, row]));
  return {
    ok: true,
    value: {
      ...loan,
      instalments: loan.instalments.map((item) => {
        const row = byNumber.get(item.number);
        // An instalment the schedule of that day did not need owes only what is paid on it.
        const principal = row ? paiseToDecimalString(row.principalPaise) : item.principalPaid;
        const interest = row ? paiseToDecimalString(row.interestPaise) : item.interestPaid;
        return {
          ...item,
          principalDue: principal as typeof item.principalDue,
          interestDue: interest as typeof item.interestDue,
        };
      }),
    },
  };
}

export async function settlePayment(tx: Tx, input: SettleInput): Promise<Result<Settled>> {
  const { companyId } = input;
  let { loan } = input;
  if (loan.interestMethod === "REDUCING" && input.paidOn) {
    const then = await asOfPaymentDay(tx, { ...input, paidOn: input.paidOn });
    if (!then.ok) return then;
    loan = then.value;
  }

  const open: OpenInstalment[] = loan.instalments.map((item) => ({
    id: item.id,
    number: item.number,
    penaltyLeftPaise: Math.max(0, decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid)),
    interestLeftPaise: Math.max(
      0,
      decimalToPaise(item.interestDue) - decimalToPaise(item.interestPaid),
    ),
    principalLeftPaise: Math.max(
      0,
      decimalToPaise(item.principalDue) - decimalToPaise(item.principalPaid),
    ),
  }));
  const reducing = loan.interestMethod === "REDUCING";
  // Reducing-balance loans: interest first, anything more goes to principal (see reducing.ts).
  let extraPrincipal: { instalmentId: string; paise: number } | null = null;
  let allocation: AllocationResult;
  if (reducing) {
    const manual = input.manual && input.manual.length > 0 ? input.manual : null;
    const reduced = allocateReducingPayment({
      open,
      amountPaise: input.amountPaise,
      manual: manual
        ? {
            penaltyPaise: manual.reduce((sum, row) => sum + row.penaltyPaise, 0),
            interestPaise: manual.reduce((sum, row) => sum + row.interestPaise, 0),
            principalPaise: manual.reduce((sum, row) => sum + row.principalPaise, 0),
          }
        : null,
    });
    if (!reduced.ok) return { ok: false, error: reduced.error };
    allocation = {
      ok: true,
      lines: reduced.value.lines,
      outstandingPaise: reduced.value.payoffPaise,
    };
    extraPrincipal = reduced.value.extra;
  } else {
    allocation =
      input.manual && input.manual.length > 0
        ? allocateManual({
            amountPaise: input.amountPaise,
            instalments: open,
            entries: input.manual,
          })
        : allocatePayment({
            amountPaise: input.amountPaise,
            instalments: open,
            firstNumber: input.firstInstalment,
          });
  }
  if (!allocation.ok) return { ok: false, error: allocation.error };

  // Interest given up: what is still due on the oldest open instalment after this payment.
  let waived: { instalmentId: string; paise: number } | null = null;
  if (input.waiveInterest) {
    const target = [...open]
      .sort((a, b) => a.number - b.number)
      .find((item) => item.interestLeftPaise + item.principalLeftPaise > 0);
    const line = allocation.lines.find((item) => item.instalmentId === target?.id);
    const paise = (target?.interestLeftPaise ?? 0) - (line?.interestPaise ?? 0);
    if (!target || !line || paise <= 0) {
      return { ok: false, error: "There is no interest left to waive on the instalment paid." };
    }
    waived = { instalmentId: target.id, paise };
  }

  const applied = applyPayment({
    instalments: loan.instalments.map((item) => {
      const carry = toCarry(item);
      // Money above what was planned lowers the balance, so the instalment now owes that much more principal.
      if (extraPrincipal && item.id === extraPrincipal.instalmentId) {
        carry.principalDuePaise += extraPrincipal.paise;
      }
      if (waived && item.id === waived.instalmentId) carry.interestDuePaise -= waived.paise;
      return carry;
    }),
    lines: allocation.lines,
    // An unpaid balance is not moved when the Owner has split the money by hand, or on a reducing
    // loan (its unpaid interest moves on by itself when the period ends).
    carryForward:
      reducing || (input.manual && input.manual.length > 0) ? false : input.carryForward,
  });
  if (!applied.ok) return { ok: false, error: applied.error };

  const settled: Settled = {
    lines: allocation.lines,
    moves: applied.value.moves,
    outstandingAfterPaise: allocation.outstandingPaise - input.amountPaise - (waived?.paise ?? 0),
    waivedPaise: waived?.paise ?? 0,
  };
  if (!input.write) return { ok: true, value: settled };
  if (!input.paymentId) throw new Error("settlePayment needs a paymentId to write.");
  const paymentId = input.paymentId;

  for (const line of allocation.lines) {
    await tx.paymentAllocation.create({
      data: {
        companyId,
        paymentId,
        instalmentId: line.instalmentId,
        penalty: paiseToDecimalString(line.penaltyPaise),
        interest: paiseToDecimalString(line.interestPaise),
        principal: paiseToDecimalString(line.principalPaise),
        interestWaived: paiseToDecimalString(
          waived?.instalmentId === line.instalmentId ? waived.paise : 0,
        ),
      },
    });
  }

  // Save every instalment the payment or the carry changed.
  const before = new Map(loan.instalments.map((item) => [item.id, toCarry(item)]));
  for (const item of applied.value.instalments) {
    if (JSON.stringify(before.get(item.id)) === JSON.stringify(item)) continue;
    await tx.loanInstalment.update({
      where: { id: item.id },
      data: {
        principalDue: paiseToDecimalString(item.principalDuePaise),
        interestDue: paiseToDecimalString(item.interestDuePaise),
        expectedAmount: paiseToDecimalString(item.principalDuePaise + item.interestDuePaise),
        penalty: paiseToDecimalString(item.penaltyPaise),
        principalPaid: paiseToDecimalString(item.principalPaidPaise),
        interestPaid: paiseToDecimalString(item.interestPaidPaise),
        penaltyPaid: paiseToDecimalString(item.penaltyPaidPaise),
        amountReceived: paiseToDecimalString(
          item.principalPaidPaise + item.interestPaidPaise + item.penaltyPaidPaise,
        ),
      },
    });
  }

  for (const move of applied.value.moves) {
    await tx.instalmentCarryForward.create({
      data: {
        companyId,
        loanId: loan.id,
        paymentId,
        fromInstalmentId: move.fromId,
        toInstalmentId: move.toId,
        principal: paiseToDecimalString(move.principalPaise),
        interest: paiseToDecimalString(move.interestPaise),
        penalty: paiseToDecimalString(move.penaltyPaise),
      },
    });
    // Keep "penalty = sum of the penalty entries" true on both instalments.
    if (move.penaltyPaise > 0) {
      await tx.penaltyEntry.createMany({
        data: [
          {
            companyId,
            loanId: loan.id,
            instalmentId: move.fromId,
            type: "CARRIED" as const,
            amount: paiseToDecimalString(-move.penaltyPaise),
            reason: `Carried to instalment ${move.toNumber} (${input.receiptNumber})`,
            createdById: input.actorUserId,
          },
          {
            companyId,
            loanId: loan.id,
            instalmentId: move.toId,
            type: "CARRIED" as const,
            amount: paiseToDecimalString(move.penaltyPaise),
            reason: `Carried from instalment ${move.fromNumber} (${input.receiptNumber})`,
            createdById: input.actorUserId,
          },
        ],
      });
    }
  }

  if (waived) {
    await tx.loanInstalment.update({
      where: { id: waived.instalmentId },
      data: { interestWaived: { increment: paiseToDecimalString(waived.paise) } },
    });
    // A flat loan's totals are fixed figures; a reducing loan's are worked out again just below.
    if (!reducing) {
      await tx.cashLoan.update({
        where: { id: loan.id },
        data: {
          interestAmount: { decrement: paiseToDecimalString(waived.paise) },
          totalPayable: { decrement: paiseToDecimalString(waived.paise) },
        },
      });
    }
  }

  // A reducing loan's remaining instalments (and interest) change with what was paid.
  if (reducing) await rebuildReducingLoan(tx, loan.id);

  // A loan with nothing left to pay is Completed.
  if (settled.outstandingAfterPaise === 0) {
    await tx.cashLoan.update({ where: { id: loan.id }, data: { status: "COMPLETED" } });
  }
  return { ok: true, value: settled };
}
