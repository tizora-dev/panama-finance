import { describe, expect, it } from "vitest";
import { allDueDates, replayRows } from "@/lib/loans/reducing";
import { planReducingRestructure, type RestructureBase } from "@/lib/loans/reducing-restructure";

// 1000 at 10% a month, 200 an instalment; the first one (100 interest + 100 principal) is paid.
const dates = allDueDates({ frequency: "MONTHLY", firstDueDate: "2026-01-05", day1: 5 });
if (!dates.ok) throw new Error(dates.error);

const base: RestructureBase = {
  principalPaise: 100000,
  rateThousandths: 10000,
  instalmentPaise: 20000,
  dueDates: dates.value,
  paid: new Map([[1, { interestPaidPaise: 10000, principalPaidPaise: 10000 }]]),
};
const change = { instalmentAmount: "120", frequency: "MONTHLY", startDate: "2026-02-10" } as const;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("planReducingRestructure", () => {
  it("changes the amount and dates from the next unpaid instalment", () => {
    const result = planReducingRestructure({ base, change, today: "2026-01-10" });
    if (!result.ok) throw new Error(result.error);
    const plan = result.value;
    expect(plan.fromNumber).toBe(2);
    expect(plan.principalPaise).toBe(90000);
    expect(plan.rows[0]).toMatchObject({
      dueDate: "2026-02-10",
      interestPaise: 9000,
      principalPaise: 3000,
    });
    expect(plan.rows[1].dueDate).toBe("2026-03-10");
    expect(sum(plan.rows.map((row) => row.principalPaise))).toBe(90000);
    expect(plan.payDay1).toBe(10);
  });

  it("leaves the instalments before it as they were", () => {
    const result = planReducingRestructure({ base, change, today: "2026-01-10" });
    if (!result.ok) throw new Error(result.error);
    const rows = replayRows({
      ...base,
      dueDates: [base.dueDates[0], ...result.value.rows.map((row) => row.dueDate)],
      instalmentChanges: [{ fromNumber: 2, paise: 12000 }],
      today: "2026-01-10",
    });
    expect(rows[0]).toMatchObject({ dueDate: "2026-01-05", expectedPaise: 20000 });
  });

  it("keeps an overdue instalment on its old terms", () => {
    const result = planReducingRestructure({
      base,
      change: { ...change, startDate: "2026-03-10" },
      today: "2026-02-20",
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.fromNumber).toBe(3);
  });

  it("works with a weekly cycle", () => {
    const result = planReducingRestructure({
      base,
      change: { instalmentAmount: "150", frequency: "WEEKLY", startDate: "2026-01-12", day1: 1 },
      today: "2026-01-10",
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.rows.slice(0, 2).map((row) => row.dueDate)).toEqual([
      "2026-01-12",
      "2026-01-19",
    ]);
  });

  it("refuses an amount that never repays the loan, a past date and custom dates", () => {
    const today = "2026-01-10";
    expect(
      planReducingRestructure({ base, change: { ...change, instalmentAmount: "90" }, today }).ok,
    ).toBe(false);
    expect(
      planReducingRestructure({ base, change: { ...change, startDate: "2026-01-09" }, today }).ok,
    ).toBe(false);
    expect(
      planReducingRestructure({ base, change: { ...change, frequency: "CUSTOM" }, today }).ok,
    ).toBe(false);
  });
});
