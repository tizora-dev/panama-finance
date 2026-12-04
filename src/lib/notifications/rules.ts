// Works out which internal alerts should exist right now. Pure functions: no database, no browser.
//
// The rules (the proposal, section 12):
//   Payment due               an instalment falls due today or in the next few days and is unpaid
//   Payment overdue           a loan has at least one overdue unpaid instalment
//   Multiple missed           a loan has several overdue unpaid instalments
//   Loan maturity             the last instalment of a loan falls due soon and money is still owed
//   Pending approval          a cheque / bank / online payment waits for the Owner to confirm
//   Follow-up required        a follow-up someone set for a customer has reached its date
//   Payment confirmed/rejected  the Owner decided on a payment an agent entered (told to that agent)
//
// Each alert has a stable `key`. The same thing therefore never alerts twice, and when the cause goes
// away the alert is resolved (see sync.ts). The Owner chooses the thresholds and which kinds are on
// in Settings.

import { addDays } from "@/lib/loans/collections";
import { balanceOf, formatDate, summarise, type InstalmentLine } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";
import { methodLabels, type PaymentMethod } from "@/lib/payments/methods";

export type NotificationType =
  | "PAYMENT_DUE"
  | "PAYMENT_OVERDUE"
  | "MULTIPLE_MISSED"
  | "LOAN_MATURITY"
  | "PENDING_APPROVAL"
  | "FOLLOW_UP"
  | "PAYMENT_CONFIRMED"
  | "PAYMENT_REJECTED";

export type NotificationSettings = {
  /** "Payment due" starts this many days before the due date. */
  dueDaysAhead: number;
  /** "Multiple missed" starts at this many overdue instalments on one loan. */
  missedThreshold: number;
  /** "Loan maturity" starts this many days before the last instalment. */
  maturityDaysAhead: number;
  dueEnabled: boolean;
  overdueEnabled: boolean;
  missedEnabled: boolean;
  maturityEnabled: boolean;
  pendingEnabled: boolean;
  followUpEnabled: boolean;
  decisionEnabled: boolean;
};

/** What a company uses until its Owner changes it. */
export const defaultNotificationSettings: NotificationSettings = {
  dueDaysAhead: 3,
  missedThreshold: 2,
  maturityDaysAhead: 7,
  dueEnabled: true,
  overdueEnabled: true,
  missedEnabled: true,
  maturityEnabled: true,
  pendingEnabled: true,
  followUpEnabled: true,
  decisionEnabled: true,
};

/** How long a "payment confirmed / rejected" message stays up. */
export const DECISION_DAYS = 7;

export type LoanForAlerts = {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  /** The live instalments only (not ones replaced by a restructure). */
  instalments: InstalmentLine[];
};

export type PendingPaymentForAlerts = {
  id: string;
  receiptNumber: string;
  amountPaise: number;
  method: PaymentMethod;
  reference: string | null;
  customerId: string;
  customerName: string;
  loanCode: string;
  enteredByName: string;
};

export type FollowUpForAlerts = {
  id: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  /** YYYY-MM-DD */
  dueDate: string;
  note: string;
  assignedToId: string;
  assignedToName: string;
};

export type DecidedPaymentForAlerts = {
  id: string;
  receiptNumber: string;
  amountPaise: number;
  customerId: string;
  customerName: string;
  loanCode: string;
  /** The agent who entered it: the one to tell. */
  enteredById: string;
  decidedByName: string;
  confirmed: boolean;
  /** Why it was rejected. */
  note: string | null;
};

