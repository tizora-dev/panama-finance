// Top-up on a reducing-balance loan: the money is added to the unpaid principal from the next open
// instalment, and the instalment amount may be changed at the same time. The instalment must be more
// than one period's interest, or the principal would never go down. Pure functions: the "Top-up"
// preview and the server use the same maths.

import { replayRows, topUpStart, type ReplayInput } from "@/lib/loans/reducing";
import { MAX_INSTALMENTS } from "@/lib/loans/schedule";
import { formatPaise } from "@/lib/money";

export type ReducingTopUp = {
  amountPaise: number;
  /** Null: the loan's current rate. */
  rateThousandths: number | null;
  applies: "NEW_ONLY" | "WHOLE";
  /** YYYY-MM-DD */
  givenOn: string;
  /** The instalment from this top-up on (the current one when it is not being changed). */
  instalmentPaise: number;
};

export type ReducingTopUpPlan = {
  fromNumber: number;
  firstDueDate: string;
  /** The first instalment after the top-up, and its principal part. */
  firstPaise: number;
  firstPrincipalPaise: number;
  /** From `fromNumber` to the end, if every instalment is paid on time. */
  count: number;
  totalInterestPaise: number;
  totalPaise: number;
  lastDueDate: string;
};

export type ReducingTopUpResult =
  /** `interestPaise`: the interest of the first instalment after the top-up. */
  | { ok: true; interestPaise: number; value: ReducingTopUpPlan }
  | { ok: false; error: string; interestPaise?: number };

export function planReducingTopUp(input: {
  base: Omit<ReplayInput, "today">;
  topUp: ReducingTopUp;
  today: string;
}): ReducingTopUpResult {
  const { base, topUp, today } = input;
  const paidNumbers = new Set(
    [...base.paid]
      .filter(([, done]) => done.interestPaidPaise + done.principalPaidPaise > 0)
      .map(([number]) => number),
  );
  const from = topUpStart(replayRows({ ...base, today }), paidNumbers, topUp.givenOn);
  if (from === null) {
    return {
      ok: false,
      error:
        "There is no instalment left to start the refinance from. Add it after the next payment.",
    };
  }

  const changes = base.instalmentChanges ?? [];
  const current =
    changes.filter((item) => item.fromNumber <= from).at(-1)?.paise ?? base.instalmentPaise;
  const topUps = [
    ...(base.topUps ?? []),
    {
      fromNumber: from,
      paise: topUp.amountPaise,
      rateThousandths: topUp.rateThousandths,
      applies: topUp.applies,
    },
  ];
  const rows = replayRows({
    ...base,
    topUps,
    instalmentChanges:
      topUp.instalmentPaise === current
        ? changes
        : [
            ...changes.filter((item) => item.fromNumber < from),
            { fromNumber: from, paise: topUp.instalmentPaise },
          ],
    today,
  });
  const after = rows.filter((row) => row.number >= from);
  const first = after[0];
  if (!first) return { ok: false, error: "This loan's schedule could not be worked out." };
  const interestPaise = first.interestPaise;
  if (topUp.instalmentPaise <= interestPaise) {
    return {
      ok: false,
      interestPaise,
      error: `The instalment of ${formatPaise(topUp.instalmentPaise)} is too small: the interest alone is ${formatPaise(interestPaise)}, so the loan would never be repaid. Enter more than ${formatPaise(interestPaise)}.`,
    };
  }
  const principal = topUps.reduce((sum, item) => sum + item.paise, base.principalPaise);
  if (rows.reduce((sum, row) => sum + row.principalPaise, 0) !== principal) {
    return {
      ok: false,
      interestPaise,
      error: `With this instalment the loan needs more than ${MAX_INSTALMENTS} instalments. Enter a larger instalment.`,
    };
  }
  return {
    ok: true,
    interestPaise,
    value: {
      fromNumber: from,
      firstDueDate: first.dueDate,
      firstPaise: first.expectedPaise,
      firstPrincipalPaise: first.principalPaise,
      count: after.length,
      totalInterestPaise: after.reduce((sum, row) => sum + row.interestPaise, 0),
      totalPaise: after.reduce((sum, row) => sum + row.expectedPaise, 0),
      lastDueDate: after[after.length - 1].dueDate,
    },
  };
}
