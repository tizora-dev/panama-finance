import { describe, expect, it } from "vitest";
import { allDueDates, type ReplayInput } from "@/lib/loans/reducing";
import { planReducingTopUp } from "@/lib/loans/reducing-top-up";
import { currentTerms } from "@/lib/loans/terms";

const dates = allDueDates({ frequency: "MONTHLY", firstDueDate: "2027-01-15", day1: 15 });
if (!dates.ok) throw new Error(dates.error);

// $1,175 unpaid at 10% an instalment, paying $125.
const base: Omit<ReplayInput, "today"> = {
  principalPaise: 117_500,
  rateThousandths: 10_000,
  instalmentPaise: 12_500,
  dueDates: dates.value,
  paid: new Map(),
};

const plan = (instalmentPaise: number) =>
  planReducingTopUp({
    base,
    topUp: {
      amountPaise: 50_000,
      rateThousandths: null,
      applies: "NEW_ONLY",
      givenOn: "2026-12-04",
      instalmentPaise,
    },
    today: "2026-12-04",
  });

describe("top-up with a new instalment (reducing balance)", () => {
  it("refuses an instalment that is not more than the interest", () => {
    for (const paise of [12_500, 16_750]) {
      const result = plan(paise);
      expect(result.ok).toBe(false);
      expect(result.interestPaise).toBe(16_750);
    }
  });

  it("splits the new instalment into interest and principal", () => {
    const result = plan(25_000);
    if (!result.ok) throw new Error(result.error);
    expect(result.interestPaise).toBe(16_750);
    expect(result.value.firstPaise).toBe(25_000);
    expect(result.value.firstPrincipalPaise).toBe(8_250);
    expect(result.value.count).toBe(12);
    expect(result.value.totalInterestPaise).toBe(123_580);
    expect(result.value.totalPaise).toBe(291_080);
  });

  it("allows lowering the instalment while it stays above the interest", () => {
    const high = planReducingTopUp({
      base: { ...base, instalmentPaise: 40_000 },
      topUp: {
        amountPaise: 50_000,
        rateThousandths: null,
        applies: "NEW_ONLY",
        givenOn: "2026-12-04",
        instalmentPaise: 20_000,
      },
      today: "2026-12-04",
    });
    expect(high.ok && high.value.firstPaise).toBe(20_000);
  });
});

describe("the instalment the customer pays now", () => {
  const loan = {
    instalmentAmount: "125",
    frequency: "MONTHLY" as const,
    payDay1: 15,
    payDay2: null,
  };
  const topUp = { instalmentAmount: "250", createdAt: new Date("2027-01-01") };
  const flatRestructure = {
    fromInstalment: null,
    instalmentAmount: null,
    frequency: null,
    payDay1: null,
    payDay2: null,
    createdAt: new Date("2027-02-01"),
  };

  it("comes from the latest top-up that changed it", () => {
    const later = { instalmentAmount: null, createdAt: new Date("2027-03-01") };
    expect(
      currentTerms<string>({ ...loan, restructures: [], topUps: [topUp, later] }).instalmentAmount,
    ).toBe("250");
  });

  it("is not taken from a top-up made before a later restructure", () => {
    expect(
      currentTerms<string>({ ...loan, restructures: [flatRestructure], topUps: [topUp] })
        .instalmentAmount,
    ).toBe("125");
  });
});
