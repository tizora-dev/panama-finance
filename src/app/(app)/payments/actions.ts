"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { balanceOf, todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString, parseMoneyToPaise } from "@/lib/money";
import { undoMove, type CarryInstalment } from "@/lib/payments/carry";
import type { ManualEntry } from "@/lib/payments/allocate";
import { rebuildReducingLoan } from "@/lib/loans/reducing-sync";
import { settlePayment, type Settled } from "@/lib/payments/settle";
import { BANKS } from "@/lib/payments/banks";
import { syncNotifications } from "@/lib/notifications/sync";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";
import { latestPaymentDay, localToUtc, nowLocalIn, PAYMENT_DAYS_AHEAD } from "@/lib/time";

// Owners and Collection Agents may both enter payments for companies they belong to.
// Only an Owner may reverse one. Access always comes from the signed-in user's memberships.

type Failure = { ok: false; error: string };

const createSchema = z.object({
  companySlug: z.string().trim().min(1).max(64),
  cashLoanId: z.string().trim().min(1).max(36),
  amount: z.string().trim().max(20),
  paidAtLocal: z.string().trim().max(16),
  method: z.enum(["CASH", "BANK_TRANSFER", "ONLINE", "CHEQUE"]),
  reference: z.string().trim().max(100),
  /** Bank transfer only: which of the company's banks received the money. */
  bank: z.enum(BANKS).optional(),
  collectedById: z.string().trim().max(36).optional(),
  firstInstalment: z.number().int().min(1).max(1000).nullable().optional(),
  carryForward: z.boolean().optional(),
  /** Owner only: the money split by hand, instalment by instalment (penalty, interest, principal). */
  manual: z
    .array(
      z.object({
        number: z.number().int().min(1).max(1000),
        penalty: z.string().trim().max(20),
        interest: z.string().trim().max(20),
        principal: z.string().trim().max(20),
      }),
    )
    .max(400)
    .optional(),
  /** Owner only: do not charge the rest of the interest (early payment). Needs a typed split. */
  waiveInterest: z.boolean().optional(),
  /** Owner only: the cheque has cleared / the online payment was checked, so confirm it now. */
  verifiedNow: z.boolean().optional(),
  notes: z.string().trim().max(2000),
});

export type CreatePaymentResult = { ok: true; paymentId: string; receiptNumber: string } | Failure;

/** The split saved with a pending payment (JSON), or null when the usual order is used. */
function storedSplit(text: string | null): ManualEntry[] | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? (value as ManualEntry[]) : null;
  } catch {
    return null;
  }
}