export type Candidate = {
  type: NotificationType;
  key: string;
  title: string;
  body: string;
  customerId: string | null;
  loanId: string | null;
  paymentId: string | null;
  /** Set when only one person should see it. */
  userId: string | null;
  /** YYYY-MM-DD */
  relatedDate: string | null;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function buildCandidates(input: {
  today: string;
  loans: LoanForAlerts[];
  pendingPayments: PendingPaymentForAlerts[];
  followUps?: FollowUpForAlerts[];
  decidedPayments?: DecidedPaymentForAlerts[];
  settings?: NotificationSettings;
}): Candidate[] {
  const { today, loans, pendingPayments } = input;
  const settings = input.settings ?? defaultNotificationSettings;
  const out: Candidate[] = [];
  const dueUntil = addDays(today, settings.dueDaysAhead);
  const maturityUntil = addDays(today, settings.maturityDaysAhead);

  for (const loan of loans) {
    const who = `${loan.customerName} (${loan.customerCode})`;
    const base = { customerId: loan.customerId, loanId: loan.id, paymentId: null, userId: null };

    if (settings.dueEnabled) {
      for (const line of loan.instalments) {
        const balance = balanceOf(line);
        if (balance === 0 || line.dueDate < today || line.dueDate > dueUntil) continue;
        out.push({
          ...base,
          type: "PAYMENT_DUE",
          key: `DUE:${loan.id}:${line.number}`,
          title: line.dueDate === today ? "Payment due today" : "Payment due soon",
          body: `${who}: ${formatPaise(balance)} on ${loan.code}, instalment ${line.number}, ${
            line.dueDate === today ? "due today" : `due ${formatDate(line.dueDate)}`
          }.`,
          relatedDate: line.dueDate,
        });
      }
    }

    const summary = summarise(loan.instalments, today);
    if (settings.overdueEnabled && summary.overdueCount > 0) {
      const oldest = loan.instalments
        .filter((line) => line.dueDate < today && balanceOf(line) > 0)
        .map((line) => line.dueDate)
        .sort()[0];
      out.push({
        ...base,
        type: "PAYMENT_OVERDUE",
        key: `OVERDUE:${loan.id}`,
        title: "Payment overdue",
        body: `${who}: ${plural(summary.overdueCount, "instalment")} overdue on ${loan.code}, ${formatPaise(
          summary.overduePaise,
        )} unpaid, oldest ${plural(summary.daysOverdue, "day")} late.`,
        relatedDate: oldest ?? null,
      });
    }
    if (settings.missedEnabled && summary.overdueCount >= settings.missedThreshold) {
      out.push({
        ...base,
        type: "MULTIPLE_MISSED",
        key: `MISSED:${loan.id}`,
        title: "Multiple missed instalments",
        body: `${who} has missed ${summary.overdueCount} instalments on ${loan.code}.`,
        relatedDate: null,
      });
    }

    const lastDue = loan.instalments.map((line) => line.dueDate).sort()[
      loan.instalments.length - 1
    ];
    if (
      settings.maturityEnabled &&
      lastDue &&
      lastDue >= today &&
      lastDue <= maturityUntil &&
      summary.outstandingPaise > 0
    ) {
      out.push({
        ...base,
        type: "LOAN_MATURITY",
        key: `MATURITY:${loan.id}`,
        title: "Loan maturing soon",
        body: `${loan.code} (${who}): the last instalment is due ${formatDate(lastDue)} and ${formatPaise(
          summary.outstandingPaise,
        )} is still owed.`,
        relatedDate: lastDue,
      });
    }
  }

  if (settings.pendingEnabled) {
    for (const payment of pendingPayments) {
      out.push({
        type: "PENDING_APPROVAL",
        key: `PENDING:${payment.id}`,
        title: "Payment awaiting confirmation",
        body: `${payment.receiptNumber}: ${formatPaise(payment.amountPaise)} by ${
          methodLabels[payment.method]
        } from ${payment.customerName} (${payment.loanCode})${
          payment.reference ? `, ref ${payment.reference}` : ""
        }, entered by ${payment.enteredByName}.`,
        customerId: payment.customerId,
        loanId: null,
        paymentId: payment.id,
        userId: null,
        relatedDate: null,
      });
    }
  }

  if (settings.followUpEnabled) {
    for (const followUp of input.followUps ?? []) {
      if (followUp.dueDate > today) continue;
      out.push({
        type: "FOLLOW_UP",
        key: `FOLLOWUP:${followUp.id}`,
        title: followUp.dueDate === today ? "Follow-up due today" : "Follow-up overdue",
        body: `Follow up with ${followUp.customerName} (${followUp.customerCode}), ${
          followUp.dueDate === today ? "due today" : `was due ${formatDate(followUp.dueDate)}`
        }: ${followUp.note} (for ${followUp.assignedToName}).`,
        customerId: followUp.customerId,
        loanId: null,
        paymentId: null,
        userId: followUp.assignedToId,
        relatedDate: followUp.dueDate,
      });
    }
  }

  if (settings.decisionEnabled) {
    for (const payment of input.decidedPayments ?? []) {
      out.push({
        type: payment.confirmed ? "PAYMENT_CONFIRMED" : "PAYMENT_REJECTED",
        key: `DECIDED:${payment.id}`,
        title: payment.confirmed ? "Payment confirmed" : "Payment rejected",
        body: payment.confirmed
          ? `${payment.receiptNumber}: ${formatPaise(payment.amountPaise)} from ${payment.customerName} (${payment.loanCode}) was confirmed by ${payment.decidedByName}.`
          : `${payment.receiptNumber}: ${formatPaise(payment.amountPaise)} from ${payment.customerName} (${payment.loanCode}) was rejected by ${payment.decidedByName}${payment.note ? `: ${payment.note}` : ""}.`,
        customerId: payment.customerId,
        loanId: null,
        paymentId: payment.id,
        userId: payment.enteredById,
        relatedDate: null,
      });
    }
  }
  return out;
}
