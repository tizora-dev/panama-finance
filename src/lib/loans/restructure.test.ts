import { describe, expect, it } from "vitest";
import {
  outstandingOf,
  planRestructure,
  writeOffFigures,
  type InstalmentFigures,
  type RestructureInput,
} from "./restructure";

const figures = (
  principalDue: number,
  interestDue: number,
  principalPaid = 0,
  interestPaid = 0,
  penalty = 0,
  penaltyPaid = 0,
): InstalmentFigures => ({
  principalDuePaise: principalDue,
  interestDuePaise: interestDue,
  penaltyPaise: penalty,
  principalPaidPaise: principalPaid,
  interestPaidPaise: interestPaid,
  penaltyPaidPaise: penaltyPaid,
});

describe("outstandingOf", () => {
  it("adds up what is unpaid, part by part", () => {
    const result = outstandingOf([
      figures(500_000, 50_000, 500_000, 50_000), // fully paid
      figures(500_000, 50_000, 200_000, 50_000, 10_000, 4_000), // part paid
      figures(500_000, 50_000, 0, 0), // untouched
    ]);
    expect(result).toEqual({
      principalPaise: 300_000 + 500_000,
      interestPaise: 0 + 50_000,
      penaltyPaise: 6_000,
    });
  });

  it("never lets an overpaid part go negative", () => {
    expect(outstandingOf([figures(100, 10, 500, 90)])).toEqual({
      principalPaise: 0,
      interestPaise: 0,
      penaltyPaise: 0,
    });
  });
});

describe("planRestructure", () => {
  const base: RestructureInput = {
    outstanding: { principalPaise: 800_000, interestPaise: 100_000, penaltyPaise: 30_000 },
    carryOldInterest: true,
    newInterestType: "PERCENT_OF_LOAN",
    newInterestValue: "5",
    frequency: "MONTHLY",
    count: 4,
    firstDueDate: "2026-11-01",
    today: "2026-10-13",
  };

  it("spreads the principal over the new schedule with new plus carried interest", () => {
    const result = planRestructure(base);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.principalPaise).toBe(800_000);
      expect(result.value.newInterestPaise).toBe(40_000); // 5% of 8,000
      expect(result.value.carriedInterestPaise).toBe(100_000);
      expect(result.value.interestPaise).toBe(140_000);
      expect(result.value.totalPaise).toBe(940_000);
      expect(result.value.rows).toHaveLength(4);
      expect(result.value.rows.reduce((sum, row) => sum + row.expectedPaise, 0)).toBe(940_000);
      expect(result.value.rows.map((row) => row.number)).toEqual([1, 2, 3, 4]);
    }
  });

  it("can drop the old interest", () => {
    const result = planRestructure({ ...base, carryOldInterest: false });
    expect(result.ok && result.value.interestPaise).toBe(40_000);
  });

  it("allows an interest freeze (zero new interest)", () => {
    const result = planRestructure({
      ...base,
      carryOldInterest: false,
      newInterestType: "FIXED_AMOUNT",
      newInterestValue: "0",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.interestPaise).toBe(0);
      expect(result.value.totalPaise).toBe(800_000);
    }
  });

  it("refuses a first due date in the past", () => {
    expect(planRestructure({ ...base, firstDueDate: "2026-10-01" }).ok).toBe(false);
  });

  it("accepts a first due date of today", () => {
    expect(planRestructure({ ...base, firstDueDate: "2026-10-13" }).ok).toBe(true);
  });

  it("refuses when no principal is left", () => {
    expect(
      planRestructure({
        ...base,
        outstanding: { principalPaise: 0, interestPaise: 500, penaltyPaise: 0 },
      }).ok,
    ).toBe(false);
  });

  it("supports custom dates", () => {
    const result = planRestructure({
      ...base,
      frequency: "CUSTOM",
      count: 0,
      firstDueDate: "",
      customDates: ["2026-11-10", "2026-12-20"],
    });
    expect(result.ok && result.value.rows.map((row) => row.dueDate)).toEqual([
      "2026-11-10",
      "2026-12-20",
    ]);
  });
});

describe("writeOffFigures", () => {
  it("totals the three parts", () => {
    expect(
      writeOffFigures({ principalPaise: 800_000, interestPaise: 100_000, penaltyPaise: 30_000 }),
    ).toEqual({
      principalPaise: 800_000,
      interestPaise: 100_000,
      penaltyPaise: 30_000,
      totalPaise: 930_000,
    });
  });
});
