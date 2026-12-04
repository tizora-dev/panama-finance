import { describe, expect, it } from "vitest";
import {
  allocateReducing,
  allocateReducingPayment,
  allDueDates,
  periodInterest,
  planReducing,
  replayRows,
  topUpStart,
  type PaidSoFar,
  planExistingReducing,
} from "./reducing";

const paise = (rupees: number) => Math.round(rupees * 100);

/** Plays a loan period by period: payment n is made in period n, and the period then ends. */
function play(input: {
  principal: number;
  rate: number;
  amount: number;
  frequency: "WEEKLY" | "MONTHLY" | "TWICE_MONTHLY";
  first: string;
  day1?: number;
  day2?: number;
  payments: number[];
}) {
  const dates = allDueDates({
    frequency: input.frequency,
    firstDueDate: input.first,
    day1: input.day1,
    day2: input.day2,
  });
  if (!dates.ok) throw new Error(dates.error);
  const paid = new Map<number, PaidSoFar>();
  const common = {
    principalPaise: paise(input.principal),
    rateThousandths: input.rate * 1000,
    instalmentPaise: paise(input.amount),
    dueDates: dates.value,
  };
  input.payments.forEach((payment, index) => {
    const row = replayRows({ ...common, paid, today: dates.value[index] })[index];
    const interest = Math.min(paise(payment), row.interestPaise);
    paid.set(index + 1, {
      interestPaidPaise: interest,
      principalPaidPaise: paise(payment) - interest,
    });
  });
  // The schedule as it stands after the last payment, at the end of that period.
  return replayRows({ ...common, paid, today: dates.value[input.payments.length - 1] });
}

const sum = (rows: { interestPaise: number }[]) =>
  rows.reduce((total, row) => total + row.interestPaise, 0);

describe("periodInterest", () => {
  it("is a percentage of the principal, rounded to the paisa", () => {
    expect(periodInterest(paise(300), 10_000)).toBe(paise(30));
    expect(periodInterest(paise(216.86), 10_000)).toBe(2169);
  });
});

describe("reducing schedule from the client's tables", () => {
  it("monthly: 1,000 at 10%, 200 a month", () => {
    const rows = play({
      principal: 1000,
      rate: 10,
      amount: 200,
      frequency: "MONTHLY",
      first: "2026-12-01",
      payments: [200, 200, 200, 200, 200, 200, 200, 56.41],
    });
    expect(rows).toHaveLength(8);
    expect(sum(rows)).toBe(paise(456.41));
    expect(rows[7].expectedPaise).toBe(paise(56.41));
  });

  it("weekly: 700 at 10%, 100 a week, one week paying 150", () => {
    const rows = play({
      principal: 700,
      rate: 10,
      amount: 100,
      frequency: "WEEKLY",
      first: "2026-11-30",
      payments: [100, 150, 100, 100, 100, 100, 100, 100, 100, 100, 100, 28.8],
    });
    expect(rows).toHaveLength(12);
    expect(sum(rows)).toBe(paise(478.8));
    expect(rows[1].principalPaise).toBe(paise(83));
    expect(rows[11].expectedPaise).toBe(paise(28.8));
  });

  it("15 days: a short payment moves the unpaid interest on, the principal stays", () => {
    const rows = play({
      principal: 300,
      rate: 10,
      amount: 50,
      frequency: "TWICE_MONTHLY",
      first: "2026-11-30",
      day1: 15,
      day2: 30,
      payments: [50, 20, 50, 50, 50, 50, 50, 50, 50, 50, 48.42],
    });
    expect(rows).toHaveLength(11);
    expect(sum(rows)).toBe(paise(218.42));
    // Period 2: only 20 of the 28 interest was paid, so the principal did not move.
    expect(rows[1].principalPaise).toBe(0);
    expect(rows[2].interestPaise).toBe(paise(36));
    expect(rows[2].principalPaise).toBe(paise(14));
  });
});

describe("planReducing", () => {
  const base = {
    principalPaise: paise(700),
    rateText: "10",
    instalmentAmount: "100",
    frequency: "WEEKLY" as const,
    firstDueDate: "2026-11-30",
    disbursementDate: "2026-11-23",
  };

  it("works out the number of instalments and the interest", () => {
    const plan = planReducing(base);
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.value.rows.length).toBeGreaterThan(8);
  });

  it("refuses an instalment that does not even cover the interest", () => {
    expect(planReducing({ ...base, instalmentAmount: "70" }).ok).toBe(false);
  });

  it("refuses custom dates", () => {
    expect(planReducing({ ...base, frequency: "CUSTOM" }).ok).toBe(false);
  });
});

