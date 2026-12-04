"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { rebuildReducingLoan } from "@/lib/loans/reducing-sync";
import { owedNow, planSettlement } from "@/lib/loans/settlement";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";

// A settlement gives up part of a debt, so it is Owner-only, runs under the old loan's row lock, and
// leaves a record plus audit-log entries. The old loan is closed as Settled; its schedule and
// payments stay as history. The agreed figure becomes a new loan, for which no money is given.

export type SettleResult = { ok: true; loanId: string } | { ok: false; error: string };

const schema = z.object({
  loanId: z.string().trim().min(1).max(36),
  agreedAmount: z.string().trim().max(20),
  rate: z.string().trim().max(10),
  frequency: z.enum(["MONTHLY", "WEEKLY", "FORTNIGHTLY"]),
  instalmentAmount: z.string().trim().max(20),
  firstDueDate: z.string().trim().max(10),
  reason: z.string().trim().min(3, "Write why the loan is being settled.").max(500),
});

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function settleLoan(input: unknown): Promise<SettleResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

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

  // The new loan takes the next number in the company; a rare clash is retried with a fresh one.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await db.$transaction(async (tx): Promise<SettleResult> => {
        await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.id} AND companyId = ${found.companyId} FOR UPDATE`;
        // Penalty and reducing-balance interest up to date first, so the figures are today's.
        await accrueLoan(tx, { companyId: found.companyId, loanId: found.id, rule, today });
        await rebuildReducingLoan(tx, found.id);

        const old = await tx.cashLoan.findFirstOrThrow({
          where: { id: found.id, companyId: found.companyId },
          include: {
            instalments: true,
            payments: { where: { status: "PENDING" }, select: { id: true } },
          },
        });
        if (old.kind !== "CASH") {
          return { ok: false, error: "Settlement is only for cash loans." };
        }
        if (old.status !== "ACTIVE" && old.status !== "OVERDUE") {
          return { ok: false, error: "Only a loan that is still running can be settled." };
        }
        if (old.payments.length > 0) {
          return {
            ok: false,
            error:
              "A payment on this loan is waiting for confirmation. Confirm or reject it first.",
          };
        }

        const owed = owedNow(
          old.instalments.map((item) => ({
            number: item.number,
            principalDuePaise: decimalToPaise(item.principalDue),
            interestDuePaise: decimalToPaise(item.interestDue),
            penaltyPaise: decimalToPaise(item.penalty),
            principalPaidPaise: decimalToPaise(item.principalPaid),
            interestPaidPaise: decimalToPaise(item.interestPaid),
            penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
          })),
          old.interestMethod === "REDUCING",
        );
        const planned = planSettlement({ ...data, owed, today });
        if (!planned.ok) return { ok: false, error: planned.error };
        const { agreedPaise, waivedPaise, rate, plan } = planned.value;

        const codes = await tx.cashLoan.findMany({
          where: { companyId: old.companyId, kind: "CASH" },
          select: { code: true },
        });
        const code = nextCode(
          "CL",
          codes.map((row) => row.code),
        );
        const created = await tx.cashLoan.create({
          data: {
            companyId: old.companyId,
            customerId: old.customerId,
            code,
            principal: paiseToDecimalString(agreedPaise),
            disbursementDate: toDate(today),
            disbursementMethod: "CASH",
            interestType: rate ? "PERCENT_OF_LOAN" : "FIXED_AMOUNT",
            interestMethod: rate ? "REDUCING" : "FLAT",
            interestRate: rate,
            interestAmount: paiseToDecimalString(plan.interestPaise),
            totalPayable: paiseToDecimalString(plan.totalPayablePaise),
            numberOfInstalments: plan.rows.length,
            instalmentAmount: paiseToDecimalString(plan.instalmentPaise),
            frequency: data.frequency,
            payDay1: data.frequency === "MONTHLY" ? Number(plan.rows[0].dueDate.slice(8)) : null,
            firstDueDate: toDate(plan.rows[0].dueDate),
            notes: `Settlement of ${old.code}. No money was given.`,
            // A settlement is a figure both agreed to; the Owner can turn a penalty on later.
            penaltyCustom: true,
            penaltyCustomOn: false,
            penaltyCustomReason: "Settlement loan: no penalty",
            createdById: session.userId,
          },
        });
        await tx.loanInstalment.createMany({
          data: plan.rows.map((row) => ({
            companyId: old.companyId,
            loanId: created.id,
            number: row.number,
            dueDate: toDate(row.dueDate),
            principalDue: paiseToDecimalString(row.principalPaise),
            interestDue: paiseToDecimalString(row.interestPaise),
            expectedAmount: paiseToDecimalString(row.expectedPaise),
          })),
        });

        await tx.loanSettlement.create({
          data: {
            companyId: old.companyId,
            oldLoanId: old.id,
            newLoanId: created.id,
            settledOn: toDate(today),
            outstandingPrincipal: paiseToDecimalString(owed.principalPaise),
            outstandingInterest: paiseToDecimalString(owed.interestPaise),
            outstandingPenalty: paiseToDecimalString(owed.penaltyPaise),
            agreedAmount: paiseToDecimalString(agreedPaise),
            waivedAmount: paiseToDecimalString(waivedPaise),
            reason: data.reason,
            authorisedById: session.userId,
          },
        });
        await tx.cashLoan.update({ where: { id: old.id }, data: { status: "SETTLED" } });

        await tx.auditLog.create({
          data: {
            companyId: old.companyId,
            actorUserId: session.userId,
            action: "loan.settled",
            entityType: "cash_loan",
            entityId: old.id,
            details: JSON.stringify({
              code: old.code,
              newCode: code,
              owed: paiseToDecimalString(owed.totalPaise),
              agreed: paiseToDecimalString(agreedPaise),
              waived: paiseToDecimalString(waivedPaise),
              reason: data.reason,
            }),
          },
        });
        await tx.auditLog.create({
          data: {
            companyId: old.companyId,
            actorUserId: session.userId,
            action: "loan.created",
            entityType: "cash_loan",
            entityId: created.id,
            details: JSON.stringify({
              code,
              kind: "CASH",
              customerId: old.customerId,
              principal: paiseToDecimalString(agreedPaise),
              interest: paiseToDecimalString(plan.interestPaise),
              instalments: plan.rows.length,
              settlementOf: old.id,
            }),
          },
        });
        return { ok: true, loanId: created.id };
      });

      if (result.ok) {
        revalidatePath(`/cash-loans/${found.id}`);
        revalidatePath("/cash-loans");
        revalidatePath("/collections");
        revalidatePath("/");
      }
      return result;
    } catch (error) {
      const clash =
        typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
      if (!clash) throw error;
    }
  }
  return { ok: false, error: "Could not create a loan number. Please try again." };
}
