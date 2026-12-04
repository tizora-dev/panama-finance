// Settlement: the Owner and a customer who is not paying agree one smaller figure for the whole debt.
// The old loan is closed as "Settled" and the agreed figure becomes a new loan. No money is given.
// Pure functions with no database or browser code, shared by the form's preview and the server.

import { outstandingOf, type InstalmentFigures, type Outstanding } from "@/lib/loans/restructure";
import { parseRateThousandths, planReducing, type ReducingPlan } from "@/lib/loans/reducing";
import { planLoan, type PaymentFrequency, type Result } from "@/lib/loans/schedule";
import { formatPaise, parseMoneyToPaise } from "@/lib/money";

export type OwedNow = Outstanding & { totalPaise: number };

/**
 * What the customer owes today. A flat loan owes everything still unpaid on its schedule. A
 * reducing-balance loan owes the penalty, the interest due now and the unpaid principal: interest on
 * later instalments has not been earned yet, so it is left out.
 */
export function owedNow(
  instalments: (InstalmentFigures & { number: number })[],
  reducing: boolean,
): OwedNow {
  const all = outstandingOf(instalments);
  let interestPaise = all.interestPaise;
  if (reducing) {
    const first = [...instalments]
      .sort((a, b) => a.number - b.number)
      .find(
        (item) =>
          item.interestDuePaise > item.interestPaidPaise ||
          item.principalDuePaise > item.principalPaidPaise,
      );
    interestPaise = first ? Math.max(0, first.interestDuePaise - first.interestPaidPaise) : 0;
  }
  return {
    principalPaise: all.principalPaise,
    interestPaise,
    penaltyPaise: all.penaltyPaise,
    totalPaise: all.principalPaise + interestPaise + all.penaltyPaise,
  };
}

export type SettlementInput = {
  owed: OwedNow;
  /** The agreed figure, typed by the Owner. */
  agreedAmount: string;
  /** Interest per instalment, a percentage of the unpaid balance; "0" or empty means none. */
  rate: string;
  instalmentAmount: string;
  frequency: Exclude<PaymentFrequency, "CUSTOM" | "TWICE_MONTHLY">;
  firstDueDate: string;
  /** Today in the company's calendar (YYYY-MM-DD). */
  today: string;
};

export type SettlementPlan = {
  agreedPaise: number;
  /** Part of the old debt the Owner gives up. */
  waivedPaise: number;
  /** The agreed figure is less than the money originally still out: shown as a warning. */
  belowPrincipalPaise: number;
  /** The rate of the new loan (reducing balance); null for a loan without interest. */
  rate: string | null;
  plan: ReducingPlan;
};

/** The new loan of a settlement: interest on the unpaid balance, like any reducing loan. */
export function planSettlement(input: SettlementInput): Result<SettlementPlan> {
  if (input.owed.totalPaise <= 0) return { ok: false, error: "Nothing is owed on this loan." };
  const agreedPaise = parseMoneyToPaise(input.agreedAmount);
  if (agreedPaise === null || agreedPaise <= 0) {
    return { ok: false, error: "Enter the agreed amount, for example 800." };
  }
  if (agreedPaise > input.owed.totalPaise) {
    return {
      ok: false,
      error: `The agreed amount is more than what is owed (${formatPaise(input.owed.totalPaise)}).`,
    };
  }
  if (!parseMoneyToPaise(input.instalmentAmount)) {
    return { ok: false, error: "Enter the amount of each instalment, for example 200." };
  }

  const rateText = input.rate.replace(/[,\s%]/g, "");
  const none = rateText === "" || Number(rateText) === 0;
  if (!none && parseRateThousandths(rateText) === null) {
    return { ok: false, error: "Enter the interest rate as a percentage, for example 8." };
  }
  const plan = none
    ? planLoan({
        principalPaise: agreedPaise,
        interestType: "FIXED_AMOUNT",
        interestValue: "0",
        disbursementDate: input.today,
        frequency: input.frequency,
        count: 0,
        instalmentAmount: input.instalmentAmount,
        firstDueDate: input.firstDueDate,
      })
    : planReducing({
        principalPaise: agreedPaise,
        rateText,
        instalmentAmount: input.instalmentAmount,
        disbursementDate: input.today,
        frequency: input.frequency,
        firstDueDate: input.firstDueDate,
      });
  if (!plan.ok) return plan;
  return {
    ok: true,
    value: {
      agreedPaise,
      waivedPaise: input.owed.totalPaise - agreedPaise,
      belowPrincipalPaise: Math.max(0, input.owed.principalPaise - agreedPaise),
      rate: none ? null : rateText,
      plan: plan.value,
    },
  };
}

export type SettledRow = {
  /** Interest that was really asked on this instalment. */
  interestPaise: number;
  expectedPaise: number;
  /** What was still unpaid when the loan was closed; nobody will be asked for it. */
  givenUpPaise: number;
};

/**
 * The schedule of a settled loan, for display. Nothing is due on it any more. On a reducing-balance
 * loan, interest on instalments after the one that was running was never owed, so it is not shown.
 */
export function settledRows(
  instalments: (InstalmentFigures & { number: number })[],
  reducing: boolean,
): Map<number, SettledRow> {
  const ordered = [...instalments].sort((a, b) => a.number - b.number);
  const running = ordered.find(
    (item) =>
      item.interestDuePaise > item.interestPaidPaise ||
      item.principalDuePaise > item.principalPaidPaise,
  )?.number;
  return new Map(
    ordered.map((item) => {
      const neverOwed = reducing && running !== undefined && item.number > running;
      const interestPaise = neverOwed ? item.interestPaidPaise : item.interestDuePaise;
      const givenUpPaise =
        Math.max(0, item.principalDuePaise - item.principalPaidPaise) +
        Math.max(0, interestPaise - item.interestPaidPaise) +
        Math.max(0, item.penaltyPaise - item.penaltyPaidPaise);
      return [
        item.number,
        { interestPaise, expectedPaise: item.principalDuePaise + interestPaise, givenUpPaise },
      ];
    }),
  );
}
