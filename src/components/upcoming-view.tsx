"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useCompany } from "@/components/company-context";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { Pagination, pageOf } from "@/components/pagination";
import { addDays, groupByDueDate } from "@/lib/loans/collections";
import { formatDate } from "@/lib/loans/summary";
import type { ScheduleRow } from "@/lib/loans/upcoming";
import { formatPaise } from "@/lib/money";

const inputClass =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** "2026-10-15" -> "Thu". */
export function weekday(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

const RANGES = [7, 15, 30, 60];

/** Which days have collections coming up, how many and how much. One row per day. */
export function UpcomingView({
  rows: allRows,
  todays,
}: {
  rows: ScheduleRow[];
  /** Today's date in each company's time zone, by company slug. */
  todays: Record<string, string>;
}) {
  const { company } = useCompany();
  const [query, setQuery] = useState("");
  const [range, setRange] = useState(30);
  const [area, setArea] = useState("");
  const [newestFirst, setNewestFirst] = useState(false);
  const [page, setPage] = useState(1);

  const companyRows = useMemo(
    () => allRows.filter((row) => row.companySlug === company.slug),
    [allRows, company.slug],
  );
  const areas = useMemo(
    () => [...new Set(companyRows.map((row) => row.area))].sort((a, b) => a.localeCompare(b)),
    [companyRows],
  );

  const filtered = useMemo(() => {
    const today = todays[company.slug] ?? "";
    const last = today ? addDays(today, range) : "9999-12-31";
    const needle = query.trim().toLowerCase();
    return companyRows.filter((row) => {
      if (row.dueDate > last) return false;
      if (area && row.area !== area) return false;
      if (!needle) return true;
      return [row.customerName, row.customerCode, row.mobile, row.loanCode, row.area]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [companyRows, todays, company.slug, range, area, query]);

  const days = useMemo(() => {
    const grouped = groupByDueDate(filtered);
    return newestFirst ? grouped.reverse() : grouped;
  }, [filtered, newestFirst]);

  const totalPaise = filtered.reduce((sum, row) => sum + row.amountPaise, 0);
  const busiest = days.reduce<(typeof days)[number] | null>(
    (best, day) => (best === null || day.count > best.count ? day : best),
    null,
  );
  const shown = pageOf(days, page);

  // Any change to a filter starts again from the first page.
  const change =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
            {company.name} upcoming collections
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            How many instalments fall due on each day, and how much money that is. Open a day to see
            who to collect from.
          </p>
        </div>
        <Link
          href="/collections"
          className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium hover:bg-slate-100 sm:rounded-lg sm:py-2 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          Back to collections
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Collections coming up</p>
          <p className="mt-1 text-2xl font-semibold">{filtered.length}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">In the next {range} days</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Money to collect</p>
          <p className="mt-1 text-2xl font-semibold">{formatPaise(totalPaise)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">On these dates</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Busiest day</p>
          <p className="mt-1 text-2xl font-semibold">{busiest ? formatDate(busiest.date) : "-"}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {busiest ? `${busiest.count} collections` : "Nothing coming up"}
          </p>
        </div>
      </div>

      <section
        aria-label="Upcoming collections by date"
        className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 p-3 sm:p-4 lg:flex lg:flex-wrap lg:items-end lg:px-5 dark:border-slate-800">
          <label className="col-span-2 min-w-[12rem] flex-1">
            <span className="sr-only">Search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => change(setQuery)(event.target.value)}
              placeholder="Search customer, mobile, loan or area"
              className={`${inputClass} w-full placeholder:text-slate-400`}
            />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Show
            <select
              value={range}
              onChange={(event) => change(setRange)(Number(event.target.value))}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            >
              {RANGES.map((value) => (
                <option key={value} value={value}>
                  Next {value} days
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Area
            <select
              value={area}
              onChange={(event) => change(setArea)(event.target.value)}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            >
              <option value="">All areas</option>
              {areas.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Order
            <select
              value={newestFirst ? "late" : "soon"}
              onChange={(event) => change(setNewestFirst)(event.target.value === "late")}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            >
              <option value="soon">Soonest first</option>
              <option value="late">Latest first</option>
            </select>
          </label>
        </div>

        {/* Phones and tablets: one row per day. */}
        {shown.length === 0 ? (
          <MobileEmpty>
            {companyRows.length === 0
              ? "Nothing falls due in the coming days."
              : "Nothing matches the filters."}
          </MobileEmpty>
        ) : (
          <MobileRecordList>
            {shown.map((day) => (
              <MobileRecord
                key={day.date}
                title={formatDate(day.date)}
                subtitle={weekday(day.date)}
                amount={formatPaise(day.totalPaise)}
                amountCaption={`${day.count} ${day.count === 1 ? "collection" : "collections"}`}
                href={`/collections/upcoming/${day.date}`}
                hrefLabel="View customers"
                details={[
                  { label: "Date", value: formatDate(day.date) },
                  { label: "Day", value: weekday(day.date) },
                  { label: "Collections", value: day.count },
                  { label: "Amount", value: formatPaise(day.totalPaise) },
                ]}
              />
            ))}
          </MobileRecordList>
        )}

        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 font-medium">Day</th>
                <th className="px-5 py-3 text-right font-medium">Collections</th>
                <th className="px-5 py-3 text-right font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shown.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    {companyRows.length === 0
                      ? "Nothing falls due in the coming days."
                      : "Nothing matches the filters."}
                  </td>
                </tr>
              ) : (
                shown.map((day) => (
                  <tr key={day.date}>
                    <td className="px-5 py-3 font-medium">{formatDate(day.date)}</td>
                    <td className="px-5 py-3 text-slate-500 dark:text-slate-400">
                      {weekday(day.date)}
                    </td>
                    <td className="px-5 py-3 text-right">{day.count}</td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {formatPaise(day.totalPaise)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/collections/upcoming/${day.date}`}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        View customers
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={days.length} onPage={setPage} />
      </section>
    </div>
  );
}
