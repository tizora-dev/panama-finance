// How a payment is split over a loan's instalments. Pure maths, shared by the payment form
// (preview) and the server (what is actually saved).
//
// Default rule (ASSUMPTION to confirm with the client): oldest instalment first, and inside one
// instalment penalty first, then interest, then principal. The person entering the payment may name
// one instalment to be paid first; the rest still go oldest first.

import { formatPaise } from "@/lib/money";

export type OpenInstalment = {
  id: string;
  number: number;
  /** What is still unpaid on this instalment, per component, in paise. */
  penaltyLeftPaise: number;
  interestLeftPaise: number;
  principalLeftPaise: number;
};

export type AllocationLine = {
  instalmentId: string;
  number: number;
  penaltyPaise: number;
  interestPaise: number;
  principalPaise: number;
  totalPaise: number;
};

export type AllocationResult =
  | { ok: true; lines: AllocationLine[]; outstandingPaise: number }
  | { ok: false; error: string; outstandingPaise: number };

function leftOf(instalment: OpenInstalment): number {
  return instalment.penaltyLeftPaise + instalment.interestLeftPaise + instalment.principalLeftPaise;
}

export function allocatePayment(input: {
  amountPaise: number;
  instalments: OpenInstalment[];
  /** Instalment number to pay first (optional). */
  firstNumber?: number | null;
}): AllocationResult {
  const open = input.instalments.filter((instalment) => leftOf(instalment) > 0);
  const outstandingPaise = open.reduce((sum, instalment) => sum + leftOf(instalment), 0);

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    return { ok: false, error: "Enter the amount received.", outstandingPaise };
  }
  if (outstandingPaise === 0) {
    return { ok: false, error: "Nothing is outstanding on this loan.", outstandingPaise };
  }
  if (input.amountPaise > outstandingPaise) {
    return {
      ok: false,
      error: "The amount is more than the outstanding balance of this loan.",
      outstandingPaise,
    };
  }

  const ordered = [...open].sort((a, b) => a.number - b.number);
  if (input.firstNumber) {
    const index = ordered.findIndex((instalment) => instalment.number === input.firstNumber);
    if (index > 0) ordered.unshift(...ordered.splice(index, 1));
  }

  let remaining = input.amountPaise;
  const lines: AllocationLine[] = [];
  for (const instalment of ordered) {
    if (remaining === 0) break;
    const penaltyPaise = Math.min(remaining, instalment.penaltyLeftPaise);
    remaining -= penaltyPaise;
    const interestPaise = Math.min(remaining, instalment.interestLeftPaise);
    remaining -= interestPaise;
    const principalPaise = Math.min(remaining, instalment.principalLeftPaise);
    remaining -= principalPaise;
    const totalPaise = penaltyPaise + interestPaise + principalPaise;
    if (totalPaise > 0) {
      lines.push({
        instalmentId: instalment.id,
        number: instalment.number,
        penaltyPaise,
        interestPaise,
        principalPaise,
        totalPaise,
      });
    }
  }
  return { ok: true, lines, outstandingPaise };
}

/** One instalment's share of a payment, as typed by the Owner. */
export type ManualEntry = {
  number: number;
  penaltyPaise: number;
  interestPaise: number;
  principalPaise: number;
};

const componentNames = {
  penaltyPaise: "penalty",
  interestPaise: "interest",
  principalPaise: "principal",
} as const;

/**
 * The Owner's own split of a payment: how much goes to each instalment's penalty, interest and principal.
 * Checked so that nothing is paid that is not owed (no component above what is left), no figure is
 * negative or fractional, an instalment is not listed twice, and the lines add up to exactly the amount.
 */
export function allocateManual(input: {
  amountPaise: number;
  instalments: OpenInstalment[];
  entries: ManualEntry[];
}): AllocationResult {
  const outstandingPaise = input.instalments.reduce((sum, item) => sum + leftOf(item), 0);
  const fail = (error: string): AllocationResult => ({ ok: false, error, outstandingPaise });

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    return fail("Enter the amount received.");
  }
  if (input.amountPaise > outstandingPaise) {
    return fail("The amount is more than the outstanding balance of this loan.");
  }

  const byNumber = new Map(input.instalments.map((item) => [item.number, item]));
  const seen = new Set<number>();
  const lines: AllocationLine[] = [];
  let total = 0;
  for (const entry of input.entries) {
    const parts = [entry.penaltyPaise, entry.interestPaise, entry.principalPaise];
    if (parts.some((part) => !Number.isInteger(part) || part < 0)) {
      return fail(
        `Instalment ${entry.number}: enter amounts such as 100 or 100.50 (zero or more).`,
      );
    }
    const sum = parts.reduce((a, b) => a + b, 0);
    if (sum === 0) continue;
    if (seen.has(entry.number)) return fail(`Instalment ${entry.number} is listed twice.`);
    seen.add(entry.number);
    const item = byNumber.get(entry.number);
    if (!item) return fail(`Instalment ${entry.number} has nothing left to pay.`);

    const left = {
      penaltyPaise: item.penaltyLeftPaise,
      interestPaise: item.interestLeftPaise,
      principalPaise: item.principalLeftPaise,
    };
    for (const key of Object.keys(componentNames) as (keyof typeof componentNames)[]) {
      if (entry[key] > left[key]) {
        return fail(
          `Instalment ${entry.number}: the ${componentNames[key]} is more than what is left (${formatPaise(left[key])}).`,
        );
      }
    }
    total += sum;
    lines.push({
      instalmentId: item.id,
      number: item.number,
      penaltyPaise: entry.penaltyPaise,
      interestPaise: entry.interestPaise,
      principalPaise: entry.principalPaise,
      totalPaise: sum,
    });
  }

  if (total !== input.amountPaise) {
    return fail(
      total < input.amountPaise
        ? `${formatPaise(input.amountPaise - total)} of the payment is not placed yet.`
        : `The split is ${formatPaise(total - input.amountPaise)} more than the payment.`,
    );
  }
  return { ok: true, lines: lines.sort((a, b) => a.number - b.number), outstandingPaise };
}
