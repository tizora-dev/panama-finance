// Figures worked out from a loan's schedule: what is outstanding, what is overdue, what is next.
// "Overdue" is not stored; it is derived here from the due dates, the amounts and today's date.

export type InstalmentLine = {
  number: number;
  dueDate: string; // YYYY-MM-DD
  expectedPaise: number;
  receivedPaise: number;
  penaltyPaise: number;
  /** A reducing-balance instalment that closed with only part of its money; the rest moved on. */
  short?: boolean;
};

export type InstalmentState =
  "PAID" | "NOT_PAID" | "PARTLY_PAID" | "OVERDUE" | "DUE_TODAY" | "UPCOMING";

/** Nothing asked and nothing received: what was due on it moved to a later instalment. */
export function movedOn(line: InstalmentLine): boolean {
  return line.expectedPaise + line.penaltyPaise === 0 && line.receivedPaise === 0;
}

/** Marks the instalments (by number) that closed with only part of their money. */
export function markShort(lines: InstalmentLine[], numbers?: Set<number>): InstalmentLine[] {
  if (!numbers) return lines;
  return lines.map((line) => (numbers.has(line.number) ? { ...line, short: true } : line));
}

/** What is still owed on one instalment (expected amount plus penalty, less what was received). */
export function balanceOf(line: InstalmentLine): number {
  return Math.max(0, line.expectedPaise + line.penaltyPaise - line.receivedPaise);
}

export function stateOf(line: InstalmentLine, today: string): InstalmentState {
  if (movedOn(line)) return "NOT_PAID";
  if (balanceOf(line) === 0) return "PAID";
  if (line.dueDate < today) return "OVERDUE";
  if (line.dueDate === today) return "DUE_TODAY";
  return line.receivedPaise > 0 ? "PARTLY_PAID" : "UPCOMING";
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const toUtc = (text: string) => {
    const [y, m, d] = text.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export type LoanSummary = {
  totalExpectedPaise: number;
  totalReceivedPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  overdueCount: number;
  /** Days since the oldest unpaid overdue instalment fell due (0 when nothing is overdue). */
  daysOverdue: number;
  nextDueDate: string | null;
  nextDuePaise: number;
  paidCount: number;
  totalCount: number;
};

export function summarise(lines: InstalmentLine[], today: string): LoanSummary {
  let overduePaise = 0;
  let overdueCount = 0;
  let oldestOverdue: string | null = null;
  let outstandingPaise = 0;
  let paidCount = 0;
  let nextDueDate: string | null = null;
  let nextDuePaise = 0;

  for (const line of [...lines].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
    const balance = balanceOf(line);
    outstandingPaise += balance;
    const state = stateOf(line, today);
    if (state === "PAID" && !line.short) paidCount++;
    if (state === "OVERDUE") {
      overduePaise += balance;
      overdueCount++;
      oldestOverdue ??= line.dueDate;
    }
    if (nextDueDate === null && balance > 0 && line.dueDate >= today) {
      nextDueDate = line.dueDate;
      nextDuePaise = balance;
    }
  }

  return {
    totalExpectedPaise: lines.reduce((sum, line) => sum + line.expectedPaise, 0),
    totalReceivedPaise: lines.reduce((sum, line) => sum + line.receivedPaise, 0),
    outstandingPaise,
    overduePaise,
    overdueCount,
    daysOverdue: oldestOverdue ? daysBetween(oldestOverdue, today) : 0,
    nextDueDate,
    nextDuePaise,
    paidCount,
    totalCount: lines.filter((line) => !movedOn(line)).length,
  };
}

/** A settled loan asks for nothing more: its schedule is history, so nothing is due or overdue. */
export function withoutDues(summary: LoanSummary): LoanSummary {
  return {
    ...summary,
    outstandingPaise: 0,
    overduePaise: 0,
    overdueCount: 0,
    daysOverdue: 0,
    nextDueDate: null,
    nextDuePaise: 0,
  };
}

/** Today's calendar date (YYYY-MM-DD) in a time zone such as "Asia/Kolkata". */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** "2026-03-05" -> "05 Mar 2026". */
export function formatDate(text: string): string {
  const [y, m, d] = text.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export type InstalmentProgress = {
  /** Instalments that are fully paid. */
  paid: number;
  /** Instalments in the current schedule (instalments replaced by a restructure are not counted). */
  total: number;
  /** Instalments still to pay (this includes part-paid ones). */
  left: number;
  /** Money received on instalments that are not fully paid yet (an advance or a part-payment). */
  partPaidPaise: number;
  /** All money received on the loan so far. */
  receivedPaise: number;
  /** All money the loan's schedule asks for (the total payable, with penalty). */
  expectedPaise: number;
};

/**
 * How many instalments are paid and how many are left, and how much money has come in so far.
 * `replaced[i]` marks an instalment a restructure replaced.
 */
export function instalmentProgress(
  lines: InstalmentLine[],
  replaced: boolean[],
): InstalmentProgress {
  let paid = 0;
  let total = 0;
  let partPaidPaise = 0;
  let movedShort = 0;
  let receivedPaise = 0;
  let expectedPaise = 0;
  lines.forEach((line, index) => {
    receivedPaise += line.receivedPaise;
    expectedPaise += line.expectedPaise + line.penaltyPaise;
    // An instalment whose amount moved on is neither paid nor still to pay.
    if (replaced[index] || movedOn(line)) return;
    total++;
    // Part paid and closed: not paid, and nothing more is asked on it.
    if (line.short) {
      movedShort++;
      partPaidPaise += line.receivedPaise;
    } else if (balanceOf(line) === 0) paid++;
    else partPaidPaise += Math.min(line.receivedPaise, line.expectedPaise + line.penaltyPaise);
  });
  const left = total - paid - movedShort;
  return { paid, total, left, partPaidPaise, receivedPaise, expectedPaise };
}
