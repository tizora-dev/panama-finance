import { describe, expect, it } from "vitest";
import { payoffEntries, planPayoff } from "@/lib/loans/payoff";
import { allocateManual, type OpenInstalment } from "@/lib/payments/allocate";

// $1,540 owed: $1,400 principal and $140 interest on seven instalments.
const owed = {
  principalPaise: 140_000,
  interestPaise: 14_000,
  penaltyPaise: 0,
  totalPaise: 154_000,
};
const open: OpenInstalment[] = Array.from({ length: 7 }, (_, index) => ({
  id: String(index + 4),
  number: index + 4,
  principalLeftPaise: 20_000,
  interestLeftPaise: 2_000,
  penaltyLeftPaise: 0,
}));

describe("pay off today with a discount", () => {
  it("takes the discount as money, percent or the amount paid", () => {
    const money = planPayoff({ owed, by: "DISCOUNT", value: "100" });
    const percent = planPayoff({ owed, by: "PERCENT", value: "5" });
    const pays = planPayoff({ owed, by: "PAYS", value: "1450" });
    expect(money.ok && money.value.paidPaise).toBe(144_000);
    expect(percent.ok && percent.value.discountPaise).toBe(7_700);
    expect(pays.ok && pays.value.discountPaise).toBe(9_000);
  });

  it("gives up interest before principal", () => {
    const small = planPayoff({ owed, by: "DISCOUNT", value: "100" });
    expect(small.ok && small.value).toMatchObject({ interestPaise: 4_000, principalLostPaise: 0 });
    const big = planPayoff({ owed, by: "DISCOUNT", value: "200" });
    expect(big.ok && big.value).toMatchObject({ interestPaise: 0, principalLostPaise: 6_000 });
  });

  it("refuses no discount and a discount of everything", () => {
    expect(planPayoff({ owed, by: "PAYS", value: "1540" }).ok).toBe(false);
    expect(planPayoff({ owed, by: "PERCENT", value: "100" }).ok).toBe(false);
    expect(planPayoff({ owed, by: "DISCOUNT", value: "" }).ok).toBe(false);
  });

  it("places the money on the instalments so that it adds up", () => {
    const plan = planPayoff({ owed, by: "DISCOUNT", value: "100" });
    if (!plan.ok) throw new Error(plan.error);
    const result = allocateManual({
      amountPaise: plan.value.paidPaise,
      instalments: open,
      entries: payoffEntries(open, plan.value),
    });
    expect(result.ok).toBe(true);
  });
});
