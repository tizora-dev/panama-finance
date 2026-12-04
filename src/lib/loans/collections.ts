// What a collector should chase for one loan right now. Pure maths on the instalment lines.

import { balanceOf, daysBetween, type InstalmentLine } from "@/lib/loans/summary";

export type CollectionBucket = "OVERDUE" | "DUE_TODAY" | "UPCOMING";

export type CollectionItem = {
  bucket: CollectionBucket;
  /** Unpaid amount on instalments whose due date has passed. */
  overduePaise: number;
  /** Unpaid amount on instalments due today. */
  dueTodayPaise: number;
  /** What to ask for now: overdue plus due today. */
  collectNowPaise: number;
  /** Days since the oldest unpaid overdue instalment fell due (0 when nothing is overdue). */
  daysOverdue: number;
  /** The next instalment that is not yet due (null if none). */
  nextDueDate: string | null;
  nextDuePaise: number;
};

export const UPCOMING_DAYS = 7;

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The collection picture for one loan, or null when there is nothing to chase: nothing overdue,
 * nothing due today and nothing falling due in the next few days.
 */
export function collectionItem(
  lines: InstalmentLine[],
  today: string,
  upcomingDays: number = UPCOMING_DAYS,
): CollectionItem | null {
  let overduePaise = 0;
  let dueTodayPaise = 0;
  let oldestOverdue: string | null = null;
  let nextDueDate: string | null = null;
  let nextDuePaise = 0;

  for (const line of [...lines].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
    const balance = balanceOf(line);
    if (balance === 0) continue;
    if (line.dueDate < today) {
      overduePaise += balance;
      oldestOverdue ??= line.dueDate;
    } else if (line.dueDate === today) {
      dueTodayPaise += balance;
    } else if (nextDueDate === null) {
      nextDueDate = line.dueDate;
      nextDuePaise = balance;
    }
  }

  const upcoming = nextDueDate !== null && nextDueDate <= addDays(today, upcomingDays);
  const bucket: CollectionBucket | null =
    overduePaise > 0 ? "OVERDUE" : dueTodayPaise > 0 ? "DUE_TODAY" : upcoming ? "UPCOMING" : null;
  if (!bucket) return null;

  return {
    bucket,
    overduePaise,
    dueTodayPaise,
    collectNowPaise: overduePaise + dueTodayPaise,
    daysOverdue: oldestOverdue ? daysBetween(oldestOverdue, today) : 0,
    nextDueDate,
    nextDuePaise,
  };
}

/** How many days ahead the "by date" schedule looks. */
export const SCHEDULE_DAYS = 30;

export type DueEntry = {
  dueDate: string; // YYYY-MM-DD
  amountPaise: number;
};

export type DueDay<T extends DueEntry> = {
  date: string;
  count: number;
  totalPaise: number;
  entries: T[];
};

/** Groups unpaid instalments by their due date: how many to collect on each day, and how much. */
export function groupByDueDate<T extends DueEntry>(entries: T[]): DueDay<T>[] {
  const days = new Map<string, DueDay<T>>();
  for (const entry of entries) {
    const day = days.get(entry.dueDate) ?? {
      date: entry.dueDate,
      count: 0,
      totalPaise: 0,
      entries: [],
    };
    day.count++;
    day.totalPaise += entry.amountPaise;
    day.entries.push(entry);
    days.set(entry.dueDate, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** An account this many days overdue or more counts as "long overdue" on the dashboard. */
export const LONG_OVERDUE_DAYS = 30;
