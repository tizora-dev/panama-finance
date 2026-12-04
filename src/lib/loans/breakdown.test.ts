import { describe, expect, it } from "vitest";
import { owedBreakdown, sharesOf } from "@/lib/loans/breakdown";

const item = (over: Partial<Parameters<typeof owedBreakdown>[0][number]> = {}) => ({
  principalDuePaise: 100_000,
  principalPaidPaise: 0,
  interestDuePaise: 10_000,
  interestPaidPaise: 0,
  penaltyPaise: 0,
  penaltyPaidPaise: 0,
  ...over,
});

describe("owedBreakdown", () => {
  it("adds up what is unpaid by kind", () => {
    expect(
      owedBreakdown([
        item(),
        item({ principalPaidPaise: 40_000, interestPaidPaise: 10_000, penaltyPaise: 5_000 }),
      ]),
    ).toEqual({ principalPaise: 160_000, interestPaise: 10_000, penaltyPaise: 5_000 });
  });

  it("a fully paid instalment owes nothing", () => {
    expect(
      owedBreakdown([item({ principalPaidPaise: 100_000, interestPaidPaise: 10_000 })]),
    ).toEqual({ principalPaise: 0, interestPaise: 0, penaltyPaise: 0 });
  });

  it("never goes below zero", () => {
    expect(owedBreakdown([item({ principalPaidPaise: 200_000 })]).principalPaise).toBe(0);
  });
});

describe("sharesOf", () => {
  it("adds up to exactly 100", () => {
    for (const parts of [
      [1, 1, 1],
      [7, 2, 1],
      [3333, 3333, 3334],
      [1, 0, 0],
    ]) {
      expect(sharesOf(parts).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });

  it("is zero when nothing is owed", () => {
    expect(sharesOf([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it("follows the sizes", () => {
    expect(sharesOf([75, 20, 5])).toEqual([75, 20, 5]);
  });
});
