// Reducing-balance loans. Pure functions with no database or browser code.
//
// How it works (the client's three example tables):
//   * Every instalment period the interest is a percentage of the principal still unpaid.
//   * A payment goes to interest first, then principal. Money paid above the instalment amount goes to
//     principal as well, so the next interest is lower.
//   * If a payment is less than the interest, the unpaid interest moves to the next instalment. The
//     principal does not change, and interest is never charged on unpaid interest.
//   * The number of instalments is not fixed: the schedule always runs until the principal reaches
//     zero, and the last instalment takes whatever is left.
//
// The schedule is therefore worked out again ("replayed") from what has actually been paid, every
// time something changes, so what is shown is always the loan as it stands today.

import {
  generateDueDates,
  MAX_INSTALMENTS,
  type PaymentFrequency,
  type Result,
  type ScheduleRow,
} from "@/lib/loans/schedule";
import { MAX_MONEY_PAISE, parseMoneyToPaise } from "@/lib/money";
import type { AllocationLine } from "@/lib/payments/allocate";

/** The rate as thousandths of a percent ("10" is 10000). Null when the text is not a valid rate. */
export function parseRateThousandths(text: string): number | null {
  const clean = text.replace(/[,\s]/g, "");
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(clean)) return null;
  const [whole, fraction = ""] = clean.split(".");
  const value = Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
  return value > 0 && value <= 100_000 ? value : null;
}

/** Interest for one period on `principalPaise`, rounded to the nearest paisa. */
export function periodInterest(principalPaise: number, rateThousandths: number): number {
  const numerator = BigInt(principalPaise) * BigInt(rateThousandths);
  return Number((numerator * BigInt(2) + BigInt(100_000)) / BigInt(200_000));
}

export type PaidSoFar = { interestPaidPaise: number; principalPaidPaise: number };

export type ReplayRow = ScheduleRow & {
  /** The principal still unpaid at the start of this instalment (top-ups already added). */
  openingPaise: number;
  /** True once the instalment is settled for good: paid in full, or its period is over. */
  closed: boolean;
  /** Only with `paidTotals`: how that instalment's payment was split. */
  paidSplit?: PaidSoFar;
  /** Set on a closed instalment that was not paid in full: the rest moved to the next one. */
  short?: boolean;
};

/** More money given on a running loan: added to the principal from instalment `fromNumber` on. */
export type TopUpAt = {
  fromNumber: number;
  paise: number;
  /** The rate for this top-up (thousandths of a percent). Null: the loan's current rate. */
  rateThousandths?: number | null;
  /** "NEW_ONLY": only the new money earns this rate. "WHOLE": the whole balance does, from here on. */
  applies?: "NEW_ONLY" | "WHOLE";
};

/** A part of the principal and the rate it earns. Principal paid back reduces the oldest part first. */
type Tranche = { paise: number; rate: number };

function trancheTotal(tranches: Tranche[]): number {
  return tranches.reduce((sum, item) => sum + item.paise, 0);
}

function trancheInterest(tranches: Tranche[]): number {
  return tranches.reduce((sum, item) => sum + periodInterest(item.paise, item.rate), 0);
}

function repayTranches(tranches: Tranche[], paise: number): void {
  let left = paise;
  for (const item of tranches) {
    const take = Math.min(left, item.paise);
    item.paise -= take;
    left -= take;
  }
}

export type ReplayInput = {
  /** The amount the loan started with (top-ups are not included). */
  principalPaise: number;
  topUps?: TopUpAt[];
  rateThousandths: number;
  /** The regular amount of one instalment. */
  instalmentPaise: number;
  /** A new instalment amount from an instalment on (a restructure), oldest first. */
  instalmentChanges?: { fromNumber: number; paise: number }[];
  /** Every due date the loan could ever use, oldest first. */
  dueDates: string[];
  /** What has been paid so far, by instalment number (1, 2, 3 ...). */
  paid: Map<number, PaidSoFar>;
  /**
   * For a loan entered later: only the money paid on each instalment is known. It is split here,
   * interest first, then principal, and `paid` is ignored.
   */
  paidTotals?: Map<number, number>;
  /** Interest the Owner did not charge, by instalment number. */
  waived?: Map<number, number>;
  /** Today in the company's calendar. An instalment closes once the next one has fallen due. */
  today: string;
};

/**
 * Works the whole schedule out from the start, using what has really been paid.
 *   * A closed instalment shows only what was paid on it; unpaid interest moves to the next one.
 *   * An open instalment shows what is expected of it; the ones after it are a projection.
 */
