"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useCompany } from "@/components/company-context";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { Pagination, pageOf } from "@/components/pagination";
import { weekday } from "@/components/upcoming-view";
import { formatDate } from "@/lib/loans/summary";
import type { ScheduleRow } from "@/lib/loans/upcoming";
import { formatPaise } from "@/lib/money";

const inputClass =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** Who falls due on one day: the sub page of the upcoming-collections table. */
export function UpcomingDayView({ date, rows: allRows }: { date: string; rows: ScheduleRow[] }) {
  const { company } = useCompany();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const rows = useMemo(
    () => allRows.filter((row) => row.companySlug === company.slug),
    [allRows, company.slug],
  );
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows
      .filter((row) =>
        !needle
          ? true
          : [row.customerName, row.customerCode, row.mobile, row.loanCode, row.area]
              .join(" ")
              .toLowerCase()
              .includes(needle),
      )
      .sort((a, b) => a.customerName.localeCompare(b.customerName));
  }, [rows, query]);
  const totalPaise = visible.reduce((sum, row) => sum + row.amountPaise, 0);
  const shown = pageOf(visible, page);

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
            Collections on {formatDate(date)}{" "}
            <span className="text-base font-normal text-slate-500 dark:text-slate-400">
              {weekday(date)}
            </span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {company.name}: <strong>{visible.length}</strong>{" "}
            {visible.length === 1 ? "collection" : "collections"},{" "}
            <strong>{formatPaise(totalPaise)}</strong> in all.
          </p>
        </div>
        <Link
          href="/collections/upcoming"
          className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium hover:bg-slate-100 sm:rounded-lg sm:py-2 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          Back to upcoming
        </Link>
      </div>

      <section
        aria-label="Customers due on this day"
        className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 p-3 sm:p-4 lg:px-5 dark:border-slate-800">
          <label>
            <span className="sr-only">Search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search customer, mobile, loan or area"
              className={`${inputClass} w-full max-w-md placeholder:text-slate-400`}
            />
          </label>
        </div>

        {/* Phones and tablets: one row per customer. */}
        {shown.length === 0 ? (
          <MobileEmpty>
            {rows.length === 0
              ? "Nothing falls due on this day."
              : "No customers match your search."}
          </MobileEmpty>
        ) : (
          <MobileRecordList>
            {shown.map((row) => (
              <MobileRecord
                key={`${row.loanId}-${row.instalmentNumber}`}
                title={row.customerName}
                subtitle={
                  <>
                    <span className="font-mono">{row.loanCode}</span> · {row.area}
                  </>
                }
                amount={formatPaise(row.amountPaise)}
                amountCaption={`Instalment #${row.instalmentNumber}`}
                href={
                  company.permissions.enterPayments
                    ? `/payments/new?loanId=${row.loanId}`
                    : `/customers/${row.customerId}`
                }
                hrefLabel={company.permissions.enterPayments ? "Record payment" : "View customer"}
                extra={
                  company.permissions.enterPayments ? (
                    <Link
                      href={`/customers/${row.customerId}`}
                      className="mt-4 block rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                    >
                      View customer
                    </Link>
                  ) : undefined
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
                  { label: "Loan", value: <span className="font-mono">{row.loanCode}</span> },
                  { label: "Instalment", value: `#${row.instalmentNumber}` },
                  { label: "Amount", value: formatPaise(row.amountPaise) },
                ]}
              />
            ))}
          </MobileRecordList>
        )}

        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Contact</th>
                <th className="px-5 py-3 font-medium">Area</th>
                <th className="px-5 py-3 font-medium">Loan</th>
                <th className="px-5 py-3 text-right font-medium">Instalment</th>
                <th className="px-5 py-3 text-right font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shown.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    {rows.length === 0
                      ? "Nothing falls due on this day."
                      : "No customers match your search."}
                  </td>
                </tr>
              ) : (
                shown.map((row) => (
                  <tr key={`${row.loanId}-${row.instalmentNumber}`}>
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
                        className="hover:underline"
                        aria-label={`Call ${row.customerName}`}
                      >
                        {row.mobile}
                      </a>
                    </td>
                    <td className="px-5 py-3">{row.area}</td>
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                      {row.loanCode}
                    </td>
                    <td className="px-5 py-3 text-right">#{row.instalmentNumber}</td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {formatPaise(row.amountPaise)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {company.permissions.enterPayments && (
                        <Link
                          href={`/payments/new?loanId=${row.loanId}`}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                        >
                          Record payment
                        </Link>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={visible.length} onPage={setPage} />
      </section>
    </div>
  );
}