function isUniqueClash(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export async function createPayment(input: unknown): Promise<CreatePaymentResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the form and try again." };
  const data = parsed.data;

  const membership = session.companies.find((company) => company.slug === data.companySlug);
  if (!membership) return { ok: false, error: "You do not have access to this company." };
  if (!membership.permissions.enterPayments) {
    return { ok: false, error: "You do not have permission to enter payments." };
  }

  const carryForward = data.carryForward === true;
  if (carryForward && membership.role !== "OWNER") {
    return {
      ok: false,
      error: "Only the Owner can move an unpaid balance to the next instalment.",
    };
  }

  // The Owner may split the money by hand. Each figure is an amount in dollars; empty means zero.
  let manual: ManualEntry[] | null = null;
  if (data.manual && data.manual.length > 0) {
    if (membership.role !== "OWNER") {
      return { ok: false, error: "Only the Owner can split a payment by hand." };
    }
    if (carryForward) {
      return {
        ok: false,
        error: "A payment split by hand cannot also move an unpaid balance to the next instalment.",
      };
    }
    const entries: ManualEntry[] = [];
    for (const row of data.manual) {
      const penaltyPaise = row.penalty === "" ? 0 : parseMoneyToPaise(row.penalty);
      const interestPaise = row.interest === "" ? 0 : parseMoneyToPaise(row.interest);
      const principalPaise = row.principal === "" ? 0 : parseMoneyToPaise(row.principal);
      if (penaltyPaise === null || interestPaise === null || principalPaise === null) {
        return {
          ok: false,
          error: `Instalment ${row.number}: enter amounts such as 100 or 100.50.`,
        };
      }
      entries.push({ number: row.number, penaltyPaise, interestPaise, principalPaise });
    }
    manual = entries;
  }

  const amountPaise = parseMoneyToPaise(data.amount);
  if (amountPaise === null || amountPaise <= 0) {
    return { ok: false, error: "Enter the amount received, for example 5500." };
  }
  if (data.method === "CHEQUE" && !data.reference) {
    return { ok: false, error: "Enter the cheque number." };
  }
  if (data.method === "BANK_TRANSFER" && !data.bank) {
    return { ok: false, error: "Choose the bank that received the money." };
  }
  // A bank transfer keeps the bank's name with its reference.
  const reference =
    data.method === "BANK_TRANSFER"
      ? [data.bank, data.reference].filter(Boolean).join(" · ").slice(0, 100)
      : data.reference;
  // Cash, and a bank transfer entered by the Owner, are confirmed at once. A cheque or online
  // payment (and an Agent's bank transfer) is only confirmed after the Owner has checked it, unless
  // the Owner entering it says it is already verified.
  const owner = membership.role === "OWNER";
  const status: "CONFIRMED" | "PENDING" =
    data.method === "CASH" || (owner && (data.method === "BANK_TRANSFER" || data.verifiedNow))
      ? "CONFIRMED"
      : "PENDING";

  const waiveInterest = data.waiveInterest === true;
  if (waiveInterest) {
    if (!owner) return { ok: false, error: "Only the Owner can waive interest." };
    if (!manual) return { ok: false, error: "Type how much interest is taken first." };
    if (status === "PENDING") {
      return {
        ok: false,
        error: "Interest can be waived only on a payment that is confirmed at once.",
      };
    }
  }

  const company = await db.company.findUnique({
    where: { id: membership.id },
    select: { timezone: true },
  });
  const paidAt = localToUtc(data.paidAtLocal, company?.timezone ?? "Asia/Kolkata");
  if (!paidAt) return { ok: false, error: "Enter the date and time of the payment." };
  const todayThere = todayIn(company?.timezone ?? "Asia/Kolkata");
  if (data.paidAtLocal.slice(0, 10) > latestPaymentDay(todayThere)) {
    return {
      ok: false,
      error: `The payment date can be at most ${PAYMENT_DAYS_AHEAD} days ahead.`,
    };
  }

  // A Collection Agent is always the collector of their own entries. An Owner may name any active
  // member of the company (for example the agent who brought the money).
  let collectedById = session.userId;
  if (membership.role === "OWNER" && data.collectedById && data.collectedById !== session.userId) {
    const collector = await db.companyMembership.findFirst({
      where: { companyId: membership.id, userId: data.collectedById, isActive: true },
      select: { userId: true },
    });
    if (!collector) return { ok: false, error: "Choose a collector from this company." };
    collectedById = collector.userId;
  }

  // The company's penalty rule, so the penalty is up to date before the money is allocated.
  const penaltyRule = await loadRuleConfig(membership.id);
  const penaltyToday = todayIn(company?.timezone ?? "Asia/Kolkata");

  // The receipt number is the next number in this company. A rare clash is retried.
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.payment.findMany({
      where: { companyId: membership.id },
      select: { receiptNumber: true },
    });
    const receiptNumber = nextCode(
      "R",
      existing.map((row) => row.receiptNumber),
    );

    try {
      const result = await db.$transaction(async (tx) => {
        // Lock the loan row first so two payments entered at the same time cannot both use the
        // same unpaid balance.
        await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${data.cashLoanId} AND companyId = ${membership.id} FOR UPDATE`;

        await accrueLoan(tx, {
          companyId: membership.id,
          loanId: data.cashLoanId,
          rule: penaltyRule,
          today: penaltyToday,
        });

        const loan = await tx.cashLoan.findFirst({
          where: { id: data.cashLoanId, companyId: membership.id },
          include: { instalments: { orderBy: { number: "asc" } } },
        });
        if (!loan) return { ok: false, error: "Loan not found." } as const;
        if (membership.role === "AGENT") {
          const assigned = await tx.customerAssignment.count({
            where: {
              companyId: membership.id,
              customerId: loan.customerId,
              agentId: session.userId,
              endedAt: null,
            },
          });
          if (assigned === 0) {
            return { ok: false, error: "This customer is not assigned to you." } as const;
          }
        }
        if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
          return { ok: false, error: "This loan is not open for payments." } as const;
        }
        if (data.paidAtLocal.slice(0, 10) < loan.disbursementDate.toISOString().slice(0, 10)) {
          return {
            ok: false,
            error: "The payment date cannot be before the loan was disbursed.",
          } as const;
        }

        // A first check that the money can be applied (also for a pending payment), before saving.
        const dryRun = await settlePayment(tx, {
          companyId: membership.id,
          loan,
          amountPaise,
          firstInstalment: data.firstInstalment ?? null,
          carryForward,
          manual,
          waiveInterest,
          receiptNumber,
          actorUserId: session.userId,
          write: false,
          paidOn: data.paidAtLocal.slice(0, 10),
        });
        if (!dryRun.ok) return { ok: false, error: dryRun.error } as const;

        const payment = await tx.payment.create({
          data: {
            companyId: membership.id,
            customerId: loan.customerId,
            cashLoanId: loan.id,
            receiptNumber,
            paidAt,
            amount: paiseToDecimalString(amountPaise),
            method: data.method,
            reference: reference || null,
            collectedById,
            enteredById: session.userId,
            notes: data.notes || null,
            status,
            firstInstalment: data.firstInstalment ?? null,
            carryForward,
            manualAllocation: manual ? JSON.stringify(manual) : null,
          },
        });

        // A confirmed payment goes onto the loan now. A pending one waits for the Owner.
        let settled: Settled | null = null;
        if (status === "CONFIRMED") {
          const done = await settlePayment(tx, {
            companyId: membership.id,
            loan,
            amountPaise,
            firstInstalment: data.firstInstalment ?? null,
            carryForward,
            manual,
            waiveInterest,
            paymentId: payment.id,
            receiptNumber,
            actorUserId: session.userId,
            write: true,
            paidOn: data.paidAtLocal.slice(0, 10),
          });
          if (!done.ok) throw new Error(done.error);
          settled = done.value;
        }

        await tx.auditLog.create({
          data: {
            companyId: membership.id,
            actorUserId: session.userId,
            action: status === "PENDING" ? "payment.entered_pending" : "payment.created",
            entityType: "payment",
            entityId: payment.id,
            details: JSON.stringify({
              receiptNumber,
              loan: loan.code,
              amount: paiseToDecimalString(amountPaise),
              method: data.method,
              reference: reference || null,
              collectedById,
              status,
              splitByHand: manual !== null,
              ...(settled?.waivedPaise
                ? { interestWaived: paiseToDecimalString(settled.waivedPaise) }
                : {}),
              instalments: settled?.lines.map((line) => line.number) ?? [],
              carried: (settled?.moves ?? []).map((move) => ({
                from: move.fromNumber,
                to: move.toNumber,
                principal: paiseToDecimalString(move.principalPaise),
                interest: paiseToDecimalString(move.interestPaise),
                penalty: paiseToDecimalString(move.penaltyPaise),
              })),
            }),
          },
        });
        return { ok: true, paymentId: payment.id } as const;
      });

      if (!result.ok) return result;
      // Bring the alerts up to date now, so the Owner sees "awaiting confirmation" straight away.
      await syncNotifications(membership.id, { force: true });
      revalidatePath("/payments");
      revalidatePath("/cash-loans");
      revalidatePath(`/cash-loans/${data.cashLoanId}`);
      revalidatePath("/");
      return { ok: true, paymentId: result.paymentId, receiptNumber };
    } catch (error) {
      if (!isUniqueClash(error)) throw error;
    }
  }
  return { ok: false, error: "Could not create a receipt number. Please try again." };
}

const reverseSchema = z.object({
  paymentId: z.string().trim().min(1).max(36),
  reason: z.string().trim().min(3, "Give a reason for the reversal.").max(500),
});

export type ReversePaymentResult = { ok: true } | Failure;

/** Reverses a confirmed payment (Owner only). The payment stays in the history, marked Reversed. */
export async function reversePayment(input: unknown): Promise<ReversePaymentResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = reverseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }

  const owned = session.companies.filter((company) => company.role === "OWNER");
  const found = await db.payment.findFirst({
    where: { id: parsed.data.paymentId, companyId: { in: owned.map((company) => company.id) } },
    select: { id: true, companyId: true, cashLoanId: true },
  });
  if (!found) return { ok: false, error: "Only the Owner can reverse a payment." };

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.cashLoanId} AND companyId = ${found.companyId} FOR UPDATE`;

    const payment = await tx.payment.findFirst({
      where: { id: found.id, companyId: found.companyId },
      include: { allocations: true, loan: { select: { id: true, code: true, status: true } } },
    });
    if (!payment) return { ok: false, error: "Payment not found." } as const;
    if (payment.status !== "CONFIRMED") {
      return { ok: false, error: "This payment is already reversed." } as const;
    }

    // The settlement was agreed on these payments, so they can no longer change.
    if (payment.loan.status === "SETTLED") {
      return {
        ok: false,
        error: "This loan has been settled, so its payments cannot be reversed.",
      } as const;
    }

    // Work out the instalments as they will be after the reversal, before writing anything.
    const rows = await tx.loanInstalment.findMany({ where: { loanId: payment.loan.id } });
    const state = new Map<string, CarryInstalment>(
      rows.map((item) => [
        item.id,
        {
          id: item.id,
          number: item.number,
          principalDuePaise: decimalToPaise(item.principalDue),
          interestDuePaise: decimalToPaise(item.interestDue),
          penaltyPaise: decimalToPaise(item.penalty),
          principalPaidPaise: decimalToPaise(item.principalPaid),
          interestPaidPaise: decimalToPaise(item.interestPaid),
          penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
          replaced: item.supersededAt !== null,
        },
      ]),
    );
    const changed = new Set<string>();

    for (const allocation of payment.allocations) {
      const item = state.get(allocation.instalmentId)!;
      item.principalPaidPaise -= decimalToPaise(allocation.principal);
      item.interestPaidPaise -= decimalToPaise(allocation.interest);
      item.penaltyPaidPaise -= decimalToPaise(allocation.penalty);
      item.interestDuePaise += decimalToPaise(allocation.interestWaived);
      if (item.principalPaidPaise < 0 || item.interestPaidPaise < 0 || item.penaltyPaidPaise < 0) {
        throw new Error("Reversal would make an instalment negative; refusing.");
      }
      changed.add(item.id);
    }

    // Give back what the payment moved to a later instalment (latest move first).
    const carries = await tx.instalmentCarryForward.findMany({
      where: { paymentId: payment.id, companyId: payment.companyId, reversedAt: null },
      orderBy: { createdAt: "desc" },
    });
    for (const carry of carries) {
      const undone = undoMove(
        state.get(carry.fromInstalmentId)!,
        state.get(carry.toInstalmentId)!,
        {
          principalPaise: decimalToPaise(carry.principal),
          interestPaise: decimalToPaise(carry.interest),
          penaltyPaise: decimalToPaise(carry.penalty),
        },
      );
      if (!undone.ok) return { ok: false, error: undone.error } as const;
      state.set(carry.fromInstalmentId, undone.value.from);
      state.set(carry.toInstalmentId, undone.value.to);
      changed.add(carry.fromInstalmentId);
      changed.add(carry.toInstalmentId);
    }

    for (const id of changed) {
      const item = state.get(id)!;
      await tx.loanInstalment.update({
        where: { id },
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
    for (const allocation of payment.allocations) {
      const paise = decimalToPaise(allocation.interestWaived);
      if (paise === 0) continue;
      await tx.loanInstalment.update({
        where: { id: allocation.instalmentId },
        data: { interestWaived: { decrement: paiseToDecimalString(paise) } },
      });
      await tx.cashLoan.updateMany({
        where: { id: payment.loan.id, interestMethod: "FLAT" },
        data: {
          interestAmount: { increment: paiseToDecimalString(paise) },
          totalPayable: { increment: paiseToDecimalString(paise) },
        },
      });
    }
    for (const carry of carries) {
      await tx.instalmentCarryForward.update({
        where: { id: carry.id },
        data: { reversedAt: new Date() },
      });
      const penaltyPaise = decimalToPaise(carry.penalty);
      if (penaltyPaise > 0) {
        await tx.penaltyEntry.createMany({
          data: [
            {
              companyId: payment.companyId,
              loanId: payment.loan.id,
              instalmentId: carry.fromInstalmentId,
              type: "CARRIED" as const,
              amount: paiseToDecimalString(penaltyPaise),
              reason: `Move undone (${payment.receiptNumber} reversed)`,
              createdById: session.userId,
            },
            {
              companyId: payment.companyId,
              loanId: payment.loan.id,
              instalmentId: carry.toInstalmentId,
              type: "CARRIED" as const,
              amount: paiseToDecimalString(-penaltyPaise),
              reason: `Move undone (${payment.receiptNumber} reversed)`,
              createdById: session.userId,
            },
          ],
        });
      }
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "REVERSED",
        reversedAt: new Date(),
        reversedById: session.userId,
        reversalReason: parsed.data.reason,
      },
    });

    // A reducing-balance loan works its remaining instalments out again from what is now paid.
    await rebuildReducingLoan(tx, payment.loan.id);

    // A loan that was Completed has a balance again.
    if (payment.loan.status === "COMPLETED") {
      const instalments = await tx.loanInstalment.findMany({ where: { loanId: payment.loan.id } });
      const outstanding = instalments.reduce(
        (sum, item) =>
          sum +
          balanceOf({
            number: item.number,
            dueDate: "",
            expectedPaise: decimalToPaise(item.expectedAmount),
            receivedPaise: decimalToPaise(item.amountReceived),
            penaltyPaise: decimalToPaise(item.penalty),
          }),
        0,
      );
      if (outstanding > 0) {
        await tx.cashLoan.update({ where: { id: payment.loan.id }, data: { status: "ACTIVE" } });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: payment.companyId,
        actorUserId: session.userId,
        action: "payment.reversed",
        entityType: "payment",
        entityId: payment.id,
        details: JSON.stringify({
          receiptNumber: payment.receiptNumber,
          loan: payment.loan.code,
          amount: payment.amount.toString(),
          reason: parsed.data.reason,
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  await syncNotifications(found.companyId, { force: true });
  revalidatePath("/payments");
  revalidatePath(`/payments/${found.id}`);
  revalidatePath(`/cash-loans/${found.cashLoanId}`);
  revalidatePath("/");
  return { ok: true };
}

// ---- pending payments: confirm or reject (Owner only) ---------------------------------------

const confirmSchema = z.object({ paymentId: z.string().trim().min(1).max(36) });

const rejectSchema = z.object({
  paymentId: z.string().trim().min(1).max(36),
  reason: z
    .string()
    .trim()
    .min(3, "Say why it is rejected (for example: cheque bounced).")
    .max(500),
});

export type DecidePaymentResult = { ok: true } | Failure;

/** The pending payment, if the signed-in user is an Owner of its company. */
async function findPendingForOwner(
  session: NonNullable<Awaited<ReturnType<typeof getSession>>>,
  id: string,
) {
  const owned = session.companies.filter((company) => company.role === "OWNER");
  return db.payment.findFirst({
    where: { id, companyId: { in: owned.map((company) => company.id) } },
    select: { id: true, companyId: true, cashLoanId: true, status: true },
  });
}

/** Confirms a pending payment (the cheque cleared, the online money arrived): it now goes onto the loan. */
export async function confirmPayment(input: unknown): Promise<DecidePaymentResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the form and try again." };

  const found = await findPendingForOwner(session, parsed.data.paymentId);
  if (!found) return { ok: false, error: "Only the Owner can confirm a payment." };

  const company = await db.company.findUnique({
    where: { id: found.companyId },
    select: { timezone: true },
  });
  const rule = await loadRuleConfig(found.companyId);
  const today = todayIn(company?.timezone ?? "Asia/Kolkata");

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.cashLoanId} AND companyId = ${found.companyId} FOR UPDATE`;
    const payment = await tx.payment.findFirst({
      where: { id: found.id, companyId: found.companyId },
    });
    if (!payment || payment.status !== "PENDING") {
      return { ok: false, error: "This payment is not waiting for confirmation." } as const;
    }

    await accrueLoan(tx, { companyId: found.companyId, loanId: found.cashLoanId, rule, today });
    const loan = await tx.cashLoan.findFirst({
      where: { id: found.cashLoanId, companyId: found.companyId },
      include: { instalments: { orderBy: { number: "asc" } } },
    });
    if (!loan) return { ok: false, error: "Loan not found." } as const;
    if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
      return {
        ok: false,
        error: "The loan is no longer open for payments. Reject this payment instead.",
      } as const;
    }

    const settled = await settlePayment(tx, {
      companyId: found.companyId,
      loan,
      amountPaise: decimalToPaise(payment.amount),
      firstInstalment: payment.firstInstalment,
      carryForward: payment.carryForward,
      manual: storedSplit(payment.manualAllocation),
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      actorUserId: session.userId,
      write: true,
      paidOn: nowLocalIn(company?.timezone ?? "Asia/Kolkata", payment.paidAt).slice(0, 10),
    });
    if (!settled.ok) {
      return {
        ok: false,
        error: `${settled.error} Reject this payment, or fix the loan first.`,
      } as const;
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "CONFIRMED", decidedAt: new Date(), decidedById: session.userId },
    });
    await tx.auditLog.create({
      data: {
        companyId: found.companyId,
        actorUserId: session.userId,
        action: "payment.confirmed",
        entityType: "payment",
        entityId: payment.id,
        details: JSON.stringify({
          receiptNumber: payment.receiptNumber,
          loan: loan.code,
          amount: payment.amount.toString(),
          instalments: settled.value.lines.map((line) => line.number),
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  await syncNotifications(found.companyId, { force: true });
  revalidatePath("/payments");
  revalidatePath(`/payments/${found.id}`);
  revalidatePath(`/cash-loans/${found.cashLoanId}`);
  revalidatePath("/cash-loans");
  revalidatePath("/");
  return { ok: true };
}

/** Rejects a pending payment (the cheque bounced or the payment was not real). Nothing changes on the loan. */
export async function rejectPayment(input: unknown): Promise<DecidePaymentResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = rejectSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }

  const found = await findPendingForOwner(session, parsed.data.paymentId);
  if (!found) return { ok: false, error: "Only the Owner can reject a payment." };

  const result = await db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: found.id, companyId: found.companyId },
      include: { loan: { select: { code: true } } },
    });
    if (!payment || payment.status !== "PENDING") {
      return { ok: false, error: "This payment is not waiting for confirmation." } as const;
    }
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "BOUNCED",
        decidedAt: new Date(),
        decidedById: session.userId,
        decisionNote: parsed.data.reason,
      },
    });
    await tx.auditLog.create({
      data: {
        companyId: found.companyId,
        actorUserId: session.userId,
        action: "payment.rejected",
        entityType: "payment",
        entityId: payment.id,
        details: JSON.stringify({
          receiptNumber: payment.receiptNumber,
          loan: payment.loan.code,
          amount: payment.amount.toString(),
          reason: parsed.data.reason,
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  await syncNotifications(found.companyId, { force: true });
  revalidatePath("/payments");
  revalidatePath(`/payments/${found.id}`);
  revalidatePath("/");
  return { ok: true };
}
