"use client";

import Link from "next/link";
import { useCompany } from "@/components/company-context";
import { InstalmentProgressCell } from "@/components/instalment-progress";
import { Pagination } from "@/components/pagination";
import { useListUrl } from "@/components/use-list-url";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import type { CollectionBucket, CollectionItem } from "@/lib/loans/collections";
import { formatDate, type InstalmentProgress } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

export type CollectionRow = CollectionItem & {
  loanId: string;
  loanCode: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  mobile: string;
  area: string;
  landmark: string | null;
  progress: InstalmentProgress;
};

type Filter = "" | CollectionBucket;

const bucketLabels: Record<CollectionBucket, string> = {
  OVERDUE: "Overdue",
  DUE_TODAY: "Due today",
  UPCOMING: "Next 7 days",
};

const bucketStyles: Record<CollectionBucket, string> = {
  OVERDUE: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  DUE_TODAY: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  UPCOMING: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

const inputClass =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** The work-list: who to collect from today, worst first, one page at a time. */
export function CollectionsView({
  rows: visible,
  total,
  all,
  counts,
  collectNowPaise,
  areas,
  params,
}: {
  /** The accounts on this page. */
  rows: CollectionRow[];
  /** How many match the filters, and how many there are at all. */
  total: number;
  all: number;
  /** Figures over the whole list, not only this page. */
  counts: Record<CollectionBucket, number>;
  collectNowPaise: number;
  areas: string[];
  params: { company: string; q: string; show: string; area: string; page: string };
}) {
  const { company } = useCompany();
  const { query, setQuery, go, loading } = useListUrl(
    "/collections",
    params,
    company.permissions.useCollections,
  );

  if (!company.permissions.useCollections) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        You do not have permission to use collections for {company.name}.
      </div>
    );
  }

  const tabs: { key: Filter; label: string; count: number }[] = [
    { key: "", label: "All", count: all },
    { key: "OVERDUE", label: "Overdue", count: counts.OVERDUE },
    { key: "DUE_TODAY", label: "Due today", count: counts.DUE_TODAY },
    { key: "UPCOMING", label: "Next 7 days", count: counts.UPCOMING },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div>
          <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
            {company.name} collections
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {company.role === "OWNER"
              ? "Everyone who owes money now or soon, worst first."
              : "Your assigned customers who owe money now or soon, worst first."}
          </p>
        </div>
        <Link
          href="/collections/upcoming"
          className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium hover:bg-slate-100 sm:rounded-lg sm:py-2 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          Upcoming by date
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">To collect now</p>
          <p className="mt-1 text-2xl font-semibold">{formatPaise(collectNowPaise)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Overdue plus due today</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Overdue accounts</p>
          <p className="mt-1 text-2xl font-semibold text-red-700 dark:text-red-300">
            {counts.OVERDUE}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Due today</p>
          <p className="mt-1 text-2xl font-semibold text-blue-700 dark:text-blue-300">
            {counts.DUE_TODAY}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Falling due in 7 days</p>
          <p className="mt-1 text-2xl font-semibold">{counts.UPCOMING}</p>
        </div>
      </div>

      <section
        aria-label="Collection list"
        aria-busy={loading}
        className={`${loading ? "opacity-60 transition-opacity " : ""}rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="space-y-3 border-b border-slate-200 p-3 sm:p-4 lg:px-5 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Show"
            className="flex gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0"
          >
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={params.show === tab.key}
                onClick={() => go({ show: tab.key })}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  params.show === tab.key
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {tab.label} <span className="opacity-75">({tab.count})</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <label className="min-w-[12rem] flex-1">
              <span className="sr-only">Search the list</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search customer, mobile, loan or area"
                className={`${inputClass} w-full placeholder:text-slate-400`}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-slate-500 dark:text-slate-400">Area</span>
              <select
                value={params.area}
                onChange={(event) => go({ area: event.target.value })}
                className={`${inputClass} min-w-0 flex-1`}
              >
                <option value="">All areas</option>
                {areas.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Phones and tablets: one row per account, tap to open the details and the Record payment button. */}
        {visible.length === 0 ? (
          <MobileEmpty>
            {all === 0 ? "Nothing to collect right now." : "No accounts match the filters."}
          </MobileEmpty>
        ) : (
          <MobileRecordList>
            {visible.map((row) => (
              <MobileRecord
                key={row.loanId}
                title={row.customerName}
                subtitle={
                  <>
                    <span className="font-mono">{row.loanCode}</span> · {row.area}
                  </>
                }
                status={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${bucketStyles[row.bucket]}`}
                  >
                    {bucketLabels[row.bucket]}
                    {row.bucket === "OVERDUE" ? ` · ${row.daysOverdue}d` : ""}
                  </span>
                }
                amount={row.collectNowPaise > 0 ? formatPaise(row.collectNowPaise) : "-"}
                amountCaption="Collect now"
                href={`/payments/new?loanId=${row.loanId}`}
                hrefLabel="Record payment"
                extra={
                  <Link
                    href={`/customers/${row.customerId}`}
                    className="mt-4 block rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                  >
                    View customer
                  </Link>
                }
                details={[
                  { label: "Customer", value: `${row.customerName} (${row.customerCode})` },
                  {
                    label: "Contact",
                    value: (
                      <a
                        href={`tel:${row.mobile.replace(/[^+\d]/g, "")}`}
                        className="text-blue-700 underline dark:text-blue-300"
                        aria-label={`Call ${row.customerName}`}
                      >
                        {row.mobile}
                      </a>
                    ),
                  },
                  { label: "Area", value: row.area },
                  ...(row.landmark ? [{ label: "Landmark", value: row.landmark }] : []),
                  { label: "Loan", value: <span className="font-mono">{row.loanCode}</span> },
                  {
                    label: "Instalments",
                    value: <InstalmentProgressCell progress={row.progress} />,
                  },
                  {
                    label: "Collect now",
                    value: row.collectNowPaise > 0 ? formatPaise(row.collectNowPaise) : "-",
                  },
                  {
                    label: "Status",
                    value: `${bucketLabels[row.bucket]}${row.bucket === "OVERDUE" ? ` · ${row.daysOverdue}d` : ""}`,
                  },
                  {
                    label: "Next due",
                    value: row.nextDueDate
                      ? `${formatDate(row.nextDueDate)} · ${formatPaise(row.nextDuePaise)}`
                      : "-",
                  },
                ]}
              />
            ))}
          </MobileRecordList>
        )}

        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[64rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Contact</th>
                <th className="px-5 py-3 font-medium">Area</th>
                <th className="px-5 py-3 font-medium">Loan</th>
                <th className="px-5 py-3 font-medium">Instalments</th>
                <th className="px-5 py-3 text-right font-medium">Collect now</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Next due</th>
                <th className="px-5 py-3 font-medium">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-5 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    {all === 0 ? "Nothing to collect right now." : "No accounts match the filters."}
                  </td>
                </tr>
              ) : (
                visible.map((row) => (
                  <tr key={row.loanId}>
                    <td className="whitespace-nowrap px-5 py-3">
                      <Link
                        href={`/customers/${row.customerId}`}
                        className="font-medium text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {row.customerName}
                      </Link>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {row.customerCode}
                      </p>
                    </td>
                    <td className="px-5 py-3">
                      <a
                        href={`tel:${row.mobile.replace(/[^+\d]/g, "")}`}
                        className="whitespace-nowrap hover:underline"
                        aria-label={`Call ${row.customerName}`}
                      >
                        {row.mobile}
                      </a>
                    </td>
                    <td className="px-5 py-3">
                      {row.area}
                      {row.landmark && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{row.landmark}</p>
                      )}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                      {row.loanCode}
                    </td>
                    <td className="px-5 py-3">
                      <InstalmentProgressCell progress={row.progress} />
                    </td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {row.collectNowPaise > 0 ? formatPaise(row.collectNowPaise) : "-"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${bucketStyles[row.bucket]}`}
                      >
                        {bucketLabels[row.bucket]}
                        {row.bucket === "OVERDUE" ? ` · ${row.daysOverdue}d` : ""}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {row.nextDueDate
                        ? `${formatDate(row.nextDueDate)} · ${formatPaise(row.nextDuePaise)}`
                        : "-"}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/payments/new?loanId=${row.loanId}`}
                        className="inline-block whitespace-nowrap rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        Record payment
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={Number(params.page)}
          total={total}
          onPage={(page) => go({ page: String(page) })}
        />
      </section>
    </div>
  );
}
