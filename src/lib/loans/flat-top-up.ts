// Top-up on a flat-interest loan: more money is given, its interest is fixed once, and both are added
// to the instalments that are still untouched, at the instalment amount chosen (the current one unless
// it is changed), adding instalments when needed. Pure functions: the "Top-up" preview and the server
// use the same maths.

import {
  buildFixedAmountSchedule,
  buildSchedule,
  generateDueDates,
  MAX_INSTALMENTS,
  type PaymentFrequency,
  type Result,
  type ScheduleRow,
} from "@/lib/loans/schedule";
import { formatPaise } from "@/lib/money";

export type FlatInstalment = {
  number: number;
  /** YYYY-MM-DD */
  dueDate: string;
  principalDuePaise: number;
  interestDuePaise: number;
  /** Money received, penalty, a moved amount or a restructure: this instalment must not change. */
  locked: boolean;
};

export type FlatTopUpInput = {
  instalments: FlatInstalment[];
  /** The new money, and the interest agreed on it. */
  amountPaise: number;
  interestPaise: number;
  /** The instalment from now on: the current one, or the new one chosen with the top-up. */
  instalmentPaise: number;
  /** True when the instalment was changed with this top-up. */
  instalmentChanged?: boolean;
  frequency: PaymentFrequency;
  /** Days of the month, or the weekday for weekly and fortnightly loans. */
  day1: number | null;
  day2: number | null;
  /** YYYY-MM-DD in the company's calendar. Instalments due today or earlier do not change. */
  today: string;
};

export type FlatTopUpPlan = {
  /** The first instalment that changes. */
  fromNumber: number;
  /** The changed instalments, then the added ones. */
  rows: (ScheduleRow & { isNew: boolean })[];
  addedCount: number;
};

/** Due dates that follow on from the loan's last instalment, all later than today. */
function followingDates(input: FlatTopUpInput, count: number): Result<string[]> {
  if (input.frequency === "CUSTOM") {
    return {
      ok: false,
      error:
        "This loan has custom due dates, so more instalments cannot be added by themselves. Create a new loan for the extra money.",
    };
  }
  const dates = input.instalments.map((item) => item.dueDate).sort();
  const last = dates[dates.length - 1];
  const after = last > input.today ? last : input.today;
  // A monthly loan keeps its own day of the month, even when the last date fell on a shorter month.
  const sameDay = [...dates].reverse().find((date) => Number(date.slice(8)) === input.day1);
  const anchor = input.frequency === "MONTHLY" ? (sameDay ?? last) : last;
  const generated = generateDueDates({
    frequency: input.frequency,
    count: MAX_INSTALMENTS,
    firstDueDate: anchor,
    day1: input.day1 ?? undefined,
    day2: input.day2 ?? undefined,
  });
  if (!generated.ok) return generated;
  const following = generated.value.filter((date) => date > after).slice(0, count);
  if (following.length < count) {
    return { ok: false, error: "The new due dates could not be worked out." };
  }
  return { ok: true, value: following };
}

export function planFlatTopUp(input: FlatTopUpInput): Result<FlatTopUpPlan> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    return { ok: false, error: "Enter the amount to add, for example 500." };
  }
  if (!Number.isInteger(input.interestPaise) || input.interestPaise < 0) {
    return { ok: false, error: "Enter the interest on the new money (0 for none)." };
  }
  if (input.instalmentPaise <= 0 || input.instalments.length === 0) {
    return { ok: false, error: "This loan's schedule could not be worked out." };
  }

  const open = input.instalments
    .filter((item) => !item.locked && item.dueDate > input.today)
    .sort((a, b) => a.number - b.number);
  const principal = open.reduce((sum, item) => sum + item.principalDuePaise, input.amountPaise);
  const interest = open.reduce((sum, item) => sum + item.interestDuePaise, input.interestPaise);
  const total = principal + interest;

  // Never fewer instalments than are being replaced.
  const needed = Math.ceil(total / input.instalmentPaise);
  // A raised instalment cannot remove instalments, so it must still fill all that are planned.
  if (input.instalmentChanged && needed < open.length && open.length > 1) {
    const most = Math.floor((total - 1) / (open.length - 1));
    return {
      ok: false,
      error: `That instalment is too big: ${open.length} instalments are already planned and only ${needed} would be needed. Enter ${formatPaise(most)} or less.`,
    };
  }
  const count = Math.max(needed, open.length);
  const added = count - open.length;
  const highest = Math.max(...input.instalments.map((item) => item.number));
  if (highest + added > MAX_INSTALMENTS) {
    return {
      ok: false,
      error: `This would need more than ${MAX_INSTALMENTS} instalments. Add a smaller amount.`,
    };
  }

  let extraDates: string[] = [];
  if (added > 0) {
    const following = followingDates(input, added);
    if (!following.ok) return following;
    extraDates = following.value;
  }
  const dates = [...open.map((item) => item.dueDate), ...extraDates];

  const schedule =
    needed < open.length
      ? buildSchedule(principal, interest, dates)
      : buildFixedAmountSchedule(principal, interest, input.instalmentPaise, dates);
  // A few leftover paise from rounding do not deserve an instalment of their own.
  const last = schedule[schedule.length - 1];
  if (schedule.length > Math.max(1, open.length) && last.expectedPaise <= schedule.length) {
    const previous = schedule[schedule.length - 2];
    previous.principalPaise += last.principalPaise;
    previous.interestPaise += last.interestPaise;
    previous.expectedPaise += last.expectedPaise;
    schedule.pop();
  }

  const rows = schedule.map((row, index) => ({
    ...row,
    number: index < open.length ? open[index].number : highest + (index - open.length) + 1,
    isNew: index >= open.length,
  }));
  return {
    ok: true,
    value: { fromNumber: rows[0].number, rows, addedCount: rows.length - open.length },
  };
}
