// Repayment schedule for a cash loan. Pure functions with no database or browser code, so the
// "New loan" preview and the server use exactly the same maths.
//
// Rules (ASSUMPTIONS to confirm with the client, see docs/cash-loans.md):
//   * Interest is flat: the total is fixed up front and shared equally over the instalments.
//   * Principal and interest are each split equally in whole paise; any leftover paise go to the last
//     instalment, so the schedule always adds up to the exact loan amount and interest.
//   * Dates are plain calendar dates (YYYY-MM-DD), with no time zone.

import { MAX_MONEY_PAISE, parseMoneyToPaise } from "@/lib/money";

export type InterestType = "FIXED_AMOUNT" | "PERCENT_OF_LOAN";
export type PaymentFrequency = "MONTHLY" | "TWICE_MONTHLY" | "WEEKLY" | "FORTNIGHTLY" | "CUSTOM";

export const MAX_INSTALMENTS = 360;

export type ScheduleRow = {
  number: number;
  dueDate: string;
  principalPaise: number;
  interestPaise: number;
  expectedPaise: number;
  /** Reducing-balance loans only: the principal still unpaid at the start of this instalment. */
  openingPaise?: number;
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// ---- calendar helpers -------------------------------------------------------------------------

export function parseIsoDate(text: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function iso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The same day in a later month; a day that does not exist (31 in April) becomes the last day of that month. */
function dayInMonth(y: number, m: number, day: number): string {
  const total = y * 12 + (m - 1);
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return iso(year, month, Math.min(day, daysInMonth(year, month)));
}

/** A date a whole number of days later (negative for earlier). */
function addDays(date: { y: number; m: number; d: number }, days: number): string {
  const moved = new Date(Date.UTC(date.y, date.m - 1, date.d + days));
  return iso(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/** Weekday names in the order of `Date.getUTCDay()`: 0 is Sunday. */
export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** "Monday" for 2026-11-02; empty when the text is not a valid date. */
export function weekdayName(text: string): string {
  const parts = parseIsoDate(text);
  if (!parts) return "";
  return new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
}

// ---- interest ---------------------------------------------------------------------------------

/**
 * Total interest in paise.
 *   FIXED_AMOUNT: value is a money amount such as "1500" or "1500.50".
 *   PERCENT_OF_LOAN: value is a percentage with up to 3 decimals, such as "12.5" (of the loan amount).
 */
export function computeInterestPaise(
  principalPaise: number,
  type: InterestType,
  value: string,
): Result<number> {
  const text = value.replace(/[,\s]/g, "");
  if (type === "FIXED_AMOUNT") {
    if (!/^\d{1,11}(\.\d{1,2})?$/.test(text)) {
      return { ok: false, error: "Enter the interest amount." };
    }
    const [whole, fraction = ""] = text.split(".");
    const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (paise > MAX_MONEY_PAISE) return { ok: false, error: "Interest amount is too large." };
    return { ok: true, value: paise };
  }
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(text)) {
    return { ok: false, error: "Enter the interest rate as a percentage, for example 12.5." };
  }
  const [whole, fraction = ""] = text.split(".");
  const thousandthsOfPercent = BigInt(whole) * BigInt(1000) + BigInt(fraction.padEnd(3, "0"));
  if (thousandthsOfPercent > BigInt(100_000)) {
    return { ok: false, error: "Interest rate cannot be more than 100%." };
  }
  // principal x rate% = principal x thousandths / 100,000, rounded to the nearest paisa.
  const numerator = BigInt(principalPaise) * thousandthsOfPercent;
  const paise = Number((numerator * BigInt(2) + BigInt(100_000)) / BigInt(200_000));
  return { ok: true, value: paise };
}

// ---- due dates --------------------------------------------------------------------------------

export type DueDateInput = {
  frequency: PaymentFrequency;
  /** Number of instalments (ignored for CUSTOM, where the list of dates decides). */
  count: number;
  /** First due date (MONTHLY, WEEKLY, FORTNIGHTLY), or the date to start from (TWICE_MONTHLY). Not used for CUSTOM. */
  firstDueDate: string;
  /** Day of month for TWICE_MONTHLY (1 to 31, first < second). For WEEKLY / FORTNIGHTLY, day1 is the weekday, 0 (Sunday) to 6. */
  day1?: number;
  day2?: number;
  /** CUSTOM only: the due dates, oldest first. */
  customDates?: string[];
};

export function generateDueDates(input: DueDateInput): Result<string[]> {
  if (input.frequency === "CUSTOM") {
    const dates = input.customDates ?? [];
    if (dates.length === 0) return { ok: false, error: "Add at least one due date." };
    if (dates.length > MAX_INSTALMENTS) {
      return { ok: false, error: `At most ${MAX_INSTALMENTS} instalments.` };
    }
    for (let i = 0; i < dates.length; i++) {
      if (!parseIsoDate(dates[i]))
        return { ok: false, error: `"${dates[i]}" is not a valid date.` };
      if (i > 0 && dates[i] <= dates[i - 1]) {
        return { ok: false, error: "Due dates must be different and in order, oldest first." };
      }
    }
    return { ok: true, value: dates };
  }

  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_INSTALMENTS) {
    return { ok: false, error: `Number of instalments must be between 1 and ${MAX_INSTALMENTS}.` };
  }
  const first = parseIsoDate(input.firstDueDate);
  if (!first) return { ok: false, error: "Enter the first due date." };

  if (input.frequency === "MONTHLY") {
    const dates: string[] = [];
    for (let i = 0; i < input.count; i++) dates.push(dayInMonth(first.y, first.m + i, first.d));
    return { ok: true, value: dates };
  }

  // WEEKLY / FORTNIGHTLY: the rest follow 7 or 14 days apart. With a chosen weekday (day1, 0 = Sunday
  // to 6 = Saturday) the first due date is the first such weekday on or after the start date;
  // without one, the first date's own weekday is kept.
  if (input.frequency === "WEEKLY" || input.frequency === "FORTNIGHTLY") {
    const gap = input.frequency === "WEEKLY" ? 7 : 14;
    let start = first;
    if (input.day1 !== undefined) {
      if (!Number.isInteger(input.day1) || input.day1 < 0 || input.day1 > 6) {
        return { ok: false, error: "Choose the weekday for the payments." };
      }
      const today = new Date(Date.UTC(first.y, first.m - 1, first.d)).getUTCDay();
      start = parseIsoDate(addDays(first, (input.day1 - today + 7) % 7))!;
    }
    const dates: string[] = [];
    for (let i = 0; i < input.count; i++) dates.push(addDays(start, i * gap));
    return { ok: true, value: dates };
  }

  // TWICE_MONTHLY
  const { day1, day2 } = input;
  if (
    !day1 ||
    !day2 ||
    !Number.isInteger(day1) ||
    !Number.isInteger(day2) ||
    day1 < 1 ||
    day2 > 31 ||
    day1 >= day2
  ) {
    return { ok: false, error: "Enter two different days of the month, the earlier one first." };
  }
  const dates: string[] = [];
  for (
    let monthOffset = 0;
    dates.length < input.count && monthOffset < MAX_INSTALMENTS;
    monthOffset++
  ) {
    for (const day of [day1, day2]) {
      const date = dayInMonth(first.y, first.m + monthOffset, day);
      // Short months can squeeze both days onto the last day; keep only one of them.
      if (
        date >= input.firstDueDate &&
        date !== dates[dates.length - 1] &&
        dates.length < input.count
      ) {
        dates.push(date);
      }
    }
  }
  return { ok: true, value: dates };
}

// ---- schedule ---------------------------------------------------------------------------------

/** Splits `total` into `parts` whole-paise pieces; the last piece takes the leftover paise. */
function splitEvenly(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const pieces = Array<number>(parts).fill(base);
  pieces[parts - 1] += total - base * parts;
  return pieces;
}

export function buildSchedule(
  principalPaise: number,
  interestPaise: number,
  dueDates: string[],
): ScheduleRow[] {
  const principal = splitEvenly(principalPaise, dueDates.length);
  const interest = splitEvenly(interestPaise, dueDates.length);
  return dueDates.map((dueDate, index) => ({
    number: index + 1,
    dueDate,
    principalPaise: principal[index],
    interestPaise: interest[index],
    expectedPaise: principal[index] + interest[index],
  }));
}

/**
 * A schedule where every instalment is the same set amount and the last one takes what is left
 * (for example 5,500 at 50 each is 110 instalments of 50). Interest is spread in step with the
 * amount paid, so it is shared out in proportion and the rows add up to the exact totals.
 */
export function buildFixedAmountSchedule(
  principalPaise: number,
  interestPaise: number,
  amountPaise: number,
  dueDates: string[],
): ScheduleRow[] {
  const total = principalPaise + interestPaise;
  let before = 0;
  return dueDates.map((dueDate, index) => {
    const paidTo = Math.min(amountPaise * (index + 1), total);
    // Interest paid up to this instalment, rounded to the nearest paisa; the last reaches the full interest.
    const interestTo = Number(
      (BigInt(interestPaise) * BigInt(paidTo) * BigInt(2) + BigInt(total)) /
        (BigInt(total) * BigInt(2)),
    );
    const expectedPaise = paidTo - Math.min(amountPaise * index, total);
    const interestHere = interestTo - before;
    before = interestTo;
    return {
      number: index + 1,
      dueDate,
      principalPaise: expectedPaise - interestHere,
      interestPaise: interestHere,
      expectedPaise,
    };
  });
}

/** Everything the form needs, in one call: validated interest, dates and the full schedule. */
export type LoanPlanInput = DueDateInput & {
  principalPaise: number;
  interestType: InterestType;
  interestValue: string;
  disbursementDate: string;
  /**
   * Set the instalments by amount instead of by number: the money text of one instalment, such as
   * "50". The number of instalments is then worked out and `count` is ignored. Not for CUSTOM.
   */
  instalmentAmount?: string;
};

export type LoanPlan = {
  interestPaise: number;
  totalPayablePaise: number;
  instalmentPaise: number;
  rows: ScheduleRow[];
};

export function planLoan(input: LoanPlanInput): Result<LoanPlan> {
  if (!Number.isInteger(input.principalPaise) || input.principalPaise <= 0) {
    return { ok: false, error: "Enter the loan amount." };
  }
  if (input.principalPaise > MAX_MONEY_PAISE) {
    return { ok: false, error: "Loan amount is too large." };
  }
  if (!parseIsoDate(input.disbursementDate)) {
    return { ok: false, error: "Enter the disbursement date." };
  }

  const interest = computeInterestPaise(
    input.principalPaise,
    input.interestType,
    input.interestValue,
  );
  if (!interest.ok) return interest;

  // By amount: the number of instalments is whatever it takes to repay the total at that amount.
  const byAmount = input.instalmentAmount !== undefined && input.frequency !== "CUSTOM";
  const total = input.principalPaise + interest.value;
  let amountPaise = 0;
  let count = input.count;
  if (byAmount) {
    const parsed = parseMoneyToPaise(input.instalmentAmount ?? "");
    if (parsed === null || parsed <= 0) {
      return { ok: false, error: "Enter the amount of each instalment, for example 50." };
    }
    if (parsed > total) {
      return { ok: false, error: "The instalment amount is more than the total to be repaid." };
    }
    amountPaise = parsed;
    count = Math.ceil(total / amountPaise);
    if (count > MAX_INSTALMENTS) {
      return {
        ok: false,
        error: `That amount needs more than ${MAX_INSTALMENTS} instalments. Enter a larger amount.`,
      };
    }
  }

  const dates = generateDueDates({ ...input, count });
  if (!dates.ok) return dates;
  if (dates.value[0] < input.disbursementDate) {
    return { ok: false, error: "The first due date cannot be before the disbursement date." };
  }

  const rows = byAmount
    ? buildFixedAmountSchedule(input.principalPaise, interest.value, amountPaise, dates.value)
    : buildSchedule(input.principalPaise, interest.value, dates.value);
  return {
    ok: true,
    value: {
      interestPaise: interest.value,
      totalPayablePaise: input.principalPaise + interest.value,
      instalmentPaise: rows[0].expectedPaise,
      rows,
    },
  };
}