export function replayRows(input: ReplayInput): ReplayRow[] {
  const { rateThousandths, instalmentPaise, dueDates, paid, today } = input;
  const tranches: Tranche[] = [{ paise: input.principalPaise, rate: rateThousandths }];
  let currentRate = rateThousandths;
  let principal = input.principalPaise;
  let carried = 0;
  let lastPaid = 0;
  for (const [number, value] of paid) {
    if (value.interestPaidPaise + value.principalPaidPaise > 0)
      lastPaid = Math.max(lastPaid, number);
  }
  for (const [number, total] of input.paidTotals ?? []) {
    if (total > 0) lastPaid = Math.max(lastPaid, number);
  }

  // Top-ups not yet added to the principal, in the order they start to count.
  const waiting = [...(input.topUps ?? [])].sort((a, b) => a.fromNumber - b.fromNumber);
  const addNextTopUp = () => {
    const topUp = waiting.shift()!;
    if (topUp.applies === "WHOLE" && topUp.rateThousandths) {
      currentRate = topUp.rateThousandths;
      for (const item of tranches) item.rate = currentRate;
    }
    tranches.push({ paise: topUp.paise, rate: topUp.rateThousandths ?? currentRate });
    principal = trancheTotal(tranches);
  };

  const rows: ReplayRow[] = [];
  for (let index = 0; index < dueDates.length; index++) {
    const number = index + 1;
    while (waiting.length > 0 && waiting[0].fromNumber <= number) addNextTopUp();
    let opening = principal;
    if (principal === 0 && carried === 0 && number > lastPaid) break;

    const charged = trancheInterest(tranches) + carried;
    const interest = Math.max(0, charged - (input.waived?.get(number) ?? 0));
    const regular =
      input.instalmentChanges?.filter((item) => item.fromNumber <= number).at(-1)?.paise ??
      instalmentPaise;
    const expected = Math.min(Math.max(regular, interest), principal + interest);
    const plannedPrincipal = expected - interest;
    let done = paid.get(number) ?? { interestPaidPaise: 0, principalPaidPaise: 0 };
    if (input.paidTotals) {
      const total = input.paidTotals.get(number) ?? 0;
      const toInterest = Math.min(total, interest);
      done = {
        interestPaidPaise: toInterest,
        principalPaidPaise: Math.min(total - toInterest, principal),
      };
    }
    const paidSplit = input.paidTotals ? done : undefined;
    // More principal paid than was counted so far: the customer has repaid a top-up before the
    // instalment it was to count from (a full pay-off, say). It joins here so the money is counted
    // against it. This period's interest, worked out above, does not change.
    while (done.principalPaidPaise > principal && waiting.length > 0) {
      const before = principal;
      addNextTopUp();
      opening += principal - before;
    }
    const next = dueDates[index + 1];
    const settled =
      expected > 0 &&
      done.interestPaidPaise >= interest &&
      done.principalPaidPaise >= plannedPrincipal;
    const periodOver = next !== undefined && next <= today;

    if (settled || periodOver) {
      // Closed: only what was paid stays on this instalment. Unpaid interest moves on, unpaid principal
      // simply stays in the balance.
      const interestPaise = Math.min(done.interestPaidPaise, interest);
      const principalPaise = Math.min(done.principalPaidPaise, principal);
      carried = interest - interestPaise;
      principal -= principalPaise;
      repayTranches(tranches, principalPaise);
      rows.push({
        number,
        dueDate: dueDates[index],
        interestPaise,
        principalPaise,
        expectedPaise: interestPaise + principalPaise,
        openingPaise: opening,
        closed: true,
        ...(settled ? {} : { short: true }),
        ...(paidSplit ? { paidSplit } : {}),
      });
    } else {
      const principalPaise = Math.min(
        Math.max(plannedPrincipal, done.principalPaidPaise),
        principal,
      );
      carried = 0;
      principal -= principalPaise;
      repayTranches(tranches, principalPaise);
      rows.push({
        number,
        dueDate: dueDates[index],
        interestPaise: interest,
        principalPaise,
        expectedPaise: interest + principalPaise,
        openingPaise: opening,
        closed: false,
        ...(paidSplit ? { paidSplit } : {}),
      });
    }
  }
  return rows;
}

export type ReducingPlanInput = {
  principalPaise: number;
  /** The rate per instalment period, such as "10". */
  rateText: string;
  /** The amount of one instalment, such as "50". */
  instalmentAmount: string;
  frequency: PaymentFrequency;
  firstDueDate: string;
  day1?: number;
  day2?: number;
  disbursementDate: string;
};

export type ReducingPlan = {
  interestPaise: number;
  totalPayablePaise: number;
  instalmentPaise: number;
  rows: ScheduleRow[];
};

