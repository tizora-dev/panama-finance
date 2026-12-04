"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { paiseToDecimalString, parseMoneyToPaise } from "@/lib/money";
import { accrueCompany, ruleToConfig } from "@/lib/penalties/accrue";
import { describeRule } from "@/lib/penalties/rule";
import { syncNotifications } from "@/lib/notifications/sync";

// Penalty rules are set by the Owner of each company, for that company only.

type Failure = { ok: false; error: string };

const ruleSchema = z.object({
  companySlug: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
  mode: z.enum(["ONE_TIME_FIXED", "ONE_TIME_PERCENT", "DAILY_FIXED", "DAILY_PERCENT"]),
  fixedAmount: z.string().trim().max(20),
  percentRate: z.string().trim().max(10),
  graceDays: z
    .number()
    .int()
    .min(0, "Grace days cannot be negative.")
    .max(365, "At most 365 grace days."),
  maxPerInstalment: z.string().trim().max(20),
  appliesFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date the rule starts from."),
});

export type SaveRuleResult = { ok: true; chargedNow: string } | Failure;

export async function savePenaltyRule(input: unknown): Promise<SaveRuleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = ruleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

  const company = session.companies.find(
    (item) => item.slug === data.companySlug && item.role === "OWNER",
  );
  if (!company)
    return { ok: false, error: "Only the Owner of this company can set penalty rules." };

  const isFixed = data.mode === "ONE_TIME_FIXED" || data.mode === "DAILY_FIXED";
  let fixedPaise = 0;
  let percentText = "0";
  if (isFixed) {
    const paise = data.fixedAmount === "" ? 0 : parseMoneyToPaise(data.fixedAmount);
    if (paise === null) return { ok: false, error: "Enter the penalty amount, for example 100." };
    if (data.enabled && paise === 0)
      return { ok: false, error: "Enter a penalty amount above zero." };
    fixedPaise = paise;
  } else {
    const text = data.percentRate.replace(/[,\s]/g, "");
    if (!/^\d{1,3}(\.\d{1,3})?$/.test(text)) {
      return { ok: false, error: "Enter the penalty as a percentage, for example 2.5." };
    }
    if (Number(text) > 100) return { ok: false, error: "A penalty rate cannot be more than 100%." };
    if (data.enabled && Number(text) === 0) {
      return { ok: false, error: "Enter a percentage above zero." };
    }
    percentText = text;
  }

  let maxPaise: number | null = null;
  if (data.maxPerInstalment !== "") {
    maxPaise = parseMoneyToPaise(data.maxPerInstalment);
    if (maxPaise === null)
      return { ok: false, error: "Enter the maximum as an amount, or leave it empty." };
  }

  const row = await db.penaltyRule.upsert({
    where: { companyId: company.id },
    create: {
      companyId: company.id,
      enabled: data.enabled,
      mode: data.mode,
      fixedAmount: paiseToDecimalString(fixedPaise),
      percentRate: percentText,
      graceDays: data.graceDays,
      maxPerInstalment: maxPaise === null ? null : paiseToDecimalString(maxPaise),
      appliesFrom: new Date(`${data.appliesFrom}T00:00:00.000Z`),
      updatedById: session.userId,
    },
    update: {
      enabled: data.enabled,
      mode: data.mode,
      fixedAmount: paiseToDecimalString(fixedPaise),
      percentRate: percentText,
      graceDays: data.graceDays,
      maxPerInstalment: maxPaise === null ? null : paiseToDecimalString(maxPaise),
      appliesFrom: new Date(`${data.appliesFrom}T00:00:00.000Z`),
      updatedById: session.userId,
      // Forces the next update to run again with the new numbers.
      lastRunOn: null,
    },
  });

  await db.auditLog.create({
    data: {
      companyId: company.id,
      actorUserId: session.userId,
      action: "penalty.rule_changed",
      entityType: "penalty_rule",
      entityId: row.id,
      details: JSON.stringify({ rule: describeRule(ruleToConfig(row)) }),
    },
  });

  // Bring existing loans up to date straight away, so the Owner sees the effect of the rule.
  const result = await accrueCompany(company.id, { force: true });
  revalidatePath("/settings");
  revalidatePath("/cash-loans");
  revalidatePath("/");
  return { ok: true, chargedNow: paiseToDecimalString(result.chargedPaise) };
}

export type RunResult = { ok: true; chargedNow: string; instalments: number } | Failure;

/** Brings penalties up to date for the company right now. */
export async function runPenaltiesNow(companySlug: string): Promise<RunResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const company = session.companies.find(
    (item) => item.slug === companySlug && item.role === "OWNER",
  );
  if (!company) return { ok: false, error: "Only the Owner of this company can do this." };

  const result = await accrueCompany(company.id, { force: true });
  revalidatePath("/cash-loans");
  revalidatePath("/");
  return {
    ok: true,
    chargedNow: paiseToDecimalString(result.chargedPaise),
    instalments: result.instalments,
  };
}

// ---- notification settings ----------------------------------------------------------------------

const notificationSchema = z.object({
  companySlug: z.string().trim().min(1).max(64),
  dueDaysAhead: z
    .number()
    .int()
    .min(0, "Due reminder: 0 to 30 days.")
    .max(30, "Due reminder: 0 to 30 days."),
  missedThreshold: z
    .number()
    .int()
    .min(2, "Multiple missed starts at 2 instalments or more.")
    .max(24, "Multiple missed: 2 to 24 instalments."),
  maturityDaysAhead: z
    .number()
    .int()
    .min(1, "Loan maturity: 1 to 90 days.")
    .max(90, "Loan maturity: 1 to 90 days."),
  dueEnabled: z.boolean(),
  overdueEnabled: z.boolean(),
  missedEnabled: z.boolean(),
  maturityEnabled: z.boolean(),
  pendingEnabled: z.boolean(),
  followUpEnabled: z.boolean(),
  decisionEnabled: z.boolean(),
});

/** Saves when notifications start and which kinds are on, for one company (Owner only). */
export async function saveNotificationSettings(input: unknown): Promise<{ ok: true } | Failure> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = notificationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const { companySlug, ...values } = parsed.data;
  const company = session.companies.find(
    (item) => item.slug === companySlug && item.role === "OWNER",
  );
  if (!company) {
    return { ok: false, error: "Only the Owner of this company can change notification settings." };
  }

  await db.$transaction([
    db.notificationSetting.upsert({
      where: { companyId: company.id },
      create: { companyId: company.id, ...values, updatedById: session.userId },
      update: { ...values, updatedById: session.userId },
    }),
    db.auditLog.create({
      data: {
        companyId: company.id,
        actorUserId: session.userId,
        action: "notifications.settings_changed",
        entityType: "company",
        entityId: company.id,
        details: JSON.stringify(values),
      },
    }),
  ]);

  // Apply it straight away: alerts that are switched off are resolved, new ones appear.
  await syncNotifications(company.id, { force: true });
  revalidatePath("/settings");
  revalidatePath("/notifications");
  return { ok: true };
}