describe("allocateReducing", () => {
  const open = [
    { id: "a", number: 2, interestLeftPaise: paise(67), principalLeftPaise: paise(33) },
    { id: "b", number: 3, interestLeftPaise: paise(60), principalLeftPaise: paise(40) },
  ];

  it("pays interest first, then principal", () => {
    const result = allocateReducing({ amountPaise: paise(50), instalments: open });
    expect(result.ok && result.value.line).toMatchObject({
      number: 2,
      interestPaise: paise(50),
      principalPaise: 0,
    });
  });

  it("puts extra money on principal of the same instalment", () => {
    const result = allocateReducing({ amountPaise: paise(120), instalments: open });
    expect(result.ok && result.value.line).toMatchObject({
      number: 2,
      interestPaise: paise(67),
      principalPaise: paise(53),
      extraPrincipalPaise: paise(20),
    });
  });

  it("refuses more than the payoff (current interest plus all principal)", () => {
    expect(allocateReducing({ amountPaise: paise(141), instalments: open }).ok).toBe(false);
    expect(allocateReducing({ amountPaise: paise(140), instalments: open }).ok).toBe(true);
  });
});

describe("allocateReducingPayment", () => {
  const open = [
    {
      id: "a",
      number: 2,
      penaltyLeftPaise: 0,
      interestLeftPaise: paise(100),
      principalLeftPaise: paise(100),
    },
    {
      id: "b",
      number: 3,
      penaltyLeftPaise: 0,
      interestLeftPaise: paise(90),
      principalLeftPaise: paise(110),
    },
  ];

  it("200 on a 1,000 loan at 10%: 100 interest, 100 principal", () => {
    const result = allocateReducingPayment({ open, amountPaise: paise(200) });
    expect(result.ok && result.value.lines).toEqual([
      expect.objectContaining({ number: 2, interestPaise: paise(100), principalPaise: paise(100) }),
    ]);
  });

  it("150: interest first (100), 50 to principal", () => {
    const result = allocateReducingPayment({ open, amountPaise: paise(150) });
    expect(result.ok && result.value.lines[0]).toMatchObject({
      interestPaise: paise(100),
      principalPaise: paise(50),
    });
  });

  it("takes the owner's own split when it adds up", () => {
    const result = allocateReducingPayment({
      open,
      amountPaise: paise(150),
      manual: { penaltyPaise: 0, interestPaise: paise(60), principalPaise: paise(90) },
    });
    expect(result.ok && result.value.lines[0]).toMatchObject({
      interestPaise: paise(60),
      principalPaise: paise(90),
    });
  });

  it("refuses a split that does not add up or asks for too much interest", () => {
    const short = allocateReducingPayment({
      open,
      amountPaise: paise(150),
      manual: { penaltyPaise: 0, interestPaise: paise(60), principalPaise: paise(80) },
    });
    const tooMuch = allocateReducingPayment({
      open,
      amountPaise: paise(150),
      manual: { penaltyPaise: 0, interestPaise: paise(120), principalPaise: paise(30) },
    });
    expect(short.ok).toBe(false);
    expect(tooMuch.ok).toBe(false);
  });
});

