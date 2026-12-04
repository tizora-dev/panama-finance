// Paying a loan off today with a discount: the customer pays less than what is owed, the money is
// recorded as a payment, and the rest is given up. The discount comes off the penalty first, then
// the interest, and only then the principal. Pure functions: preview and server use the same maths.

import { parseRateThousandths } from "@/lib/loans/reducing";
import type { Result } from "@/lib/loans/schedule";
import type { OwedNow } from "@/lib/loans/settlement";
import { formatPaise, parseMoneyToPaise } from "@/lib/money";
import type { ManualEntry, OpenInstalment } from "@/lib/payments/allocate";

/** How the Owner typed it: a discount in money or percent, or what the customer will pay. */
export type PayoffBy = "DISCOUNT" | "PERCENT" | "PAYS";

export type PayoffPlan = {
  paidPaise: number;
  discountPaise: number;
  /** What is actually collected of each part. */
  principalPaise: number;
  interestPaise: number;
  penaltyPaise: number;
  /** Part of the principal (money given out) that is given up. */
  principalLostPaise: number;
};

export function planPayoff(input: {
  owed: OwedNow;
  by: PayoffBy;
  value: string;
}): Result<PayoffPlan> {
  const { owed, by } = input;
  const total = owed.totalPaise;
  if (total <= 0) return { ok: false, error: "Nothing is owed on this loan." };

  let discount: number;
  if (by === "PERCENT") {
    const rate = parseRateThousandths(input.value);
    if (rate === null) return { ok: false, error: "Enter the discount in percent, for example 5." };
    discount = Math.round((total * rate) / 100_000);
  } else {
    const paise = parseMoneyToPaise(input.value);
    if (paise === null || paise <= 0) {
      return {
        ok: false,
        error:
          by === "PAYS"
            ? "Enter the amount the customer pays, for example 1450."
            : "Enter the discount, for example 100.",
      };
    }
    discount = by === "PAYS" ? total - paise : paise;
  }
  if (discount <= 0) {
    return {
      ok: false,
      error: `There is no discount: ${formatPaise(total)} is owed. For a full payment use Record payment.`,
    };
  }
  if (discount >= total) {
    return {
      ok: false,
      error: `The discount must be less than what is owed (${formatPaise(total)}).`,
    };
  }

  const paid = total - discount;
  const principal = Math.min(paid, owed.principalPaise);
  const interest = Math.min(paid - principal, owed.interestPaise);
  return {
    ok: true,
    value: {
      paidPaise: paid,
      discountPaise: discount,
      principalPaise: principal,
      interestPaise: interest,
      penaltyPaise: paid - principal - interest,
      principalLostPaise: owed.principalPaise - principal,
    },
  };
}

/** Places the collected principal, interest and penalty on the instalments, oldest first. */
export function payoffEntries(open: OpenInstalment[], plan: PayoffPlan): ManualEntry[] {
  const left = {
    principalPaise: plan.principalPaise,
    interestPaise: plan.interestPaise,
    penaltyPaise: plan.penaltyPaise,
  };
  return [...open]
    .sort((a, b) => a.number - b.number)
    .flatMap((item) => {
      const principalPaise = Math.min(left.principalPaise, item.principalLeftPaise);
      const interestPaise = Math.min(left.interestPaise, item.interestLeftPaise);
      const penaltyPaise = Math.min(left.penaltyPaise, item.penaltyLeftPaise);
      left.principalPaise -= principalPaise;
      left.interestPaise -= interestPaise;
      left.penaltyPaise -= penaltyPaise;
      return principalPaise + interestPaise + penaltyPaise > 0
        ? [{ number: item.number, principalPaise, interestPaise, penaltyPaise }]
        : [];
    });
}