/** Every due date a loan could use (as many as the limit), from its frequency settings. */
export function allDueDates(input: {
  frequency: PaymentFrequency;
  firstDueDate: string;
  day1?: number;
  day2?: number;
}): Result<string[]> {
  return generateDueDates({ ...input, count: MAX_INSTALMENTS });
}

/** The schedule a new reducing loan starts with: every instalment paid on time. */
export function planReducing(input: ReducingPlanInput): Result<ReducingPlan> {
  if (input.frequency === "CUSTOM") {
    return {
      ok: false,
      error: "A reducing-balance loan needs a regular schedule, not custom dates.",
    };
  }
  if (!Number.isInteger(input.principalPaise) || input.principalPaise <= 0) {
    return { ok: false, error: "Enter the loan amount." };
  }
  if (input.principalPaise > MAX_MONEY_PAISE)
    return { ok: false, error: "Loan amount is too large." };
  const rate = parseRateThousandths(input.rateText);
  if (rate === null) {
    return {
      ok: false,
      error: "Enter the interest rate per instalment as a percentage, for example 10.",
    };
  }
  const instalmentPaise = parseMoneyToPaise(input.instalmentAmount);
  if (instalmentPaise === null || instalmentPaise <= 0) {
    return { ok: false, error: "Enter the amount of each instalment, for example 50." };
  }
  const firstInterest = periodInterest(input.principalPaise, rate);
  if (instalmentPaise <= firstInterest) {
    return {
      ok: false,
      error:
        "The instalment must be more than the first interest, or the loan would never be repaid.",
    };
  }

  const dates = allDueDates(input);
  if (!dates.ok) return dates;
  if (dates.value[0] < input.disbursementDate) {
    return { ok: false, error: "The first due date cannot be before the disbursement date." };
  }
  const rows = replayRows({
    principalPaise: input.principalPaise,
    rateThousandths: rate,
    instalmentPaise,
    dueDates: dates.value,
    paid: new Map(),
    today: input.disbursementDate,
  });
  const repaid = rows.reduce((sum, row) => sum + row.principalPaise, 0);
  if (rows.length === 0 || repaid !== input.principalPaise) {
    return {
      ok: false,
      error: `That amount needs more than ${MAX_INSTALMENTS} instalments. Enter a larger amount.`,
    };
  }
  const interestPaise = rows.reduce((sum, row) => sum + row.interestPaise, 0);
  return {
    ok: true,
    value: {
      interestPaise,
      totalPayablePaise: input.principalPaise + interestPaise,
      instalmentPaise,
      rows: rows.map((row) => ({
        number: row.number,
        dueDate: row.dueDate,
        principalPaise: row.principalPaise,
        interestPaise: row.interestPaise,
        expectedPaise: row.expectedPaise,
        openingPaise: row.openingPaise,
      })),
    },
  };
}

// ---- allocation -------------------------------------------------------------------------------

export type ReducingOpen = {
  id: string;
  number: number;
  interestLeftPaise: number;
  principalLeftPaise: number;
};

export type ReducingLine = {
  instalmentId: string;
  number: number;
  interestPaise: number;
  principalPaise: number;
  /** Part of principalPaise that is above what this instalment planned (it lowers the loan balance). */
  extraPrincipalPaise: number;
};

/** The most that can still be paid today: the current interest plus all the principal left. */
export function reducingPayoff(instalments: ReducingOpen[]): number {
  const open = instalments.filter((item) => item.interestLeftPaise + item.principalLeftPaise > 0);
  if (open.length === 0) return 0;
  const first = [...open].sort((a, b) => a.number - b.number)[0];
  return first.interestLeftPaise + open.reduce((sum, item) => sum + item.principalLeftPaise, 0);
}

/**
 * Splits a payment: the oldest open instalment gets interest first, then its principal. Anything
 * more goes to principal on that same instalment, which lowers the balance (and so the next interest).
 */
export function allocateReducing(input: {
  amountPaise: number;
  instalments: ReducingOpen[];
}): Result<{ line: ReducingLine; payoffPaise: number }> {
  const payoffPaise = reducingPayoff(input.instalments);
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    return { ok: false, error: "Enter the amount received." };
  }
  if (payoffPaise === 0) return { ok: false, error: "Nothing is outstanding on this loan." };
  if (input.amountPaise > payoffPaise) {
    return { ok: false, error: "The amount is more than the outstanding balance of this loan." };
  }
  const first = input.instalments
    .filter((item) => item.interestLeftPaise + item.principalLeftPaise > 0)
    .sort((a, b) => a.number - b.number)[0];
  const interestPaise = Math.min(input.amountPaise, first.interestLeftPaise);
  const principalPaise = input.amountPaise - interestPaise;
  return {
    ok: true,
    value: {
      payoffPaise,
      line: {
        instalmentId: first.id,
        number: first.number,
        interestPaise,
        principalPaise,
        extraPrincipalPaise: Math.max(0, principalPaise - first.principalLeftPaise),
      },
    },
  };
}