describe("top-up", () => {
  const dates = allDueDates({ frequency: "MONTHLY", firstDueDate: "2026-12-01" });
  if (!dates.ok) throw new Error(dates.error);
  const base = {
    principalPaise: paise(1000),
    rateThousandths: 10000,
    instalmentPaise: paise(200),
    dueDates: dates.value,
    today: "2026-12-05",
  };
  // Instalment 1 paid in full (interest 100, principal 100): 900 is left.
  const paid = new Map<number, PaidSoFar>([
    [1, { interestPaidPaise: paise(100), principalPaidPaise: paise(100) }],
  ]);

  it("shows the opening principal of every instalment", () => {
    const rows = replayRows({ ...base, paid });
    expect(rows.slice(0, 3).map((row) => row.openingPaise)).toEqual([
      paise(1000),
      paise(900),
      paise(790),
    ]);
  });

  it("adds the money to the balance and works the interest out on the bigger amount", () => {
    const without = replayRows({ ...base, paid });
    const rows = replayRows({ ...base, paid, topUps: [{ fromNumber: 2, paise: paise(500) }] });
    // Instalment 2: opening 900 + 500 = 1400, interest 10% = 140 (it was 90).
    expect(rows[1].openingPaise).toBe(paise(1400));
    expect(rows[1].interestPaise).toBe(paise(140));
    expect(rows[1].principalPaise).toBe(paise(60));
    // Instalment 1 is not touched.
    expect(rows[0]).toEqual(without[0]);
    // The whole principal (1000 + 500) is still repaid, and later than before.
    expect(rows.reduce((sum, row) => sum + row.principalPaise, 0)).toBe(paise(1500));
    expect(rows.length).toBeGreaterThan(without.length);
  });

  it("a different rate on the new money only", () => {
    const rows = replayRows({
      ...base,
      paid,
      topUps: [{ fromNumber: 2, paise: paise(500), rateThousandths: 12000, applies: "NEW_ONLY" }],
    });
    // 900 at 10% = 90, plus 500 at 12% = 60.
    expect(rows[1].openingPaise).toBe(paise(1400));
    expect(rows[1].interestPaise).toBe(paise(150));
  });

  it("a different rate on the whole balance", () => {
    const rows = replayRows({
      ...base,
      paid,
      topUps: [{ fromNumber: 2, paise: paise(500), rateThousandths: 12000, applies: "WHOLE" }],
    });
    // 1,400 at 12% = 168. Instalment 1 keeps its 10%.
    expect(rows[1].interestPaise).toBe(paise(168));
    expect(rows[0].interestPaise).toBe(paise(100));
  });

  it("principal paid back reduces the older money first", () => {
    const rows = replayRows({
      ...base,
      paid,
      topUps: [{ fromNumber: 2, paise: paise(500), rateThousandths: 20000, applies: "NEW_ONLY" }],
    });
    // The first instalments are mostly the old 10% money; the 20% part stays untouched for a while.
    expect(rows[1].interestPaise).toBe(paise(90 + 100));
    expect(rows[2].interestPaise).toBeLessThan(rows[1].interestPaise);
    expect(rows.reduce((sum, row) => sum + row.principalPaise, 0)).toBe(paise(1500));
  });

  it("starts from the first open instalment with nothing paid that ends on or after the day", () => {
    const rows = replayRows({ ...base, paid });
    expect(topUpStart(rows, new Set([1]), "2026-12-05")).toBe(2);
    // Something already paid on instalment 2: the top-up counts from 3.
    expect(topUpStart(rows, new Set([1, 2]), "2026-12-05")).toBe(3);
    // Given later than instalment 2's date: from 3.
    expect(topUpStart(rows, new Set([1]), "2027-01-15")).toBe(3);
  });
});

