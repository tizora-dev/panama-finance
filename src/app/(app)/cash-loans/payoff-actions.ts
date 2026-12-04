"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { payoffEntries, planPayoff } from "@/lib/loans/payoff";
import { rebuildReducingLoan } from "@/lib/loans/reducing-sync";
import { owedNow } from "@/lib/loans/settlement";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, formatPaise, paiseToDecimalString } from "@/lib/money";
import { syncNotifications } from "@/lib/notifications/sync";
import { settlePayment } from "@/lib/payments/settle";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";

// Paying a loan off today with a discount gives up part of a debt, so it is Owner-only and runs under
// the loan's row lock. The money becomes a confirmed payment with a receipt, the loan is closed as
// Settled (its schedule stays as history), and both are written to the audit log.

export type PayoffResult = { ok: true; paymentId: string } | { ok: false; error: string };

const schema = z.object({
  loanId: z.string().trim().min(1).max(36),
  by: z.enum(["DISCOUNT", "PERCENT", "PAYS"]),
  value: z.string().trim().max(20),
  /** What the screen showed, so a figure that has changed meanwhile is never saved unseen. */
  shownPaidPaise: z.number().int().positive(),
  method: z.enum(["CASH", "BANK_TRANSFER", "ONLINE", "CHEQUE"]),
  reference: z.string().trim().max(100),
  reason: z.string().trim().min(3, "Write why the discount is given.").max(300),
});