// ---- a whole payment: penalty, interest and principal ------------------------------------------

export type PaymentOpen = ReducingOpen & { penaltyLeftPaise: number };

export type ReducingPaymentSplit = {
  lines: AllocationLine[];
  /** The most this loan can be paid today: penalty, current interest and all the principal left. */
  payoffPaise: number;
  /** Principal above what the instalment planned (it lowers the balance), if any. */
  extra: { instalmentId: string; paise: number } | null;
};

/** How the person entering the payment split it, when they did not leave it to the usual order. */
export type ReducingManual = {
  penaltyPaise: number;
  interestPaise: number;
  principalPaise: number;
};

/**
 * One payment on a reducing loan. Usual order: penalty (if any), then interest, then principal, with
 * anything more going to principal. With `manual` the three figures are used as given, as long as
 * they add up to the amount and nothing is more than what is owed.
 */
export function allocateReducingPayment(input: {
  open: PaymentOpen[];
  amountPaise: number;
  manual?: ReducingManual | null;
}): Result<ReducingPaymentSplit> {
  const { open, amountPaise } = input;
  const penaltyTotal = open.reduce((sum, item) => sum + item.penaltyLeftPaise, 0);
  const payoffPaise = penaltyTotal + reducingPayoff(open);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    return { ok: false, error: "Enter the amount received." };
  }
  if (payoffPaise === 0) return { ok: false, error: "Nothing is outstanding on this loan." };
  if (amountPaise > payoffPaise) {
    return { ok: false, error: "The amount is more than the outstanding balance of this loan." };
  }

  const ordered = [...open].sort((a, b) => a.number - b.number);
  const first = ordered.find((item) => item.interestLeftPaise + item.principalLeftPaise > 0);
  const principalTotal = open.reduce((sum, item) => sum + item.principalLeftPaise, 0);

  let penaltyPaise: number;
  let interestPaise: number;
  let principalPaise: number;
  if (input.manual) {
    ({ penaltyPaise, interestPaise, principalPaise } = input.manual);
    const parts = [penaltyPaise, interestPaise, principalPaise];
    if (parts.some((part) => !Number.isInteger(part) || part < 0)) {
      return { ok: false, error: "Enter amounts such as 100 or 100.50 (zero or more)." };
    }
    if (penaltyPaise > penaltyTotal) {
      return { ok: false, error: "The penalty is more than what is owed." };
    }
    if (interestPaise > (first?.interestLeftPaise ?? 0)) {
      return { ok: false, error: "The interest is more than the interest due now." };
    }
    if (principalPaise > principalTotal) {
      return { ok: false, error: "The principal is more than the principal still unpaid." };
    }
    if (penaltyPaise + interestPaise + principalPaise !== amountPaise) {
      return { ok: false, error: "Penalty, interest and principal must add up to the amount." };
    }
  } else {
    penaltyPaise = Math.min(amountPaise, penaltyTotal);
    const rest = amountPaise - penaltyPaise;
    interestPaise = Math.min(rest, first?.interestLeftPaise ?? 0);
    principalPaise = rest - interestPaise;
  }

  const lines = new Map<string, AllocationLine>();
  const lineFor = (item: { id: string; number: number }) => {
    const existing = lines.get(item.id);
    if (existing) return existing;
    const line: AllocationLine = {
      instalmentId: item.id,
      number: item.number,
      penaltyPaise: 0,
      interestPaise: 0,
      principalPaise: 0,
      totalPaise: 0,
    };
    lines.set(item.id, line);
    return line;
  };
  let penaltyLeft = penaltyPaise;
  for (const item of ordered) {
    const take = Math.min(penaltyLeft, item.penaltyLeftPaise);
    if (take > 0) lineFor(item).penaltyPaise += take;
    penaltyLeft -= take;
  }
  let extra: ReducingPaymentSplit["extra"] = null;
  if (first && interestPaise + principalPaise > 0) {
    const line = lineFor(first);
    line.interestPaise = interestPaise;
    line.principalPaise = principalPaise;
    if (principalPaise > first.principalLeftPaise) {
      extra = { instalmentId: first.id, paise: principalPaise - first.principalLeftPaise };
    }
  }
  const result = [...lines.values()].sort((a, b) => a.number - b.number);
  for (const line of result) {
    line.totalPaise = line.penaltyPaise + line.interestPaise + line.principalPaise;
  }
  return { ok: true, value: { lines: result, payoffPaise, extra } };
}