describe("planExistingReducing", () => {
  const input = {
    principalPaise: 100_000,
    rateText: "10",
    instalmentAmount: "200",
    frequency: "MONTHLY" as const,
    firstDueDate: "2026-10-01",
    disbursementDate: "2026-09-01",
    today: "2026-11-27",
  };

  it("works out the balance left after the instalments already paid", () => {
    const result = planExistingReducing({
      ...input,
      paidByNumber: new Map([
        [1, 20_000],
        [2, 20_000],
      ]),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.principalLeftPaise).toBe(79_000);
    expect(result.value.paidPaise).toBe(40_000);
    expect(result.value.rows[2]).toMatchObject({
      openingPaise: 79_000,
      interestPaise: 7_900,
      principalPaise: 12_100,
    });
  });

  it("moves the interest of a missed instalment to the next one", () => {
    const result = planExistingReducing({ ...input, paidByNumber: new Map([[2, 20_000]]) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rows[0].expectedPaise).toBe(0);
    expect(result.value.rows[1]).toMatchObject({ interestPaise: 20_000, principalPaise: 0 });
    expect(result.value.principalLeftPaise).toBe(100_000);
  });

  it("stays the same when the saved split is replayed later", () => {
    const result = planExistingReducing({
      ...input,
      paidByNumber: new Map([
        [1, 30_000],
        [2, 5_000],
      ]),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const dates = allDueDates(input);
    expect(dates.ok).toBe(true);
    if (!dates.ok) return;
    const again = replayRows({
      principalPaise: input.principalPaise,
      rateThousandths: 10_000,
      instalmentPaise: 20_000,
      dueDates: dates.value,
      paid: new Map(result.value.paid.map((item) => [item.number, item])),
      today: input.today,
    });
    expect(again.map((row) => [row.interestPaise, row.principalPaise])).toEqual(
      result.value.rows.map((row) => [row.interestPaise, row.principalPaise]),
    );
  });

  it("refuses money on a later instalment, too much money, and a loan already repaid", () => {
    const paid = (number: number, paise: number) =>
      planExistingReducing({ ...input, paidByNumber: new Map([[number, paise]]) });
    expect(paid(5, 20_000).ok).toBe(false);
    expect(paid(1, 200_000).ok).toBe(false);
    expect(paid(1, 110_000).ok).toBe(false);
  });
});

describe("money entered late", () => {
  const input = {
    principalPaise: 100_000,
    rateThousandths: 10_000,
    instalmentPaise: 20_000,
    dueDates: ["2026-01-15", "2026-02-15", "2026-03-15", "2026-04-15"],
  };

  it("sees the schedule of the day it was received, not of today", () => {
    const then = replayRows({ ...input, paid: new Map(), today: "2026-01-15" });
    const now = replayRows({ ...input, paid: new Map(), today: "2026-02-20" });
    expect(then[0]).toMatchObject({ interestPaise: 10_000, principalPaise: 10_000 });
    expect(now[1].interestPaise).toBe(20_000);
  });

  it("marks an instalment closed short", () => {
    const rows = replayRows({
      ...input,
      paid: new Map([[1, { interestPaidPaise: 5_000, principalPaidPaise: 0 }]]),
      today: "2026-02-20",
    });
    expect(rows[0]).toMatchObject({ closed: true, short: true, expectedPaise: 5_000 });
    expect(rows[1].short).toBeUndefined();
  });
});

describe("paying off before a top-up's first instalment", () => {
  const dates = allDueDates({ frequency: "MONTHLY", firstDueDate: "2026-12-03", day1: 3 });
  if (!dates.ok) throw new Error(dates.error);
  // $1,000 given, $1,000 more counted from instalment 2, and money already paid on instalment 1.
  const rows = (principalPaidPaise: number, interestPaidPaise: number) =>
    replayRows({
      principalPaise: 100_000,
      rateThousandths: 10_000,
      instalmentPaise: 20_000,
      topUps: [{ fromNumber: 2, paise: 100_000 }],
      dueDates: dates.value,
      paid: new Map([[1, { principalPaidPaise, interestPaidPaise }]]),
      today: "2026-12-04",
    });

  it("counts the money against the top-up too", () => {
    const after = rows(190_000, 0);
    expect(after[0].principalPaise).toBe(190_000);
    expect(after[1]).toMatchObject({ openingPaise: 10_000, interestPaise: 1_000 });
    expect(after.reduce((sum, row) => sum + row.principalPaise, 0)).toBe(200_000);
  });

  it("ends the loan when everything is paid", () => {
    const after = rows(200_000, 10_000);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ principalPaise: 200_000, interestPaise: 10_000 });
  });
});

describe("interest not charged on an early payment", () => {
  const dates = allDueDates({ frequency: "MONTHLY", firstDueDate: "2027-01-15", day1: 15 });
  if (!dates.ok) throw new Error(dates.error);

  it("sends the rest to principal and lowers the next interest", () => {
    // $1,000 at 10%, $200: pay $200 early as $50 interest and $150 principal, $50 waived.
    const rows = replayRows({
      principalPaise: 100_000,
      rateThousandths: 10_000,
      instalmentPaise: 20_000,
      dueDates: dates.value,
      paid: new Map([[1, { interestPaidPaise: 5_000, principalPaidPaise: 15_000 }]]),
      waived: new Map([[1, 5_000]]),
      today: "2027-01-10",
    });
    expect(rows[0]).toMatchObject({ interestPaise: 5_000, principalPaise: 15_000, closed: true });
    expect(rows[1]).toMatchObject({ openingPaise: 85_000, interestPaise: 8_500 });
  });
});
