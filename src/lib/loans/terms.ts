// The instalment and payment cycle a loan is on now. A restructure of a reducing-balance loan, and a
// top-up that changes the instalment, keep the loan's own (original) terms and record the new ones on
// their own record, so screens that show "what the customer pays now" read them from here. Pure
// functions.

import type { PaymentFrequency } from "@/lib/loans/schedule";

type Money = { toString(): string };

export type Terms<T extends Money> = {
  instalmentAmount: T;
  frequency: PaymentFrequency;
  payDay1: number | null;
  payDay2: number | null;
};

/** A restructure record; only those of reducing-balance loans fill in the new terms. */
export type TermsRecord<T extends Money> = {
  fromInstalment: number | null;
  instalmentAmount: T | null;
  frequency: PaymentFrequency | null;
  payDay1: number | null;
  payDay2: number | null;
  createdAt: Date;
};

/** A top-up; the instalment is filled in only when the top-up changed it. */
export type TermsTopUp<T extends Money> = { instalmentAmount: T | null; createdAt: Date };

const byTime = (a: { createdAt: Date }, b: { createdAt: Date }) =>
  a.createdAt.getTime() - b.createdAt.getTime();

export function currentTerms<T extends Money>(
  loan: Terms<T> & { restructures: TermsRecord<T>[]; topUps: TermsTopUp<T>[] },
): Terms<T> {
  const restructures = [...loan.restructures].sort(byTime);
  const latest = restructures.filter((item) => item.fromInstalment !== null).at(-1);
  const source = latest?.instalmentAmount && latest.frequency ? latest : null;
  // A flat-loan restructure writes its instalment on the loan itself, so it replaces earlier top-ups.
  const flat = restructures.filter((item) => item.fromInstalment === null).at(-1);
  const since = Math.max(source?.createdAt.getTime() ?? 0, flat?.createdAt.getTime() ?? 0);
  const topUp = [...loan.topUps]
    .filter((item) => item.instalmentAmount !== null && item.createdAt.getTime() > since)
    .sort(byTime)
    .at(-1);
  return {
    instalmentAmount: topUp?.instalmentAmount ?? source?.instalmentAmount ?? loan.instalmentAmount,
    frequency: source?.frequency ?? loan.frequency,
    payDay1: source ? source.payDay1 : loan.payDay1,
    payDay2: source ? source.payDay2 : loan.payDay2,
  };
}
