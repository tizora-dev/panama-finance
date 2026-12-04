// Restructuring a loan: what is still owed is spread over a new schedule.
// Pure functions with no database or browser code, shared by the form's preview and the server.
//
// Rules (ASSUMPTIONS to confirm with the client; the proposal only lists "restructuring"):
//   * The new schedule repays the unpaid PRINCIPAL. The Owner chooses new interest on that principal
//     (it may be zero), and whether the old unpaid interest is carried into the new schedule or dropped.
//   * Unpaid penalty is either waived or left on the old instalment (it is not added to the new schedule).
//   * The first new due date cannot be in the past.

import {
  buildSchedule,
  computeInterestPaise,
  generateDueDates,
  type DueDateInput,
  type InterestType,
  type Result,
  type ScheduleRow,
} from "@/lib/loans/schedule";

export type Outstanding = {
  principalPaise: number;
  interestPaise: number;
  penaltyPaise: number;
};

export type InstalmentFigures = {
  principalDuePaise: number;
  interestDuePaise: number;
  penaltyPaise: number;
  principalPaidPaise: number;
  interestPaidPaise: number;
  penaltyPaidPaise: number;
};

/** What is still unpaid across a loan's instalments, split into principal, interest and penalty. */
export function outstandingOf(instalments: InstalmentFigures[]): Outstanding {
  const sum = (pick: (item: InstalmentFigures) => number) =>
    instalments.reduce((total, item) => total + Math.max(0, pick(item)), 0);
  return {
    principalPaise: sum((item) => item.principalDuePaise - item.principalPaidPaise),
    interestPaise: sum((item) => item.interestDuePaise - item.interestPaidPaise),
    penaltyPaise: sum((item) => item.penaltyPaise - item.penaltyPaidPaise),
  };
}

export type RestructureInput = DueDateInput & {
  outstanding: Outstanding;
  /** Add the old unpaid interest to the new schedule (true) or drop it (false). */
  carryOldInterest: boolean;
  newInterestType: InterestType;
  /** Money for FIXED_AMOUNT, a percentage of the outstanding principal for PERCENT_OF_LOAN. */
  newInterestValue: string;
  /** Today's date in the company's zone (YYYY-MM-DD). */
  today: string;
};

export type RestructurePlan = {
  principalPaise: number;
  newInterestPaise: number;
  carriedInterestPaise: number;
  interestPaise: number;
  totalPaise: number;
  instalmentPaise: number;
  rows: ScheduleRow[];
};

export function planRestructure(input: RestructureInput): Result<RestructurePlan> {
  const principal = input.outstanding.principalPaise;
  if (principal <= 0) return { ok: false, error: "There is no unpaid principal to restructure." };

  const interest = computeInterestPaise(principal, input.newInterestType, input.newInterestValue);
  if (!interest.ok) return interest;

  const dates = generateDueDates(input);
  if (!dates.ok) return dates;
  if (dates.value[0] < input.today) {
    return { ok: false, error: "The first new due date cannot be in the past." };
  }

  const carried = input.carryOldInterest ? input.outstanding.interestPaise : 0;
  const interestTotal = interest.value + carried;
  const rows = buildSchedule(principal, interestTotal, dates.value);
  return {
    ok: true,
    value: {
      principalPaise: principal,
      newInterestPaise: interest.value,
      carriedInterestPaise: carried,
      interestPaise: interestTotal,
      totalPaise: principal + interestTotal,
      instalmentPaise: rows[0].expectedPaise,
      rows,
    },
  };
}

export type WriteOffFigures = Outstanding & { totalPaise: number };

/** The amounts recorded when a loan is written off. */
export function writeOffFigures(outstanding: Outstanding): WriteOffFigures {
  return {
    ...outstanding,
    totalPaise: outstanding.principalPaise + outstanding.interestPaise + outstanding.penaltyPaise,
  };
}
