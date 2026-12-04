// Applying a payment to a loan's instalments, and (optionally) moving what is still unpaid on a
// part-paid instalment to the next one. Pure maths: no database, no browser.
//
// "Carry forward": the instalment that was part-paid is cut down to what has been paid on it, so it
// becomes Paid, and its unpaid principal, interest and penalty are added to the next instalment of the
// schedule. Nothing is lost or created: the loan's principal, interest and penalty totals do not change.

import type { AllocationLine } from "@/lib/payments/allocate";
import type { Result } from "@/lib/loans/schedule";

export type CarryInstalment = {
  id: string;
  number: number;
  principalDuePaise: number;
  interestDuePaise: number;
  penaltyPaise: number;
  principalPaidPaise: number;
  interestPaidPaise: number;
  penaltyPaidPaise: number;
  /** An instalment a restructure replaced; the unpaid amount is never moved onto it. */
  replaced: boolean;
};

export type CarryMove = {
  fromId: string;
  fromNumber: number;
  toId: string;
  toNumber: number;
  principalPaise: number;
  interestPaise: number;
  penaltyPaise: number;
};

export type AppliedPayment = { instalments: CarryInstalment[]; moves: CarryMove[] };

const unpaidOf = (item: CarryInstalment) => ({
  principal: Math.max(0, item.principalDuePaise - item.principalPaidPaise),
  interest: Math.max(0, item.interestDuePaise - item.interestPaidPaise),
  penalty: Math.max(0, item.penaltyPaise - item.penaltyPaidPaise),
});

/** Adds the payment's allocation to what has been paid, then carries the leftovers if asked to. */
export function applyPayment(input: {
  instalments: CarryInstalment[];
  lines: AllocationLine[];
  carryForward: boolean;
}): Result<AppliedPayment> {
  const items = input.instalments.map((item) => ({ ...item }));
  const byId = new Map(items.map((item) => [item.id, item]));

  for (const line of input.lines) {
    const item = byId.get(line.instalmentId);
    if (!item) return { ok: false, error: "An instalment of the payment was not found." };
    item.principalPaidPaise += line.principalPaise;
    item.interestPaidPaise += line.interestPaise;
    item.penaltyPaidPaise += line.penaltyPaise;
  }

  const moves: CarryMove[] = [];
  if (input.carryForward) {
    // Earliest first, so a chain (the next instalment also part-paid) is handled in order.
    const touched = [...input.lines].sort((a, b) => a.number - b.number);
    for (const line of touched) {
      const from = byId.get(line.instalmentId)!;
      const unpaid = unpaidOf(from);
      if (unpaid.principal + unpaid.interest + unpaid.penalty === 0) continue;

      const to = items
        .filter((item) => item.number > from.number && !item.replaced)
        .sort((a, b) => a.number - b.number)[0];
      if (!to) {
        return {
          ok: false,
          error: `Instalment ${from.number} is the last one, so there is no later instalment to move the balance to.`,
        };
      }

      from.principalDuePaise -= unpaid.principal;
      from.interestDuePaise -= unpaid.interest;
      from.penaltyPaise -= unpaid.penalty;
      to.principalDuePaise += unpaid.principal;
      to.interestDuePaise += unpaid.interest;
      to.penaltyPaise += unpaid.penalty;
      moves.push({
        fromId: from.id,
        fromNumber: from.number,
        toId: to.id,
        toNumber: to.number,
        principalPaise: unpaid.principal,
        interestPaise: unpaid.interest,
        penaltyPaise: unpaid.penalty,
      });
    }
  }
  return { ok: true, value: { instalments: items, moves } };
}

/**
 * For a loan that moves unpaid balances by itself: every instalment whose due date has passed
 * (before `today`) and that has been part paid is cut down to what was paid, and its unpaid principal
 * and interest are added to the next instalment. An instalment nothing has been paid on stays overdue
 * until the next instalment falls due, and then moves whole. The last instalment has nowhere to move
 * to, and one that still owes a penalty is left alone (the penalty has to be paid or waived first).
 * Earliest first, so a chain is handled in order.
 */
export function carryOverdue(input: {
  instalments: (CarryInstalment & { dueDate: string })[];
  today: string;
}): AppliedPayment & { instalments: (CarryInstalment & { dueDate: string })[] } {
  const items = input.instalments.map((item) => ({ ...item }));
  const moves: CarryMove[] = [];
  for (const from of [...items].sort((a, b) => a.number - b.number)) {
    if (from.replaced || from.dueDate >= input.today) continue;
    const unpaid = unpaidOf(from);
    const paid = from.principalPaidPaise + from.interestPaidPaise + from.penaltyPaidPaise;
    if (unpaid.principal + unpaid.interest === 0 || unpaid.penalty > 0) continue;

    const to = items
      .filter((item) => item.number > from.number && !item.replaced)
      .sort((a, b) => a.number - b.number)[0];
    if (!to) continue;
    // Nothing paid on it: it stays overdue until the next instalment falls due, then joins it.
    if (paid === 0 && to.dueDate > input.today) continue;

    from.principalDuePaise -= unpaid.principal;
    from.interestDuePaise -= unpaid.interest;
    to.principalDuePaise += unpaid.principal;
    to.interestDuePaise += unpaid.interest;
    moves.push({
      fromId: from.id,
      fromNumber: from.number,
      toId: to.id,
      toNumber: to.number,
      principalPaise: unpaid.principal,
      interestPaise: unpaid.interest,
      penaltyPaise: 0,
    });
  }
  return { instalments: items, moves };
}

/** Puts a carried amount back where it came from (when the payment is reversed). */
export function undoMove(
  from: CarryInstalment,
  to: CarryInstalment,
  move: { principalPaise: number; interestPaise: number; penaltyPaise: number },
): Result<{ from: CarryInstalment; to: CarryInstalment }> {
  const nextTo = {
    ...to,
    principalDuePaise: to.principalDuePaise - move.principalPaise,
    interestDuePaise: to.interestDuePaise - move.interestPaise,
    penaltyPaise: to.penaltyPaise - move.penaltyPaise,
  };
  // The next instalment cannot give back more than it has not been paid yet.
  if (
    nextTo.principalDuePaise < nextTo.principalPaidPaise ||
    nextTo.interestDuePaise < nextTo.interestPaidPaise ||
    nextTo.penaltyPaise < nextTo.penaltyPaidPaise
  ) {
    return {
      ok: false,
      error: `This payment moved an unpaid amount to instalment ${to.number}, which has been paid since. Reverse the later payments first.`,
    };
  }
  return {
    ok: true,
    value: {
      from: {
        ...from,
        principalDuePaise: from.principalDuePaise + move.principalPaise,
        interestDuePaise: from.interestDuePaise + move.interestPaise,
        penaltyPaise: from.penaltyPaise + move.penaltyPaise,
      },
      to: nextTo,
    },
  };
}
