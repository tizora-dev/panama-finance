// How the money still owed splits into principal, interest and penalty. Pure maths.

export type OwedInstalment = {
  principalDuePaise: number;
  principalPaidPaise: number;
  interestDuePaise: number;
  interestPaidPaise: number;
  penaltyPaise: number;
  penaltyPaidPaise: number;
};

export type Breakdown = { principalPaise: number; interestPaise: number; penaltyPaise: number };

/** What is still unpaid, by kind, over some instalments. Nothing is ever counted below zero. */
export function owedBreakdown(instalments: OwedInstalment[]): Breakdown {
  const total: Breakdown = { principalPaise: 0, interestPaise: 0, penaltyPaise: 0 };
  for (const item of instalments) {
    total.principalPaise += Math.max(0, item.principalDuePaise - item.principalPaidPaise);
    total.interestPaise += Math.max(0, item.interestDuePaise - item.interestPaidPaise);
    total.penaltyPaise += Math.max(0, item.penaltyPaise - item.penaltyPaidPaise);
  }
  return total;
}

/** Whole-number shares that add up to 100 (largest remainder), for the bar. All zero when nothing is owed. */
export function sharesOf(parts: number[]): number[] {
  const sum = parts.reduce((a, b) => a + b, 0);
  if (sum <= 0) return parts.map(() => 0);
  const raw = parts.map((part) => (part / sum) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest);
  for (const { index } of order) {
    if (left <= 0) break;
    floors[index] += 1;
    left -= 1;
  }
  return floors;
}
