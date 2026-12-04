// Penalty maths. Pure functions with no database or browser code.
//
// What an instalment's penalty SHOULD be today is worked out from the company's rule and the
// instalment alone, so running it twice gives the same answer. The system then charges only the
// difference between that and what has been charged so far (see accrue.ts).
//
// ASSUMPTIONS to confirm with the client (the proposal leaves the formula to the Owner):
//   * a percentage is taken of the instalment's expected amount, not of what is still unpaid;
//   * "days late" counts calendar days after the due date, minus the grace days;
//   * the rule never charges instalments due before its "applies from" date.

import { daysBetween } from "@/lib/loans/summary";

export type PenaltyMode = "ONE_TIME_FIXED" | "ONE_TIME_PERCENT" | "DAILY_FIXED" | "DAILY_PERCENT";

export type PenaltyRuleConfig = {
  enabled: boolean;
  mode: PenaltyMode;
  /** Used by the FIXED modes, in paise. */
  fixedPaise: number;
  /** Used by the PERCENT modes, in thousandths of a percent (2.5% is 2500). */
  percentMilli: number;
  graceDays: number;
  /** The most one instalment can be charged, in paise; null for no limit. */
  maxPerInstalmentPaise: number | null;
  /** YYYY-MM-DD. Instalments due before this date are never charged. */
  appliesFrom: string;
};

export const penaltyModeLabels: Record<PenaltyMode, string> = {
  ONE_TIME_FIXED: "One fixed amount once the instalment is late",
  ONE_TIME_PERCENT: "One charge of a % of the instalment, once it is late",
  DAILY_FIXED: "A fixed amount for every day late",
  DAILY_PERCENT: "A % of the instalment for every day late",
};

/** Whole days the instalment is late, after the grace period (0 or less means not charged yet). */
export function chargeableDays(rule: PenaltyRuleConfig, dueDate: string, today: string): number {
  return daysBetween(dueDate, today) - rule.graceDays;
}

/** The total penalty an instalment should carry as of `today`, in paise. */
export function penaltyTargetPaise(
  rule: PenaltyRuleConfig,
  instalment: { dueDate: string; expectedPaise: number },
  today: string,
): number {
  if (!rule.enabled) return 0;
  if (instalment.dueDate < rule.appliesFrom) return 0;
  const days = chargeableDays(rule, instalment.dueDate, today);
  if (days <= 0) return 0;

  // principal x rate x days, all whole numbers: paise x thousandths / 100,000 (= x% / 100 x 1000).
  const percentOf = (multiplier: number) =>
    Number(
      (BigInt(instalment.expectedPaise) *
        BigInt(rule.percentMilli) *
        BigInt(multiplier) *
        BigInt(2) +
        BigInt(100_000)) /
        BigInt(200_000),
    );

  let target: number;
  switch (rule.mode) {
    case "ONE_TIME_FIXED":
      target = rule.fixedPaise;
      break;
    case "ONE_TIME_PERCENT":
      target = percentOf(1);
      break;
    case "DAILY_FIXED":
      target = rule.fixedPaise * days;
      break;
    case "DAILY_PERCENT":
      target = percentOf(days);
      break;
  }
  return rule.maxPerInstalmentPaise === null
    ? target
    : Math.min(target, rule.maxPerInstalmentPaise);
}

/** A sentence describing the rule, for the settings page and for audit text. */
export function describeRule(rule: PenaltyRuleConfig): string {
  if (!rule.enabled) return "Penalties are switched off.";
  const rupees = (paise: number) => `$${(paise / 100).toFixed(2)}`;
  const percent = `${rule.percentMilli / 1000}%`;
  const grace =
    rule.graceDays > 0
      ? `after ${rule.graceDays} grace day${rule.graceDays === 1 ? "" : "s"}`
      : "from the first day late";
  const what = {
    ONE_TIME_FIXED: `${rupees(rule.fixedPaise)} once`,
    ONE_TIME_PERCENT: `${percent} of the instalment once`,
    DAILY_FIXED: `${rupees(rule.fixedPaise)} for every day late`,
    DAILY_PERCENT: `${percent} of the instalment for every day late`,
  }[rule.mode];
  const cap =
    rule.maxPerInstalmentPaise === null
      ? ""
      : `, at most ${rupees(rule.maxPerInstalmentPaise)} per instalment`;
  const from = rule.appliesFrom
    ? ` Applies to instalments due on or after ${rule.appliesFrom}.`
    : "";
  return `Charges ${what}, ${grace}${cap}.${from}`;
}
