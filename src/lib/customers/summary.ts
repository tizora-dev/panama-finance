// A customer's combined position across all their financing accounts (cash loans now, appliance
// accounts later). Pure maths on top of the per-loan summary.

import type { LoanStatus } from "@/lib/loans/status";
import { summarise, type InstalmentLine } from "@/lib/loans/summary";

export type AccountInput = { status: LoanStatus; lines: InstalmentLine[] };

export type CustomerSummary = {
  outstandingPaise: number;
  overduePaise: number;
  /** The longest overdue across the accounts (days since the oldest unpaid overdue instalment). */
  daysOverdue: number;
  nextDueDate: string | null;
  nextDuePaise: number;
  /** Accounts that are still being collected and have an amount left. */
  activeAccounts: number;
};

/** Accounts that are still being collected. Completed, closed and written-off accounts are not. */
export function isOpenStatus(status: LoanStatus): boolean {
  return status === "ACTIVE" || status === "OVERDUE" || status === "RESTRUCTURED";
}

export function summariseCustomer(accounts: AccountInput[], today: string): CustomerSummary {
  let outstandingPaise = 0;
  let overduePaise = 0;
  let daysOverdue = 0;
  let activeAccounts = 0;
  let nextDueDate: string | null = null;
  let nextDuePaise = 0;

  for (const account of accounts) {
    if (!isOpenStatus(account.status)) continue;
    const summary = summarise(account.lines, today);
    outstandingPaise += summary.outstandingPaise;
    overduePaise += summary.overduePaise;
    daysOverdue = Math.max(daysOverdue, summary.daysOverdue);
    if (summary.outstandingPaise > 0) activeAccounts++;
    if (summary.nextDueDate) {
      if (nextDueDate === null || summary.nextDueDate < nextDueDate) {
        nextDueDate = summary.nextDueDate;
        nextDuePaise = summary.nextDuePaise;
      } else if (summary.nextDueDate === nextDueDate) {
        nextDuePaise += summary.nextDuePaise;
      }
    }
  }

  return { outstandingPaise, overduePaise, daysOverdue, nextDueDate, nextDuePaise, activeAccounts };
}
