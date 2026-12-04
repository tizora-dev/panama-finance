// Brings the penalties stored in the database up to date with the company's rule.
//
// Safe to run any number of times and from several places at once: for each loan it locks the loan
// row, works out what every instalment should carry today, and charges only the difference to what
// has already been charged. Each charge is a row in penalty_entries, and the instalment's
// `penalty` column is kept equal to the sum of its rows.

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";
import { syncReducingCompany } from "@/lib/loans/reducing-sync";
import { autoMoveCompany } from "@/lib/payments/auto-move";
import { penaltyTargetPaise, type PenaltyRuleConfig } from "@/lib/penalties/rule";

type Tx = Prisma.TransactionClient;

type RuleRow = {
  enabled: boolean;
  mode: PenaltyRuleConfig["mode"];
  fixedAmount: { toString(): string };
  percentRate: { toString(): string };
  graceDays: number;
  maxPerInstalment: { toString(): string } | null;
  appliesFrom: Date;
};

/** "2.500" -> 2500 (thousandths of a percent), without floating point. */
function percentToMilli(value: { toString(): string }): number {
  const [whole, fraction = ""] = value.toString().split(".");
  return Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
}

export function ruleToConfig(row: RuleRow): PenaltyRuleConfig {
  return {
    enabled: row.enabled,
    mode: row.mode,
    fixedPaise: decimalToPaise(row.fixedAmount),
    percentMilli: percentToMilli(row.percentRate),
    graceDays: row.graceDays,
    maxPerInstalmentPaise:
      row.maxPerInstalment === null ? null : decimalToPaise(row.maxPerInstalment),
    appliesFrom: row.appliesFrom.toISOString().slice(0, 10),
  };
}

/** The company's penalty rule, or null when none has been saved yet. */
export async function loadRuleConfig(companyId: string): Promise<PenaltyRuleConfig | null> {
  const row = await db.penaltyRule.findUnique({ where: { companyId } });
  return row ? ruleToConfig(row) : null;
}

/**
 * Charges whatever penalty the loan's instalments have earned up to `today`.
 * Call it inside a transaction that already holds the loan's row lock. Returns what was charged.
 */
export async function accrueLoan(
  tx: Tx,
  input: { companyId: string; loanId: string; rule: PenaltyRuleConfig | null; today: string },
): Promise<{ chargedPaise: number; instalments: number }> {
  const { companyId, loanId, rule, today } = input;
  // A loan added as "existing" can be exempt from penalty on what was already due when it was added.
  const loan = await tx.cashLoan.findFirst({
    where: { id: loanId, companyId },
    select: {
      penaltyFrom: true,
      penaltyCustom: true,
      penaltyCustomOn: true,
      penaltyCustomMode: true,
      penaltyCustomFixed: true,
      penaltyCustomPercent: true,
      penaltyCustomGrace: true,
      penaltyCustomMax: true,
    },
  });
  // The Owner can give one loan its own terms (or no penalty at all) instead of the company rule.
  if (loan?.penaltyCustom && !loan.penaltyCustomOn) return { chargedPaise: 0, instalments: 0 };
  // Terms added on the loan itself work even when the company rule is switched off; then there is
  // no "applies from" date, so every overdue instalment is charged.
  const companyRule = rule?.enabled ? rule : null;
  const baseRule: PenaltyRuleConfig | null =
    loan?.penaltyCustom && loan.penaltyCustomMode
      ? {
          enabled: true,
          appliesFrom: companyRule?.appliesFrom ?? "",
          mode: loan.penaltyCustomMode,
          fixedPaise: decimalToPaise(loan.penaltyCustomFixed),
          percentMilli: percentToMilli(loan.penaltyCustomPercent),
          graceDays: loan.penaltyCustomGrace,
          maxPerInstalmentPaise:
            loan.penaltyCustomMax === null ? null : decimalToPaise(loan.penaltyCustomMax),
        }
      : companyRule;
  if (!baseRule) return { chargedPaise: 0, instalments: 0 };
  const instalments = await tx.loanInstalment.findMany({ where: { loanId, companyId } });
  const loanFrom = loan?.penaltyFrom ? loan.penaltyFrom.toISOString().slice(0, 10) : null;
  const loanRule =
    loanFrom && loanFrom > baseRule.appliesFrom ? { ...baseRule, appliesFrom: loanFrom } : baseRule;
  const charged = await tx.penaltyEntry.groupBy({
    by: ["instalmentId"],
    where: { loanId, companyId, type: "ACCRUED" },
    _sum: { amount: true },
  });
  const chargedBefore = new Map(
    charged.map((row) => [row.instalmentId, decimalToPaise(row._sum.amount ?? 0)]),
  );

  let chargedPaise = 0;
  let count = 0;
  for (const instalment of instalments) {
    // Once the instalment's own amount is paid it stops growing.
    const unpaid =
      decimalToPaise(instalment.expectedAmount) -
      decimalToPaise(instalment.principalPaid) -
      decimalToPaise(instalment.interestPaid);
    if (unpaid <= 0) continue;

    const target = penaltyTargetPaise(
      loanRule,
      {
        dueDate: instalment.dueDate.toISOString().slice(0, 10),
        expectedPaise: decimalToPaise(instalment.expectedAmount),
      },
      today,
    );
    // Only ever charge more. A waiver or a lowered rule never claws back or re-charges.
    const delta = target - (chargedBefore.get(instalment.id) ?? 0);
    if (delta <= 0) continue;

    await tx.penaltyEntry.create({
      data: {
        companyId,
        loanId,
        instalmentId: instalment.id,
        type: "ACCRUED",
        amount: paiseToDecimalString(delta),
      },
    });
    await tx.loanInstalment.update({
      where: { id: instalment.id },
      data: { penalty: paiseToDecimalString(decimalToPaise(instalment.penalty) + delta) },
    });
    chargedPaise += delta;
    count++;
  }
  return { chargedPaise, instalments: count };
}

