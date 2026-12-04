"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { planFlatTopUp } from "@/lib/loans/flat-top-up";
import { computeInterestPaise } from "@/lib/loans/schedule";
import { parseRateThousandths } from "@/lib/loans/reducing";
import { reducingInputFor, rebuildReducingLoan } from "@/lib/loans/reducing-sync";
import { planReducingTopUp } from "@/lib/loans/reducing-top-up";
import { todayIn } from "@/lib/loans/summary";
import { currentTerms } from "@/lib/loans/terms";
import {
  decimalToPaise,
  MAX_MONEY_PAISE,
  paiseToDecimalString,
  parseMoneyToPaise,
} from "@/lib/money";

// A top-up gives the customer more money on a cash loan that is still running. It is Owner-only,
// runs under the loan's row lock, and leaves a record plus an audit-log entry.

export type TopUpResult = { ok: true } | { ok: false; error: string };

const schema = z.object({
  loanId: z.string().trim().min(1).max(36),
  amount: z.string().trim().max(20),
  givenOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date the money was given."),
  method: z.enum(["CASH", "BANK_TRANSFER", "ONLINE", "CHEQUE"]),
  reference: z.string().trim().max(100),
  note: z.string().trim().max(500),
  /** Empty: the loan's own rate. */
  rate: z.string().trim().max(10),
  rateApplies: z.enum(["NEW_ONLY", "WHOLE"]),
  /** The instalment from this top-up on. Empty: it stays as it is. */
  instalment: z.string().trim().max(20).default(""),
  /** Flat-interest loans: the interest on the new money, as a percentage of it or as an amount. */
  interestType: z.enum(["FIXED_AMOUNT", "PERCENT_OF_LOAN"]).default("PERCENT_OF_LOAN"),
  interestValue: z.string().trim().max(20).default(""),
});

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function topUpLoan(input: unknown): Promise<TopUpResult> {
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

  const paise = parseMoneyToPaise(data.amount);
  if (paise === null || paise <= 0) {
    return { ok: false, error: "Enter the amount to add, for example 500." };
  }
  let rateThousandths: number | null = null;
  if (data.rate !== "") {
    rateThousandths = parseRateThousandths(data.rate);
    if (rateThousandths === null) {
      return {
        ok: false,
        error: "Enter the interest rate as a percentage per instalment, for example 12.",
      };
    }
  }
  const rateText = rateThousandths === null ? null : (rateThousandths / 1000).toFixed(3);
  const chosen = data.instalment === "" ? null : parseMoneyToPaise(data.instalment);
  if (data.instalment !== "" && (chosen === null || chosen <= 0 || chosen > MAX_MONEY_PAISE)) {
    return { ok: false, error: "Enter the instalment amount, for example 200." };
  }
  const today = todayIn(found.company.timezone);

  const result = await db.$transaction(async (tx): Promise<TopUpResult> => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.id} AND companyId = ${found.companyId} FOR UPDATE`;
    const loan = await tx.cashLoan.findFirstOrThrow({
      where: { id: found.id, companyId: found.companyId },
      include: {
        instalments: { orderBy: { number: "asc" } },
        topUps: true,
        restructures: true,
        settlementOf: { select: { id: true } },
        carryForwards: {
          where: { reversedAt: null },
          select: { fromInstalmentId: true, toInstalmentId: true },
        },
      },
    });
    if (loan.kind !== "CASH") {
      return { ok: false, error: "A refinance can only be added to a cash loan." };
    }
    if (loan.settlementOf) {
      return {
        ok: false,
        error: "A settlement loan cannot be refinanced. Create a new loan for the extra money.",
      };
    }
    if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
      return { ok: false, error: "A refinance can only be added to a loan that is still running." };
    }
    const disbursed = loan.disbursementDate.toISOString().slice(0, 10);
    if (data.givenOn < disbursed) {
      return { ok: false, error: "The refinance cannot be dated before the loan was given." };
    }
    if (data.givenOn > today) {
      return { ok: false, error: "The refinance cannot be dated in the future." };
    }
    const newPrincipal = decimalToPaise(loan.principal) + paise;
    if (newPrincipal > MAX_MONEY_PAISE) return { ok: false, error: "The amount is too large." };

    const currentPaise = decimalToPaise(currentTerms(loan).instalmentAmount);
    const instalmentPaise = chosen ?? currentPaise;
    const changed = instalmentPaise !== currentPaise;
    const newInstalment = changed ? paiseToDecimalString(instalmentPaise) : null;
    const record = {
      companyId: loan.companyId,
      loanId: loan.id,
      amount: paiseToDecimalString(paise),
      givenOn: toDate(data.givenOn),
      method: data.method,
      reference: data.reference || null,
      note: data.note || null,
      instalmentAmount: newInstalment,
      createdById: session.userId,
    };
    const audit = (details: Record<string, unknown>) =>
      tx.auditLog.create({
        data: {
          companyId: loan.companyId,
          actorUserId: session.userId,
          action: "loan.topped_up",
          entityType: "cash_loan",
          entityId: loan.id,
          details: JSON.stringify({
            amount: paiseToDecimalString(paise),
            newPrincipal: paiseToDecimalString(newPrincipal),
            method: data.method,
            reference: data.reference || null,
            ...(newInstalment ? { instalment: newInstalment } : {}),
            ...details,
          }),
        },
      });

    // Flat interest: the interest on the new money is fixed now, and the untouched instalments are
    // shared out again with more of them added.
    if (loan.interestMethod === "FLAT") {
      if (data.interestValue === "") {
        return { ok: false, error: "Enter the interest on the new money (0 for none)." };
      }
      const interest = computeInterestPaise(paise, data.interestType, data.interestValue);
      if (!interest.ok) return { ok: false, error: interest.error };
      const carried = new Set(
        loan.carryForwards.flatMap((move) => [move.fromInstalmentId, move.toInstalmentId]),
      );
      const plan = planFlatTopUp({
        instalments: loan.instalments.map((item) => ({
          number: item.number,
          dueDate: item.dueDate.toISOString().slice(0, 10),
          principalDuePaise: decimalToPaise(item.principalDue),
          interestDuePaise: decimalToPaise(item.interestDue),
          locked:
            item.supersededAt !== null ||
            decimalToPaise(item.amountReceived) > 0 ||
            decimalToPaise(item.penalty) > 0 ||
            carried.has(item.id),
        })),
        amountPaise: paise,
        interestPaise: interest.value,
        instalmentPaise,
        instalmentChanged: changed,
        frequency: loan.frequency,
        day1: loan.payDay1,
        day2: loan.payDay2,
        today,
      });
      if (!plan.ok) return { ok: false, error: plan.error };

      const totalPayable = decimalToPaise(loan.totalPayable) + paise + interest.value;
      if (totalPayable > MAX_MONEY_PAISE) return { ok: false, error: "The amount is too large." };
      const balanceBefore = loan.instalments.reduce(
        (sum, item) =>
          sum +
          Math.max(
            0,
            decimalToPaise(item.expectedAmount) -
              decimalToPaise(item.principalPaid) -
              decimalToPaise(item.interestPaid),
          ),
        0,
      );

      const saved = new Map(loan.instalments.map((item) => [item.number, item]));
      for (const row of plan.value.rows) {
        const money = {
          principalDue: paiseToDecimalString(row.principalPaise),
          interestDue: paiseToDecimalString(row.interestPaise),
          expectedAmount: paiseToDecimalString(row.expectedPaise),
        };
        const existing = saved.get(row.number);
        if (existing) {
          await tx.loanInstalment.update({ where: { id: existing.id }, data: money });
        } else {
          await tx.loanInstalment.create({
            data: {
              ...money,
              companyId: loan.companyId,
              loanId: loan.id,
              number: row.number,
              dueDate: toDate(row.dueDate),
            },
          });
        }
      }

      const after = await tx.loanInstalment.findMany({ where: { loanId: loan.id } });
      const instalmentsLeft = after.filter(
        (item) =>
          decimalToPaise(item.expectedAmount) >
          decimalToPaise(item.principalPaid) + decimalToPaise(item.interestPaid),
      ).length;

      await tx.loanTopUp.create({
        data: {
          ...record,
          fromInstalment: plan.value.fromNumber,
          rate:
            data.interestType === "PERCENT_OF_LOAN"
              ? data.interestValue.replace(/[,\s]/g, "")
              : null,
          interestType: data.interestType,
          interestAmount: paiseToDecimalString(interest.value),
          balanceBefore: paiseToDecimalString(balanceBefore),
          instalmentsLeft,
        },
      });
      await tx.cashLoan.update({
        where: { id: loan.id },
        data: {
          principal: paiseToDecimalString(newPrincipal),
          interestAmount: paiseToDecimalString(
            decimalToPaise(loan.interestAmount) + interest.value,
          ),
          totalPayable: paiseToDecimalString(totalPayable),
          numberOfInstalments: after.length,
        },
      });
      await audit({
        interest: paiseToDecimalString(interest.value),
        fromInstalment: plan.value.fromNumber,
        addedInstalments: plan.value.addedCount,
      });
      return { ok: true };
    }

    const base = reducingInputFor(loan);
    if (!base) return { ok: false, error: "This loan's schedule could not be worked out." };
    // Check the loan can still be repaid with the bigger balance before anything is saved.
    const plan = planReducingTopUp({
      base,
      topUp: {
        amountPaise: paise,
        rateThousandths,
        applies: data.rateApplies,
        givenOn: data.givenOn,
        instalmentPaise,
      },
      today,
    });
    if (!plan.ok) return { ok: false, error: plan.error };
    const from = plan.value.fromNumber;

    await tx.loanTopUp.create({
      data: { ...record, fromInstalment: from, rate: rateText, rateApplies: data.rateApplies },
    });
    await tx.cashLoan.update({
      where: { id: loan.id },
      data: { principal: paiseToDecimalString(newPrincipal) },
    });
    await rebuildReducingLoan(tx, loan.id);
    await audit({
      fromInstalment: from,
      rate: rateText,
      rateApplies: rateText === null ? null : data.rateApplies,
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
