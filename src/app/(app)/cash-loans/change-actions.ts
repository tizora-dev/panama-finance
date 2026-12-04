"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { outstandingOf, planRestructure, type InstalmentFigures } from "@/lib/loans/restructure";
import { rebuildReducingLoan } from "@/lib/loans/reducing-sync";
import { owedNow } from "@/lib/loans/settlement";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";

// Restructuring and write-off change what a customer owes, so they are Owner-only, run under the
// loan's row lock, and always leave a record (the loan's history) and an audit-log entry.

type Failure = { ok: false; error: string };
export type ChangeResult = { ok: true } | Failure;

type InstalmentRow = {
  principalDue: { toString(): string };
  interestDue: { toString(): string };
  penalty: { toString(): string };
  principalPaid: { toString(): string };
  interestPaid: { toString(): string };
  penaltyPaid: { toString(): string };
};

function figuresOf(row: InstalmentRow): InstalmentFigures {
  return {
    principalDuePaise: decimalToPaise(row.principalDue),
    interestDuePaise: decimalToPaise(row.interestDue),
    penaltyPaise: decimalToPaise(row.penalty),
    principalPaidPaise: decimalToPaise(row.principalPaid),
    interestPaidPaise: decimalToPaise(row.interestPaid),
    penaltyPaidPaise: decimalToPaise(row.penaltyPaid),
  };
}

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** The loan (with its company's time zone) if the signed-in user owns the company; else null. */
async function ownedLoan(loanId: string) {
  const session = await getSession();
  if (!session) return { error: "Please sign in again." } as const;
  const owned = session.companies.filter((company) => company.role === "OWNER").map((c) => c.id);
  const loan = await db.cashLoan.findFirst({
    where: { id: loanId, companyId: { in: owned } },
    select: { id: true, companyId: true, company: { select: { timezone: true } } },
  });
  if (!loan) return { error: "Loan not found." } as const;
  return { session, loan } as const;
}

// ---------------------------------------------------------------------------------------------
// Restructure
// ---------------------------------------------------------------------------------------------

const restructureSchema = z.object({
  loanId: z.string().trim().min(1).max(36),
  reason: z.string().trim().min(3, "Give a reason for restructuring.").max(500),
  notes: z.string().trim().max(5000),
  carryOldInterest: z.boolean(),
  waivePenalty: z.boolean(),
  newInterestType: z.enum(["FIXED_AMOUNT", "PERCENT_OF_LOAN"]),
  newInterestValue: z.string().trim().max(20),
  frequency: z.enum(["MONTHLY", "TWICE_MONTHLY", "WEEKLY", "FORTNIGHTLY", "CUSTOM"]),
  count: z.number().int().min(0).max(1000),
  firstDueDate: z.string().trim().max(10),
  day1: z.number().int().min(0).max(31).optional(),
  day2: z.number().int().min(0).max(31).optional(),
  customDates: z.array(z.string().trim().max(10)).max(400).optional(),
});

export async function restructureLoan(input: unknown): Promise<ChangeResult> {
  const parsed = restructureSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

  const found = await ownedLoan(data.loanId);
  if (found.error !== undefined) return { ok: false, error: found.error };
  const { session, loan } = found;

  const today = todayIn(loan.company.timezone);
  const rule = await loadRuleConfig(loan.companyId);

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${loan.companyId} FOR UPDATE`;
    // Penalty up to date first, so what is carried or waived below is current.
    await accrueLoan(tx, { companyId: loan.companyId, loanId: loan.id, rule, today });

    const current = await tx.cashLoan.findFirstOrThrow({
      where: { id: loan.id, companyId: loan.companyId },
      include: { instalments: { orderBy: { number: "asc" } } },
    });
    if (current.status !== "ACTIVE" && current.status !== "OVERDUE") {
      return { ok: false, error: "Only an active loan can be restructured." } as const;
    }
    // Its schedule is worked out again from the loan's own terms, which would undo a restructure.
    if (current.interestMethod === "REDUCING") {
      return {
        ok: false,
        error: "A reducing-balance loan cannot be restructured. Use Refinance or Settlement.",
      } as const;
    }

    const outstanding = outstandingOf(current.instalments.map(figuresOf));
    const plan = planRestructure({
      outstanding,
      carryOldInterest: data.carryOldInterest,
      newInterestType: data.newInterestType,
      newInterestValue: data.newInterestValue,
      frequency: data.frequency,
      count: data.count,
      firstDueDate: data.firstDueDate,
      day1: data.day1,
      day2: data.day2,
      customDates: data.customDates,
      today,
    });
    if (!plan.ok) return { ok: false, error: plan.error } as const;

    // A copy of the loan and its schedule as they were, kept with the restructure record.
    const previousSchedule = JSON.stringify({
      loan: {
        frequency: current.frequency,
        payDay1: current.payDay1,
        payDay2: current.payDay2,
        numberOfInstalments: current.numberOfInstalments,
        instalmentAmount: current.instalmentAmount.toString(),
        interestAmount: current.interestAmount.toString(),
        totalPayable: current.totalPayable.toString(),
        interestType: current.interestType,
        interestRate: current.interestRate?.toString() ?? null,
      },
      instalments: current.instalments.map((item) => ({
        number: item.number,
        dueDate: item.dueDate.toISOString().slice(0, 10),
        principalDue: item.principalDue.toString(),
        interestDue: item.interestDue.toString(),
        expectedAmount: item.expectedAmount.toString(),
        principalPaid: item.principalPaid.toString(),
        interestPaid: item.interestPaid.toString(),
        penalty: item.penalty.toString(),
        penaltyPaid: item.penaltyPaid.toString(),
      })),
    });

    const now = new Date();
    let waivedPaise = 0;

    // The old instalments keep what has been paid; what was still unpaid moves to the new schedule.
    for (const item of current.instalments) {
      const figures = figuresOf(item);
      const unpaidPrincipal = Math.max(0, figures.principalDuePaise - figures.principalPaidPaise);
      const unpaidInterest = Math.max(0, figures.interestDuePaise - figures.interestPaidPaise);
      const unpaidPenalty = Math.max(0, figures.penaltyPaise - figures.penaltyPaidPaise);

      const data_: Record<string, unknown> = {};
      if (unpaidPrincipal > 0 || unpaidInterest > 0) {
        data_.principalDue = paiseToDecimalString(figures.principalPaidPaise);
        data_.interestDue = paiseToDecimalString(figures.interestPaidPaise);
        data_.expectedAmount = paiseToDecimalString(
          figures.principalPaidPaise + figures.interestPaidPaise,
        );
        data_.supersededAt = now;
      }
      if (data.waivePenalty && unpaidPenalty > 0) {
        await tx.penaltyEntry.create({
          data: {
            companyId: loan.companyId,
            loanId: loan.id,
            instalmentId: item.id,
            type: "WAIVED",
            amount: paiseToDecimalString(-unpaidPenalty),
            reason: "Waived when the loan was restructured",
            createdById: session.userId,
          },
        });
        data_.penalty = paiseToDecimalString(figures.penaltyPaidPaise);
        waivedPaise += unpaidPenalty;
      }
      if (Object.keys(data_).length > 0) {
        await tx.loanInstalment.update({ where: { id: item.id }, data: data_ });
      }
    }

    const lastNumber = current.instalments.reduce((max, item) => Math.max(max, item.number), 0);
    await tx.loanInstalment.createMany({
      data: plan.value.rows.map((row, index) => ({
        companyId: loan.companyId,
        loanId: loan.id,
        number: lastNumber + index + 1,
        dueDate: toDate(row.dueDate),
        principalDue: paiseToDecimalString(row.principalPaise),
        interestDue: paiseToDecimalString(row.interestPaise),
        expectedAmount: paiseToDecimalString(row.expectedPaise),
      })),
    });

    // The loan now describes the whole schedule: what was paid plus the new instalments.
    const all = await tx.loanInstalment.findMany({ where: { loanId: loan.id } });
    const interestTotal = all.reduce((sum, item) => sum + decimalToPaise(item.interestDue), 0);
    const expectedTotal = all.reduce((sum, item) => sum + decimalToPaise(item.expectedAmount), 0);
    await tx.cashLoan.update({
      where: { id: loan.id },
      data: {
        frequency: data.frequency,
        payDay1:
          data.frequency === "CUSTOM"
            ? null
            : data.frequency === "MONTHLY"
              ? Number(plan.value.rows[0].dueDate.slice(8))
              : (data.day1 ?? null),
        payDay2: data.frequency === "TWICE_MONTHLY" ? (data.day2 ?? null) : null,
        numberOfInstalments: all.length,
        instalmentAmount: paiseToDecimalString(plan.value.instalmentPaise),
        interestAmount: paiseToDecimalString(interestTotal),
        totalPayable: paiseToDecimalString(expectedTotal),
        restructuredAt: now,
      },
    });

    await tx.loanRestructure.create({
      data: {
        companyId: loan.companyId,
        loanId: loan.id,
        restructuredOn: toDate(today),
        reason: data.reason,
        notes: data.notes || null,
        outstandingPrincipal: paiseToDecimalString(outstanding.principalPaise),
        outstandingInterest: paiseToDecimalString(outstanding.interestPaise),
        outstandingPenalty: paiseToDecimalString(outstanding.penaltyPaise),
        carriedInterest: data.carryOldInterest,
        waivedPenalty: paiseToDecimalString(waivedPaise),
        newInterest: paiseToDecimalString(plan.value.newInterestPaise),
        newInstalments: plan.value.rows.length,
        previousSchedule,
        authorisedById: session.userId,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.restructured",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({
          reason: data.reason,
          outstandingPrincipal: paiseToDecimalString(outstanding.principalPaise),
          newInstalments: plan.value.rows.length,
          newInterest: paiseToDecimalString(plan.value.newInterestPaise),
          carriedInterest: data.carryOldInterest,
          waivedPenalty: paiseToDecimalString(waivedPaise),
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  revalidatePath(`/cash-loans/${loan.id}`);
  revalidatePath("/cash-loans");
  revalidatePath("/collections");
  revalidatePath("/");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Write-off
// ---------------------------------------------------------------------------------------------

const writeOffSchema = z.object({
  loanId: z.string().trim().min(1).max(36),
  reason: z.string().trim().min(3, "Give a reason for the write-off.").max(500),
  notes: z.string().trim().max(5000),
});

export async function writeOffLoan(input: unknown): Promise<ChangeResult> {
  const parsed = writeOffSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

  const found = await ownedLoan(data.loanId);
  if (found.error !== undefined) return { ok: false, error: found.error };
  const { session, loan } = found;

  const today = todayIn(loan.company.timezone);
  const rule = await loadRuleConfig(loan.companyId);

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${loan.companyId} FOR UPDATE`;
    // Bring penalty up to date so the written-off amount is exact.
    await accrueLoan(tx, { companyId: loan.companyId, loanId: loan.id, rule, today });

    // Reducing-balance interest up to date too.
    await rebuildReducingLoan(tx, loan.id);

    const current = await tx.cashLoan.findFirstOrThrow({
      where: { id: loan.id, companyId: loan.companyId },
      include: { instalments: true },
    });
    if (current.status !== "ACTIVE" && current.status !== "OVERDUE") {
      return { ok: false, error: "Only an active loan can be written off." } as const;
    }

    // On a reducing-balance loan, interest on later instalments was never earned, so it is not lost.
    const figures = owedNow(
      current.instalments.map((item) => ({ number: item.number, ...figuresOf(item) })),
      current.interestMethod === "REDUCING",
    );
    if (figures.totalPaise <= 0) {
      return {
        ok: false,
        error: "Nothing is outstanding on this loan, so there is nothing to write off.",
      } as const;
    }

    const values = {
      writtenOffOn: toDate(today),
      outstandingPrincipal: paiseToDecimalString(figures.principalPaise),
      outstandingInterest: paiseToDecimalString(figures.interestPaise),
      outstandingPenalty: paiseToDecimalString(figures.penaltyPaise),
      totalWrittenOff: paiseToDecimalString(figures.totalPaise),
      reason: data.reason,
      notes: data.notes || null,
      authorisedById: session.userId,
      reversedAt: null,
      reversedById: null,
      reversalReason: null,
    };
    // A loan whose earlier write-off was reversed gets its record refreshed (the audit log keeps both).
    await tx.loanWriteOff.upsert({
      where: { loanId: loan.id },
      create: { companyId: loan.companyId, loanId: loan.id, ...values },
      update: values,
    });
    await tx.cashLoan.update({ where: { id: loan.id }, data: { status: "WRITTEN_OFF" } });
    await tx.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.written_off",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({
          reason: data.reason,
          principal: values.outstandingPrincipal,
          interest: values.outstandingInterest,
          penalty: values.outstandingPenalty,
          total: values.totalWrittenOff,
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  revalidatePath(`/cash-loans/${loan.id}`);
  revalidatePath("/cash-loans");
  revalidatePath("/collections");
  revalidatePath("/");
  return { ok: true };
}

const reverseWriteOffSchema = z.object({
  loanId: z.string().trim().min(1).max(36),
  reason: z.string().trim().min(3, "Give a reason for reversing the write-off.").max(500),
});

/** Puts a written-off loan back to Active (for a write-off made by mistake). The record stays. */
export async function reverseWriteOff(input: unknown): Promise<ChangeResult> {
  const parsed = reverseWriteOffSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const found = await ownedLoan(parsed.data.loanId);
  if (found.error !== undefined) return { ok: false, error: found.error };
  const { session, loan } = found;

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${loan.companyId} FOR UPDATE`;
    const current = await tx.cashLoan.findFirstOrThrow({
      where: { id: loan.id, companyId: loan.companyId },
      include: { writeOff: true },
    });
    if (current.status !== "WRITTEN_OFF" || !current.writeOff || current.writeOff.reversedAt) {
      return { ok: false, error: "This loan is not written off." } as const;
    }
    await tx.loanWriteOff.update({
      where: { id: current.writeOff.id },
      data: {
        reversedAt: new Date(),
        reversedById: session.userId,
        reversalReason: parsed.data.reason,
      },
    });
    await tx.cashLoan.update({ where: { id: loan.id }, data: { status: "ACTIVE" } });
    await tx.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.write_off_reversed",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({
          reason: parsed.data.reason,
          total: current.writeOff.totalWrittenOff.toString(),
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  revalidatePath(`/cash-loans/${loan.id}`);
  revalidatePath("/cash-loans");
  revalidatePath("/collections");
  revalidatePath("/");
  return { ok: true };
}