// ---- top-up --------------------------------------------------------------------------------------

/**
 * Which instalment a top-up given on `givenOn` starts to count from: the first one that is still open,
 * has nothing paid on it yet, and ends on or after that day (the money sits in that period, so that
 * period's interest is worked out on the bigger balance). Null when there is no such instalment.
 */
export function topUpStart(
  rows: ReplayRow[],
  paidNumbers: Set<number>,
  givenOn: string,
): number | null {
  const row = rows.find(
    (item) => !item.closed && !paidNumbers.has(item.number) && item.dueDate >= givenOn,
  );
  return row ? row.number : null;
}

// ---- a loan given earlier ------------------------------------------------------------------------

export type ExistingReducingPlan = ReducingPlan & {
  /** What was paid on each instalment, split into interest and principal. */
  paid: { number: number; interestPaidPaise: number; principalPaidPaise: number }[];
  paidPaise: number;
  /** Principal still unpaid after those payments. */
  principalLeftPaise: number;
};

/** The instalments a payment can already have been made on: those due so far, and the next one. */
export function payableSoFar(dueDates: string[], today: string): string[] {
  const next = dueDates.findIndex((date) => date > today);
  return next === -1 ? dueDates : dueDates.slice(0, next + 1);
}

/**
 * The schedule of a loan that was given earlier, worked out from its original terms and what was
 * really paid on each instalment (nothing on one means its interest moved to the next).
 */
export function planExistingReducing(
  input: ReducingPlanInput & { today: string; paidByNumber: Map<number, number> },
): Result<ExistingReducingPlan> {
  const base = planReducing(input);
  if (!base.ok) return base;
  const rate = parseRateThousandths(input.rateText)!;
  const dates = allDueDates(input);
  if (!dates.ok) return dates;
  const payable = payableSoFar(dates.value, input.today).length;
  for (const [number, total] of input.paidByNumber) {
    if (!Number.isInteger(total) || total < 0) {
      return { ok: false, error: `Instalment ${number}: enter the amount paid, such as 200.` };
    }
    if (total > 0 && number > payable) {
      return { ok: false, error: `Instalment ${number} is not due yet.` };
    }
  }
  const rows = replayRows({
    principalPaise: input.principalPaise,
    rateThousandths: rate,
    instalmentPaise: base.value.instalmentPaise,
    dueDates: dates.value,
    paid: new Map(),
    paidTotals: input.paidByNumber,
    today: input.today,
  });
  for (const [number, total] of input.paidByNumber) {
    if (total === 0) continue;
    const split = rows.find((row) => row.number === number)?.paidSplit;
    if (!split || split.interestPaidPaise + split.principalPaidPaise !== total) {
      return {
        ok: false,
        error: `Instalment ${number}: more was entered than the loan owed at that time.`,
      };
    }
  }
  if (rows.reduce((sum, row) => sum + row.principalPaise, 0) !== input.principalPaise) {
    return {
      ok: false,
      error: `With these payments the loan needs more than ${MAX_INSTALMENTS} instalments.`,
    };
  }
  const paid = rows.flatMap((row) => {
    const split = row.paidSplit;
    return split && split.interestPaidPaise + split.principalPaidPaise > 0
      ? [{ number: row.number, ...split }]
      : [];
  });
  const principalPaid = paid.reduce((sum, item) => sum + item.principalPaidPaise, 0);
  const paidPaise = paid.reduce((sum, item) => sum + item.interestPaidPaise, principalPaid);
  const interestPaise = rows.reduce((sum, row) => sum + row.interestPaise, 0);
  const stillOwed = rows.reduce((sum, row) => sum + row.expectedPaise, 0) - paidPaise;
  if (stillOwed <= 0) {
    return { ok: false, error: "These payments repay the whole loan, so there is nothing to add." };
  }
  return {
    ok: true,
    value: {
      interestPaise,
      totalPayablePaise: input.principalPaise + interestPaise,
      instalmentPaise: base.value.instalmentPaise,
      rows: rows.map((row) => ({
        number: row.number,
        dueDate: row.dueDate,
        principalPaise: row.principalPaise,
        interestPaise: row.interestPaise,
        expectedPaise: row.expectedPaise,
        openingPaise: row.openingPaise,
      })),
      paid,
      paidPaise,
      principalLeftPaise: input.principalPaise - principalPaid,
    },
  };
}
