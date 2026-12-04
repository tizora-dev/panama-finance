"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { planReducingRestructure } from "@/lib/loans/reducing-restructure";
import { rebuildReducingLoan, reducingInputFor } from "@/lib/loans/reducing-sync";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";

// Owner-only, under the loan's row lock, with a record in the loan's history and an audit-log entry.

export type ReducingRestructureResult = { ok: true } | { ok: false; error: string };

const schema = z.object({
  loanId: z.string().trim().min(1).max(36),
  reason: z.string().trim().min(3, "Give a reason for restructuring.").max(500),
  notes: z.string().trim().max(5000),
  instalmentAmount: z.string().trim().max(20),
  frequency: z.enum(["MONTHLY", "TWICE_MONTHLY", "WEEKLY", "FORTNIGHTLY"]),
  startDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the first new due date."),
  day1: z.number().int().min(0).max(31).optional(),
  day2: z.number().int().min(0).max(31).optional(),
});

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function restructureReducingLoan(input: unknown): Promise<ReducingRestructureResult> {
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

  const result = await db.$transaction(async (tx): Promise<ReducingRestructureResult> => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.id} AND companyId = ${found.companyId} FOR UPDATE`;
    // Penalty and schedule up to date first, so the new terms start from today's figures.
    await accrueLoan(tx, { companyId: found.companyId, loanId: found.id, rule, today });
    await rebuildReducingLoan(tx, found.id);

    const loan = await tx.cashLoan.findFirstOrThrow({
      where: { id: found.id, companyId: found.companyId },
      include: {
        instalments: { orderBy: { number: "asc" } },
        topUps: true,
        restructures: true,
      },
    });
    if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
      return { ok: false, error: "Only an active loan can be restructured." };
    }
    const base = reducingInputFor(loan);
    if (!base) return { ok: false, error: "This loan's schedule could not be worked out." };
    const plan = planReducingRestructure({ base, change: data, today });
    if (!plan.ok) return { ok: false, error: plan.error };

    let principalLeft = decimalToPaise(loan.principal);
    let interestDue = 0;
    let penaltyDue = 0;
    for (const item of loan.instalments) {
      principalLeft -= decimalToPaise(item.principalPaid);
      penaltyDue += Math.max(0, decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid));
      if (item.dueDate.toISOString().slice(0, 10) <= today) {
        interestDue += Math.max(
          0,
          decimalToPaise(item.interestDue) - decimalToPaise(item.interestPaid),
        );
      }
    }

    // A copy of the terms and schedule as they were, kept with the restructure record.
    const previousSchedule = JSON.stringify({
      instalments: loan.instalments.map((item) => ({
        number: item.number,
        dueDate: item.dueDate.toISOString().slice(0, 10),
        principalDue: item.principalDue.toString(),
        interestDue: item.interestDue.toString(),
        expectedAmount: item.expectedAmount.toString(),
        principalPaid: item.principalPaid.toString(),
        interestPaid: item.interestPaid.toString(),
      })),
    });

    await tx.loanRestructure.create({
      data: {
        companyId: loan.companyId,
        loanId: loan.id,
        restructuredOn: toDate(today),
        reason: data.reason,
        notes: data.notes || null,
        outstandingPrincipal: paiseToDecimalString(Math.max(0, principalLeft)),
        outstandingInterest: paiseToDecimalString(interestDue),
        outstandingPenalty: paiseToDecimalString(penaltyDue),
        carriedInterest: true,
        waivedPenalty: "0",
        newInterest: paiseToDecimalString(plan.value.interestPaise),
        newInstalments: plan.value.rows.length,
        previousSchedule,
        fromInstalment: plan.value.fromNumber,
        instalmentAmount: paiseToDecimalString(plan.value.instalmentPaise),
        frequency: data.frequency,
        firstDueDate: toDate(plan.value.firstDueDate),
        payDay1: plan.value.payDay1,
        payDay2: plan.value.payDay2,
        authorisedById: session.userId,
      },
    });
    await tx.cashLoan.update({ where: { id: loan.id }, data: { restructuredAt: new Date() } });
    await rebuildReducingLoan(tx, loan.id);

    await tx.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.restructured",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({
          reason: data.reason,
          outstandingPrincipal: paiseToDecimalString(Math.max(0, principalLeft)),
          newInstalments: plan.value.rows.length,
          fromInstalment: plan.value.fromNumber,
          instalment: paiseToDecimalString(plan.value.instalmentPaise),
          frequency: data.frequency,
          firstDueDate: plan.value.firstDueDate,
        }),
      },
    });
    return { ok: true };
  });

  if (!result.ok) return result;
  revalidatePath(`/cash-loans/${found.id}`);
  revalidatePath("/cash-loans");
  revalidatePath("/collections");
  revalidatePath("/");
  return { ok: true };
}
