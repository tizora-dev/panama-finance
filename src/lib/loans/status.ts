import type { LoanSummary } from "@/lib/loans/summary";

export type LoanStatus =
  "ACTIVE" | "COMPLETED" | "OVERDUE" | "RESTRUCTURED" | "CLOSED" | "WRITTEN_OFF" | "SETTLED";

export const loanStatusLabels: Record<LoanStatus, string> = {
  ACTIVE: "Active",
  COMPLETED: "Completed",
  OVERDUE: "Overdue",
  RESTRUCTURED: "Restructured",
  CLOSED: "Closed",
  WRITTEN_OFF: "Written off",
  SETTLED: "Settled",
};

export const loanStatusStyles: Record<LoanStatus, string> = {
  ACTIVE: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  COMPLETED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  OVERDUE: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  RESTRUCTURED: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  CLOSED: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  WRITTEN_OFF: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  SETTLED: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
};

/**
 * The status to show. Stored statuses are kept as they are, except that an active loan is shown as
 * Overdue while an instalment is overdue, and as Completed once nothing is left to pay. A restructured
 * loan shows as Restructured while it is on time.
 */
export function displayStatus(
  stored: LoanStatus,
  summary: LoanSummary,
  restructured = false,
): LoanStatus {
  if (stored !== "ACTIVE") return stored;
  if (summary.totalCount > 0 && summary.outstandingPaise === 0) return "COMPLETED";
  if (summary.overdueCount > 0) return "OVERDUE";
  // A loan whose schedule was replaced keeps showing that, until it is late or finished.
  if (restructured) return "RESTRUCTURED";
  return "ACTIVE";
}
