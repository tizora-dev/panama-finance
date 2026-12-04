"use client";

import Link from "next/link";
import { DashboardMessages } from "@/components/dashboard-messages";
import type { SavedMessage } from "@/components/message-card";
import { useState, type ReactNode } from "react";
import type { Permissions } from "@/lib/permissions";
import { formatPaise } from "@/lib/money";

export type RecentPayment = {
  id: string;
  receiptNumber: string;
  customerName: string;
  amountPaise: number;
  methodLabel: string;
  whenText: string;
  /** "pending": entered but not yet confirmed by the Owner. */
  state: "received" | "pending" | "reversed";
};

export type AttentionRow = {
  customerId: string;
  customerName: string;
  loanCode: string;
  overduePaise: number;
  daysOverdue: number;
};

export type DayRow = {
  customerId: string;
  customerName: string;
  loanCode: string;
  /** 0 = Sunday ... 6 = Saturday: the weekday the instalment falls due on. */
  weekday: number;
  /** Unpaid on instalments already past their date. */
  pastPaise: number;
  /** The next instalment still to come. */
  futurePaise: number;
  /** How this customer last paid. */
  method: "CASH" | "BANK" | "ONLINE";
};

export type DailyTotal = { date: string; paise: number };

export type CompanyStats = {
  /** Saved messages (Owner only), shown at the bottom of the Dashboard. */
  messages: SavedMessage[];
  greeting: string;
  dateText: string;
  customers: { total: number; newThisMonth: number };
  /** Money received on each of the last 30 days, oldest first. */
  daily: DailyTotal[];
  /** Loan figures for the customers this user may see (all of them for an Owner). */
  loans: {
    /** Owner: everything received today. Agent: the payments they entered today. */
    collectedTodayPaise: number;
    collectedTodayCount: number;
    expectedTodayPaise: number;
    /** Today's weekday in the company's time zone (0 = Sunday). */
    todayWeekday: number;
    /** One row per loan and weekday, for the "Collection by day" section. */
    byDay: DayRow[];
    /** Open cash loans. */
    activeLoans: number;
    /** Open appliance financing accounts. */
    activeAppliance: number;
    outstandingPaise: number;
    overduePaise: number;
    overdueCustomers: number;
    overdueAccounts: number;
    /** Accounts that are overdue or due today. */
    needsCollection: number;
    /** What is still owed on open accounts, split into principal, interest and penalty. */
    principalPaise: number;
    interestPaise: number;
    penaltyPaise: number;
    /** Accounts 30 days or more overdue, and the overdue money on them. */
    longOverdueAccounts: number;
    longOverduePaise: number;
    /** Payments waiting for the Owner to confirm (an Owner only). */
    pendingActions: number;
    /** The most overdue loans, worst first. */
    attention: AttentionRow[];
  };
  recentPayments: RecentPayment[];
};

