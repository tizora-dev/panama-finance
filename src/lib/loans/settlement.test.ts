import { describe, expect, it } from "vitest";
import { owedNow, planSettlement, settledRows, type SettlementInput } from "./settlement";

const row = (number: number, principal: number, interest: number, penalty = 0) => ({
  number,
  principalDuePaise: principal,
  interestDuePaise: interest,
  penaltyPaise: penalty,
  principalPaidPaise: 0,
  interestPaidPaise: 0,
  penaltyPaidPaise: 0,
});

const owed = {
  principalPaise: 50_000,
  interestPaise: 70_000,
  penaltyPaise: 0,
  totalPaise: 120_000,
};

const base: SettlementInput = {
  owed,
  agreedAmount: "800",
  rate: "0",
  instalmentAmount: "100",
  frequency: "MONTHLY",
  firstDueDate: "2027-01-01",
  today: "2026-11-27",
};

describe("owedNow", () => {
  it("counts the whole unpaid schedule of a flat loan", () => {
    const result = owedNow([row(1, 25_000, 5_000, 100), row(2, 25_000, 5_000)], false);
    expect(result.totalPaise).toBe(60_100);
  });

  it("leaves out interest not yet earned on a reducing loan", () => {
    // Closed rows ask for nothing, the open one carries the unpaid interest, later ones are forecasts.
    const result = owedNow([row(1, 0, 0), row(2, 15_000, 70_000), row(3, 35_000, 3_500)], true);
    expect(result).toEqual({
      principalPaise: 50_000,
      interestPaise: 70_000,
      penaltyPaise: 0,
      totalPaise: 120_000,
    });
  });
});

describe("planSettlement", () => {
  it("turns the agreed figure into instalments and shows what is given up", () => {
    const result = planSettlement(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.waivedPaise).toBe(40_000);
    expect(result.value.plan.rows).toHaveLength(8);
    expect(result.value.plan.totalPayablePaise).toBe(80_000);
    expect(result.value.belowPrincipalPaise).toBe(0);
  });

  it("charges interest on the unpaid balance of the new loan", () => {
    // $800 at 8% a month, $200 each: first $64 interest, then 8% of the $664 left.
    const result = planSettlement({ ...base, rate: "8", instalmentAmount: "200" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rate).toBe("8");
    expect(result.value.plan.rows[0]).toMatchObject({
      interestPaise: 6_400,
      principalPaise: 13_600,
    });
    expect(result.value.plan.rows[1]).toMatchObject({ interestPaise: 5_312 });
    const repaid = result.value.plan.rows.reduce((sum, item) => sum + item.principalPaise, 0);
    expect(repaid).toBe(80_000);
  });

  it("treats empty interest as none", () => {
    const result = planSettlement({ ...base, rate: "" });
    expect(result.ok && result.value.plan.interestPaise).toBe(0);
    expect(result.ok && result.value.rate).toBeNull();
  });

  it("refuses an instalment that does not even pay the interest", () => {
    expect(planSettlement({ ...base, rate: "8", instalmentAmount: "64" }).ok).toBe(false);
    expect(planSettlement({ ...base, instalmentAmount: "" }).ok).toBe(false);
  });

  it("accepts a figure below the principal and says by how much", () => {
    const result = planSettlement({ ...base, agreedAmount: "400" });
    expect(result.ok && result.value.belowPrincipalPaise).toBe(10_000);
  });

  it("refuses nothing, zero and more than is owed", () => {
    expect(planSettlement({ ...base, agreedAmount: "" }).ok).toBe(false);
    expect(planSettlement({ ...base, agreedAmount: "0" }).ok).toBe(false);
    expect(planSettlement({ ...base, agreedAmount: "1300" }).ok).toBe(false);
  });
});

describe("settledRows", () => {
  // $2,237.70 principal: $200 paid as interest, then $2,161.47 as principal, $100 given up.
  const rows = [
    { ...row(3, 216_147, 22_377), principalPaidPaise: 216_147, interestPaidPaise: 20_000 },
    row(4, 7_623, 762),
  ];

  it("shows what was given up and drops interest that was never owed", () => {
    const result = settledRows(rows, true);
    expect(result.get(3)).toEqual({
      interestPaise: 22_377,
      expectedPaise: 238_524,
      givenUpPaise: 2_377,
    });
    expect(result.get(4)).toEqual({ interestPaise: 0, expectedPaise: 7_623, givenUpPaise: 7_623 });
  });

  it("keeps the whole schedule of a flat loan as given up", () => {
    expect(settledRows(rows, false).get(4)?.givenUpPaise).toBe(8_385);
  });
});