export async function payOffLoan(input: unknown): Promise<PayoffResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;
  if (data.method === "CHEQUE" && !data.reference) {
    return { ok: false, error: "Enter the cheque number." };
  }

  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const owned = session.companies.filter((company) => company.role === "OWNER").map((c) => c.id);
  const found = await db.cashLoan.findFirst({
    where: { id: data.loanId, companyId: { in: owned } },
    select: { id: true, companyId: true, company: { select: { timezone: true } } },
  });
  if (!found) return { ok: false, error: "Loan not found." };

  const today = todayIn(found.company.timezone);
  const rule = await loadRuleConfig(found.companyId);

  // The receipt takes the next number in the company; a rare clash is retried with a fresh one.
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.payment.findMany({
      where: { companyId: found.companyId },
      select: { receiptNumber: true },
    });
    const receiptNumber = nextCode(
      "R",
      existing.map((row) => row.receiptNumber),
    );
    try {
      const result = await db.$transaction(async (tx): Promise<PayoffResult> => {
        await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.id} AND companyId = ${found.companyId} FOR UPDATE`;
        // Penalty and reducing-balance interest up to date first, so the figures are today's.
        await accrueLoan(tx, { companyId: found.companyId, loanId: found.id, rule, today });
        await rebuildReducingLoan(tx, found.id);

        const loan = await tx.cashLoan.findFirstOrThrow({
          where: { id: found.id, companyId: found.companyId },
          include: {
            instalments: { orderBy: { number: "asc" } },
            payments: { where: { status: "PENDING" }, select: { id: true } },
          },
        });
        if (loan.kind !== "CASH") return { ok: false, error: "Settlement is only for cash loans." };
        if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
          return { ok: false, error: "Only a loan that is still running can be settled." };
        }
        if (loan.payments.length > 0) {
          return {
            ok: false,
            error:
              "A payment on this loan is waiting for confirmation. Confirm or reject it first.",
          };
        }

        const figures = loan.instalments.map((item) => ({
          id: item.id,
          number: item.number,
          principalDuePaise: decimalToPaise(item.principalDue),
          interestDuePaise: decimalToPaise(item.interestDue),
          penaltyPaise: decimalToPaise(item.penalty),
          principalPaidPaise: decimalToPaise(item.principalPaid),
          interestPaidPaise: decimalToPaise(item.interestPaid),
          penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
        }));
        const owed = owedNow(figures, loan.interestMethod === "REDUCING");
        const planned = planPayoff({ owed, by: data.by, value: data.value });
        if (!planned.ok) return { ok: false, error: planned.error };
        const plan = planned.value;
        if (plan.paidPaise !== data.shownPaidPaise) {
          return {
            ok: false,
            error: "What is owed has changed. Refresh the page and check the figures again.",
          };
        }

        const manual = payoffEntries(
          figures.map((item) => ({
            id: item.id,
            number: item.number,
            principalLeftPaise: Math.max(0, item.principalDuePaise - item.principalPaidPaise),
            interestLeftPaise: Math.max(0, item.interestDuePaise - item.interestPaidPaise),
            penaltyLeftPaise: Math.max(0, item.penaltyPaise - item.penaltyPaidPaise),
          })),
          plan,
        );
        const note = `Paid off today: ${formatPaise(owed.totalPaise)} owed, ${formatPaise(plan.paidPaise)} paid, ${formatPaise(plan.discountPaise)} discount. Receipt ${receiptNumber}. Reason: ${data.reason}.`;
        const payment = await tx.payment.create({
          data: {
            companyId: loan.companyId,
            customerId: loan.customerId,
            cashLoanId: loan.id,
            receiptNumber,
            paidAt: new Date(),
            amount: paiseToDecimalString(plan.paidPaise),
            method: data.method,
            reference: data.reference || null,
            collectedById: session.userId,
            enteredById: session.userId,
            notes: note,
            status: "CONFIRMED",
            manualAllocation: JSON.stringify(manual),
          },
        });
        const applied = await settlePayment(tx, {
          companyId: loan.companyId,
          loan,
          amountPaise: plan.paidPaise,
          firstInstalment: null,
          carryForward: false,
          manual,
          paymentId: payment.id,
          receiptNumber,
          actorUserId: session.userId,
          write: true,
          paidOn: today,
        });
        // Thrown, not returned, so the payment row above is rolled back with it.
        if (!applied.ok) throw new PayoffRefused(applied.error);

        await tx.cashLoan.update({
          where: { id: loan.id },
          data: { status: "SETTLED", closedAt: new Date(), closeReason: note.slice(0, 500) },
        });
        await tx.auditLog.create({
          data: {
            companyId: loan.companyId,
            actorUserId: session.userId,
            action: "payment.created",
            entityType: "payment",
            entityId: payment.id,
            details: JSON.stringify({
              receiptNumber,
              loan: loan.code,
              amount: paiseToDecimalString(plan.paidPaise),
              method: data.method,
              reference: data.reference || null,
              collectedById: session.userId,
              status: "CONFIRMED",
              splitByHand: false,
              instalments: applied.value.lines.map((line) => line.number),
              carried: [],
            }),
          },
        });
        await tx.auditLog.create({
          data: {
            companyId: loan.companyId,
            actorUserId: session.userId,
            action: "loan.settled",
            entityType: "cash_loan",
            entityId: loan.id,
            details: JSON.stringify({
              code: loan.code,
              receiptNumber,
              owed: paiseToDecimalString(owed.totalPaise),
              agreed: paiseToDecimalString(plan.paidPaise),
              waived: paiseToDecimalString(plan.discountPaise),
              principalGivenUp: paiseToDecimalString(plan.principalLostPaise),
              reason: data.reason,
            }),
          },
        });
        return { ok: true, paymentId: payment.id };
      });

      if (result.ok) {
        await syncNotifications(found.companyId, { force: true });
        revalidatePath(`/cash-loans/${found.id}`);
        revalidatePath("/cash-loans");
        revalidatePath("/payments");
        revalidatePath("/collections");
        revalidatePath("/");
      }
      return result;
    } catch (error) {
      if (error instanceof PayoffRefused) return { ok: false, error: error.message };
      const clash =
        typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
      if (!clash) throw error;
    }
  }
  return { ok: false, error: "Could not create a receipt number. Please try again." };
}

class PayoffRefused extends Error {}