/**
 * Brings every open loan of the company up to date, at most once a day (unless `force`). With the
 * company rule switched off, only loans that had a penalty added on them are looked at.
 * Never throws: a failure here must not stop the page that asked for it from loading.
 */
export async function accrueCompany(
  companyId: string,
  options: { force?: boolean } = {},
): Promise<{ chargedPaise: number; instalments: number; ran: boolean }> {
  try {
    const company = await db.company.findUnique({
      where: { id: companyId },
      select: { timezone: true, penaltyRule: true },
    });
    const row = company?.penaltyRule;
    if (!company) return { chargedPaise: 0, instalments: 0, ran: false };

    const today = todayIn(company.timezone);
    const ruleOn = row?.enabled ?? false;
    const ranToday = row?.lastRunOn?.toISOString().slice(0, 10) === today;
    if (ruleOn && !options.force && ranToday) {
      return { chargedPaise: 0, instalments: 0, ran: false };
    }

    const rule = row ? ruleToConfig(row) : null;
    const loans = await db.cashLoan.findMany({
      where: {
        companyId,
        status: { in: ["ACTIVE", "OVERDUE"] },
        ...(ruleOn
          ? {}
          : {
              penaltyCustom: true,
              penaltyCustomOn: true,
              instalments: { some: { dueDate: { lt: new Date(`${today}T00:00:00.000Z`) } } },
            }),
      },
      select: { id: true },
    });
    if (!ruleOn && loans.length === 0) return { chargedPaise: 0, instalments: 0, ran: false };

    let chargedPaise = 0;
    let instalments = 0;
    for (const loan of loans) {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${companyId} FOR UPDATE`;
        return accrueLoan(tx, { companyId, loanId: loan.id, rule, today });
      });
      chargedPaise += result.chargedPaise;
      instalments += result.instalments;
    }

    if (ruleOn) {
      await db.penaltyRule.update({
        where: { companyId },
        data: { lastRunOn: new Date(`${today}T00:00:00.000Z`) },
      });
    }
    if (chargedPaise > 0) {
      await db.auditLog.create({
        data: {
          companyId,
          action: "penalty.accrued",
          entityType: "penalty_rule",
          entityId: row?.id ?? companyId,
          details: JSON.stringify({
            total: paiseToDecimalString(chargedPaise),
            instalments,
            day: today,
          }),
        },
      });
    }
    return { chargedPaise, instalments, ran: true };
  } catch (error) {
    console.error("Penalty update failed:", error instanceof Error ? error.message : error);
    return { chargedPaise: 0, instalments: 0, ran: false };
  }
}

/** Called by pages that show money owed, so penalties are never a day out of date. */
export async function ensurePenaltiesUpToDate(companyIds: string[]): Promise<void> {
  for (const companyId of companyIds) {
    // Loans that move a part-paid balance to the next instalment do it first, so a penalty is only
    // ever worked out on what is really still unpaid.
    await syncReducingCompany(companyId);
    await autoMoveCompany(companyId);
    await accrueCompany(companyId);
  }
}