function Icon({ children, className = "h-5 w-5" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** "1 payment", "2 payments". */
function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

const arrow = <path d="M5 12h14M13 6l6 6-6 6" />;

const cardBase =
  "min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";

/** One of the three top cards: icon, title, big number, a small chip and a link along the bottom. */
function SummaryCard({
  title,
  subtitle,
  value,
  chip,
  chipTone = "neutral",
  linkLabel,
  href,
  icon,
  featured = false,
}: {
  title: string;
  subtitle: string;
  value: string;
  chip: string;
  chipTone?: "neutral" | "good" | "bad";
  linkLabel: string;
  /** Left out when the person may not open that page. */
  href?: string;
  icon: ReactNode;
  featured?: boolean;
}) {
  const chipClass = featured
    ? "bg-white/20 text-white"
    : chipTone === "bad"
      ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
      : chipTone === "good"
        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";

  return (
    <section
      aria-label={title}
      className={`flex flex-col overflow-hidden rounded-2xl shadow-sm ${
        featured
          ? "max-lg:col-span-2 bg-gradient-to-br from-blue-600 via-blue-700 to-blue-900 text-white"
          : "border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      }`}
    >
      <div className="flex-1 p-4 sm:p-5">
        <div className="flex items-center gap-3 max-sm:flex-row-reverse max-sm:items-start max-sm:justify-between">
          <span
            className={`flex h-11 w-11 items-center justify-center rounded-xl max-sm:h-9 max-sm:w-9 max-sm:shrink-0 ${
              featured
                ? "bg-white text-blue-700"
                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            }`}
          >
            {icon}
          </span>
          <div className="min-w-0 leading-tight">
            <h2 className="font-semibold max-sm:text-sm">{title}</h2>
            <p
              className={`text-xs ${featured ? "text-blue-100" : "max-sm:hidden text-slate-500 dark:text-slate-400"}`}
            >
              {subtitle}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mt-5">
          <p
            className={`break-all font-semibold tracking-tight sm:text-3xl ${featured ? "text-3xl" : "text-xl"}`}
          >
            {value}
          </p>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${chipClass}`}>
            {chip}
          </span>
        </div>
      </div>
      {href && (
        <Link
          href={href}
          className={`flex items-center justify-between border-t px-4 py-3 text-sm font-medium transition-colors max-sm:text-xs sm:px-5 ${
            featured
              ? "border-white/15 bg-black/10 hover:bg-black/20"
              : "border-slate-100 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800"
          }`}
        >
          {linkLabel}
          <Icon className="h-4 w-4">{arrow}</Icon>
        </Link>
      )}
    </section>
  );
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type When = "all" | "past" | "future";
type Mode = "all" | DayRow["method"];

/** A row of small toggle buttons (one is always selected). */
function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; text: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap rounded-full border border-slate-200 p-0.5 text-sm dark:border-slate-700"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-full px-3 py-1 font-medium transition-colors ${
            value === option.value
              ? "bg-blue-700 text-white"
              : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          }`}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

/**
 * "Collection by day": the fixed weekdays, Sunday to Saturday. Pick a day to see which customers
 * pay on that day (name, loan and amount), and narrow it by past/future and by how they pay.
 */
function CollectionByDay({
  rows,
  todayWeekday,
  canOpen,
}: {
  rows: DayRow[];
  todayWeekday: number;
  /** Whether the person may open the Collections page. */
  canOpen: boolean;
}) {
  const [day, setDay] = useState(todayWeekday);
  const [when, setWhen] = useState<When>("all");
  const [mode, setMode] = useState<Mode>("all");

  const shown = rows
    .filter((row) => mode === "all" || row.method === mode)
    .map((row) => ({
      ...row,
      paise:
        when === "past"
          ? row.pastPaise
          : when === "future"
            ? row.futurePaise
            : row.pastPaise + row.futurePaise,
    }))
    .filter((row) => row.paise > 0);
  const totalOf = (weekday: number) =>
    shown.filter((row) => row.weekday === weekday).reduce((sum, row) => sum + row.paise, 0);
  const list = shown.filter((row) => row.weekday === day).sort((a, b) => b.paise - a.paise);

  return (
    <section aria-label="Collection by day" className={`${cardBase} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Collection by day</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pick a day to see the customers who pay on that day
          </p>
        </div>
        {canOpen && (
          <Link
            href="/collections"
            className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
          >
            Open collections
          </Link>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Chips<When>
          label="Past or future"
          value={when}
          onChange={setWhen}
          options={[
            { value: "all", text: "All" },
            { value: "past", text: "Past (overdue)" },
            { value: "future", text: "Future" },
          ]}
        />
        <Chips<Mode>
          label="How they pay"
          value={mode}
          onChange={setMode}
          options={[
            { value: "all", text: "All" },
            { value: "CASH", text: "Cash" },
            { value: "BANK", text: "Bank" },
            { value: "ONLINE", text: "Online" },
          ]}
        />
      </div>

      <ul className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-7">
        {WEEKDAYS.map((name, weekday) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={day === weekday}
              onClick={() => setDay(weekday)}
              className={`w-full rounded-2xl p-2.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/40 sm:p-3 ${
                day === weekday
                  ? "bg-blue-50 ring-2 ring-blue-600 dark:bg-blue-950/40"
                  : "bg-slate-50 ring-1 ring-slate-100 hover:bg-slate-100 dark:bg-slate-800/50 dark:ring-slate-800 dark:hover:bg-slate-800"
              }`}
            >
              <p className="text-xs font-semibold">
                <span className="sm:hidden">{name.slice(0, 3)}</span>
                <span className="max-sm:hidden">{name}</span>
              </p>
              <p className="mt-1 break-all text-sm font-semibold tracking-tight">
                {formatPaise(totalOf(weekday))}
              </p>
              {weekday === todayWeekday && (
                <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">Today</p>
              )}
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {WEEKDAYS[day]} · {plural(list.length, "customer")}
        </h3>
        <p className="text-sm font-semibold">{formatPaise(totalOf(day))}</p>
      </div>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          No customers to collect from on {WEEKDAYS[day]}.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {list.map((row) => (
            <li key={`${row.customerId}-${row.loanCode}`}>
              <Link
                href={`/customers/${row.customerId}`}
                className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{row.customerName}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono">{row.loanCode}</span>
                    {when === "all" && row.pastPaise > 0 && (
                      <span className="text-red-600 dark:text-red-400"> · overdue</span>
                    )}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-semibold">{formatPaise(row.paise)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Dashboard. Shows only figures that come from the database. */
export function DashboardView({
  companyName,
  stats,
  role,
  username,
  displayName,
  permissions,
}: {
  companyName: string;
  stats: CompanyStats;
  role: "OWNER" | "AGENT";
  username: string;
  displayName: string;
  permissions: Permissions;
}) {
  const { loans, messages } = stats;
  const isOwner = role === "OWNER";

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Overview</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {stats.greeting}, {displayName}. Here is the summary of {companyName} · {stats.dateText}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Signed in as <strong>{username}</strong> ({isOwner ? "Owner login" : "Agent login"}).{" "}
            {isOwner
              ? "You can see everything in this company."
              : "You can see your assigned customers, payments and balances, not loan terms."}
          </p>
        </div>
        <div className="hidden gap-2 lg:flex lg:flex-wrap">
          {permissions.enterPayments && (
            <Link
              href="/payments/new"
              className="flex-1 rounded-xl bg-blue-700 px-3 py-3 text-center text-sm font-medium text-white shadow-sm hover:bg-blue-800 sm:flex-none sm:px-4 sm:py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            >
              Record payment
            </Link>
          )}
          {permissions.useCollections && (
            <Link
              href="/collections"
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-3 text-center text-sm font-medium hover:bg-slate-50 sm:flex-none sm:px-4 sm:py-2.5 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              Collections
            </Link>
          )}
          {isOwner && (
            <Link
              href="/cash-loans/new"
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-3 text-center text-sm font-medium hover:bg-slate-50 sm:flex-none sm:px-4 sm:py-2.5 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              New loan
            </Link>
          )}
        </div>
      </div>

      {/* Top cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
        {isOwner ? (
          <>
            <SummaryCard
              featured
              title="Outstanding Receivable"
              subtitle="Still to collect on loans and appliance accounts"
              value={formatPaise(loans.outstandingPaise)}
              chip={`${plural(loans.activeLoans, "active loan")}, ${plural(loans.activeAppliance, "appliance account")}`}
              linkLabel="See loans"
              href="/cash-loans"
              icon={
                <Icon>
                  <rect x="2.5" y="6" width="19" height="12" rx="2" />
                  <circle cx="12" cy="12" r="2.8" />
                  <path d="M6 9.5v.01M18 14.5v.01" />
                </Icon>
              }
            />
            <SummaryCard
              title="Collected Today"
              subtitle="Money received today"
              value={formatPaise(loans.collectedTodayPaise)}
              chip={plural(loans.collectedTodayCount, "payment")}
              chipTone="good"
              linkLabel="View payments"
              href={permissions.viewPayments ? "/payments" : undefined}
              icon={
                <Icon>
                  <rect x="2.5" y="5" width="19" height="14" rx="2" />
                  <path d="M2.5 10h19M6 15h4" />
                </Icon>
              }
            />
            <SummaryCard
              title="Overdue Amount"
              subtitle="Past the due date"
              value={formatPaise(loans.overduePaise)}
              chip={plural(loans.overdueCustomers, "customer")}
              chipTone={loans.overduePaise > 0 ? "bad" : "good"}
              linkLabel="Open collections"
              href={permissions.useCollections ? "/collections" : undefined}
              icon={
                <Icon>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </Icon>
              }
            />
          </>
        ) : (
          <>
            <SummaryCard
              featured
              title="Entered by you today"
              subtitle="Payments you recorded today"
              value={formatPaise(loans.collectedTodayPaise)}
              chip={plural(loans.collectedTodayCount, "payment")}
              linkLabel="View payments"
              href={permissions.viewPayments ? "/payments" : undefined}
              icon={
                <Icon>
                  <rect x="2.5" y="5" width="19" height="14" rx="2" />
                  <path d="M2.5 10h19M6 15h4" />
                </Icon>
              }
            />
            <SummaryCard
              title="Expected Today"
              subtitle="Instalments falling due today"
              value={formatPaise(loans.expectedTodayPaise)}
              chip={`${loans.needsCollection} to collect`}
              linkLabel="Open collections"
              href={permissions.useCollections ? "/collections" : undefined}
              icon={
                <Icon>
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <path d="M3 10h18M8 3v4M16 3v4" />
                </Icon>
              }
            />
            <SummaryCard
              title="Overdue Accounts"
              subtitle="Past the due date"
              value={loans.overdueAccounts.toLocaleString("en-US")}
              chip={formatPaise(loans.overduePaise)}
              chipTone={loans.overdueAccounts > 0 ? "bad" : "good"}
              linkLabel="Open collections"
              href={permissions.useCollections ? "/collections" : undefined}
              icon={
                <Icon>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </Icon>
              }
            />
          </>
        )}
      </div>

      {/* What to collect today */}
      <CollectionByDay
        rows={loans.byDay}
        todayWeekday={loans.todayWeekday}
        canOpen={permissions.useCollections}
      />

      {/* Phones and tablets: the three quick actions as large touch buttons. */}
      <section aria-label="Quick actions" className={`${cardBase} p-4 sm:p-5 lg:hidden`}>
        <h2 className="font-semibold">Quick Actions</h2>
        <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2.5">
          {permissions.enterPayments && (
            <Link
              href="/payments/new"
              className="flex flex-col items-center gap-2 rounded-2xl bg-blue-50 px-2 py-4 text-center text-xs font-medium text-blue-900 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:bg-blue-950/40 dark:text-blue-100 dark:hover:bg-blue-950"
            >
              <Icon>
                <rect x="2.5" y="5" width="19" height="14" rx="2" />
                <path d="M2.5 10h19M6 15h4" />
              </Icon>
              Record payment
            </Link>
          )}
          {isOwner && (
            <Link
              href="/cash-loans/new"
              className="flex flex-col items-center gap-2 rounded-2xl bg-blue-50 px-2 py-4 text-center text-xs font-medium text-blue-900 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:bg-blue-950/40 dark:text-blue-100 dark:hover:bg-blue-950"
            >
              <Icon>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v8M8 12h8" />
              </Icon>
              New loan
            </Link>
          )}
          {permissions.useCollections && (
            <Link
              href="/collections"
              className="flex flex-col items-center gap-2 rounded-2xl bg-blue-50 px-2 py-4 text-center text-xs font-medium text-blue-900 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:bg-blue-950/40 dark:text-blue-100 dark:hover:bg-blue-950"
            >
              <Icon>
                <circle cx="12" cy="8" r="3.5" />
                <path d="M5 20a7 7 0 0 1 14 0" />
              </Icon>
              Collections
            </Link>
          )}
        </div>
      </section>

      {isOwner && <DashboardMessages messages={messages} />}
    </div>
  );
}
