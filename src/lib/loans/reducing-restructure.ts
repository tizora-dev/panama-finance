// Restructuring a reducing-balance loan: from the next unpaid instalment on, the customer pays a new
// amount on new dates. The principal and the interest rate stay as they are, and everything before
// that instalment stays exactly as it was. Pure functions, used by the preview and when saving.

import { allDueDates, replayRows, type ReplayInput, type ReplayRow } from "@/lib/loans/reducing";
import { MAX_INSTALMENTS, type PaymentFrequency, type Result } from "@/lib/loans/schedule";
import { formatDate } from "@/lib/loans/summary";
import { parseMoneyToPaise } from "@/lib/money";

export type TermsChange = {
  /** The amount of one instalment from now on, such as "120". */
  instalmentAmount: string;
  frequency: PaymentFrequency;
  /** The first new due date (weekly and twice-monthly: the day to start from). */
  startDate: string;
  day1?: number;
  day2?: number;
};

export type RestructureBase = Omit<ReplayInput, "today">;

export type ReducingRestructurePlan = {
  /** The first instalment on the new terms. */
  fromNumber: number;
  instalmentPaise: number;
  firstDueDate: string;
  payDay1: number | null;
  payDay2: number | null;
  /** The instalments from `fromNumber` on, if every one is paid on time. */
  rows: ReplayRow[];
  /** The principal unpaid where the new terms start, and the interest from there on. */
  principalPaise: number;
  interestPaise: number;
};

const fail = (error: string) => ({ ok: false as const, error });

export function planReducingRestructure(input: {
  base: RestructureBase;
  change: TermsChange;
  today: string;
}): Result<ReducingRestructurePlan> {
  const { base, change, today } = input;
  if (change.frequency === "CUSTOM") {
    return fail("A reducing-balance loan needs a regular schedule, not custom dates.");
  }
  const paise = parseMoneyToPaise(change.instalmentAmount);
  if (paise === null || paise <= 0) {
    return fail("Enter the new amount of each instalment, for example 120.");
  }

  const now = replayRows({ ...base, today });
  const from = now.find((row) => {
    const done = base.paid.get(row.number);
    const paid = (done?.interestPaidPaise ?? 0) + (done?.principalPaidPaise ?? 0);
    return !row.closed && paid === 0 && row.dueDate > today;
  });
  if (!from) {
    return fail("There is no upcoming instalment to change. Try again after the next due date.");
  }

  const dates = allDueDates({
    frequency: change.frequency,
    firstDueDate: change.startDate,
    day1: change.day1,
    day2: change.day2,
  });
  if (!dates.ok) return dates;
  const first = dates.value[0];
  if (first <= today) return fail("The first new due date must be after today.");
  const previous = now.find((row) => row.number === from.number - 1);
  if (previous && first <= previous.dueDate) {
    return fail(`The first new due date must be after ${formatDate(previous.dueDate)}.`);
  }

  const next: RestructureBase = {
    ...base,
    dueDates: [...base.dueDates.slice(0, from.number - 1), ...dates.value].slice(
      0,
      MAX_INSTALMENTS,
    ),
    instalmentChanges: [
      ...(base.instalmentChanges ?? []).filter((item) => item.fromNumber < from.number),
      { fromNumber: from.number, paise },
    ],
  };
  const all = replayRows({ ...next, today });
  const principal =
    base.principalPaise + (base.topUps ?? []).reduce((sum, item) => sum + item.paise, 0);
  const repaid = all.reduce((sum, row) => sum + row.principalPaise, 0);
  const rows = all.filter((row) => row.number >= from.number);
  if (rows.length === 0 || repaid !== principal) {
    return fail(
      "That amount is too small: the loan would not be repaid. It must be well above the interest.",
    );
  }
  return {
    ok: true,
    value: {
      fromNumber: from.number,
      instalmentPaise: paise,
      firstDueDate: first,
      payDay1: change.frequency === "MONTHLY" ? Number(first.slice(8)) : (change.day1 ?? null),
      payDay2: change.frequency === "TWICE_MONTHLY" ? (change.day2 ?? null) : null,
      rows,
      principalPaise: rows[0].openingPaise,
      interestPaise: rows.reduce((sum, row) => sum + row.interestPaise, 0),
    },
  };
}
