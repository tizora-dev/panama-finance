"use client";

import Link from "next/link";
import { useCompany } from "@/components/company-context";
import { InstalmentProgressCell } from "@/components/instalment-progress";
import { Pagination } from "@/components/pagination";
import { useListUrl } from "@/components/use-list-url";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { loanStatusLabels, loanStatusStyles, type LoanStatus } from "@/lib/loans/status";
import type { LoanListPage } from "@/lib/loans/list";
import { formatDate, type InstalmentProgress } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

export type LoanRow = {
  id: string;
  companySlug: string;
  code: string;
  customerName: string;
  customerCode: string;
  /** Appliance financing only: what was sold. */
  applianceName: string | null;
  disbursementDate: string;
  principalPaise: number;
  totalPayablePaise: number;
  outstandingPaise: number;
  overduePaise: number;
  daysOverdue: number;
  progress: InstalmentProgress;
  nextDueDate: string | null;
  status: LoanStatus;
};

/** Cash loans (or appliance financing) of the selected company, one page at a time. */
export function LoansView({
  list,
  params,
  kind = "CASH",
}: {
  list: LoanListPage;
  /** What the server used for these rows. */
  params: { company: string; q: string; status: string; page: string };
  kind?: "CASH" | "APPLIANCE";
}) {
  const { company } = useCompany();
  const isAppliance = kind === "APPLIANCE";
  const base = isAppliance ? "/appliance-finance" : "/cash-loans";
  const { query, setQuery, go, loading } = useListUrl(base, params, company.role === "OWNER");
  const visible = list.rows;

  if (company.role !== "OWNER") {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {isAppliance ? "Appliance financing is" : "Cash loans are"} available to the Owner of{" "}
        {company.name} only.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
            {company.name} {isAppliance ? "appliance financing" : "cash loans"}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isAppliance
              ? "Appliances sold on instalments, and each repayment schedule."
              : "Create loans and see each repayment schedule."}
          </p>
        </div>
        <Link
          href={`${base}/new`}
          className="rounded-xl bg-blue-600 px-4 py-3 text-center text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 sm:rounded-lg sm:py-2"
        >
          {isAppliance ? "New appliance financing" : "New loan"}
        </Link>
      </div>

      <section
        aria-label={isAppliance ? "Appliance financing list" : "Cash loan list"}
        aria-busy={loading}
        className={`${loading ? "opacity-60 transition-opacity " : ""}rounded-2xl border border-slate-200 bg-white shadow-sm lg:rounded-xl dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:p-4 lg:px-5 dark:border-slate-800">
          <label className="min-w-[12rem] flex-1">
            <span className="sr-only">Search loans</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                isAppliance
                  ? "Search by number, customer or appliance"
                  : "Search by loan number, customer name or code"
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500 dark:text-slate-400">Status</span>
            <select
              value={params.status}
              onChange={(event) => go({ status: event.target.value })}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All</option>
              {(Object.keys(loanStatusLabels) as LoanStatus[]).map((key) => (
                <option key={key} value={key}>
                  {loanStatusLabels[key]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Phones and tablets: one row per loan, tap to open every detail. */}
        {visible.length === 0 ? (
          <MobileEmpty>
            {list.all === 0
              ? isAppliance
                ? "No appliance financing yet. Use New appliance financing to create the first one."
                : "No cash loans yet. Use New loan to create the first one."
              : "No loans match your search."}
          </MobileEmpty>
        ) : (
          <MobileRecordList>
            {visible.map((loan) => (
              <MobileRecord
                key={loan.id}
                title={loan.customerName}
                subtitle={
                  <>
                    <span className="font-mono">{loan.code}</span> · {loan.customerCode}
                    {isAppliance && loan.applianceName ? ` · ${loan.applianceName}` : ""}
                  </>
                }
                status={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${loanStatusStyles[loan.status]}`}
                  >
                    {loanStatusLabels[loan.status]}
                  </span>
                }
                amount={formatPaise(loan.outstandingPaise)}
                amountCaption="Outstanding"
                href={`${base}/${loan.id}`}
                hrefLabel={isAppliance ? "Open account" : "Open loan"}
                details={[
                  {
                    label: isAppliance ? "Account" : "Loan",
                    value: <span className="font-mono">{loan.code}</span>,
                  },
                  { label: "Customer", value: `${loan.customerName} (${loan.customerCode})` },
                  ...(isAppliance
                    ? [{ label: "Appliance", value: loan.applianceName ?? "-" }]
                    : []),
                  {
                    label: isAppliance ? "Sold" : "Disbursed",
                    value: formatDate(loan.disbursementDate),
                  },
                  {
                    label: isAppliance ? "Amount financed" : "Loan amount",
                    value: formatPaise(loan.principalPaise),
                  },
                  { label: "Total payable", value: formatPaise(loan.totalPayablePaise) },
                  { label: "Outstanding", value: formatPaise(loan.outstandingPaise) },
                  {
                    label: "Overdue",
                    value:
                      loan.overduePaise > 0 ? (
                        <span className="font-medium text-red-700 dark:text-red-300">
                          {formatPaise(loan.overduePaise)} ({loan.daysOverdue}d)
                        </span>
                      ) : (
                        "-"
                      ),
                  },
                  {
                    label: "Next due",
                    value: loan.nextDueDate ? formatDate(loan.nextDueDate) : "-",
                  },
                  {
                    label: "Instalments",
                    value: <InstalmentProgressCell progress={loan.progress} />,
                  },
                  { label: "Status", value: loanStatusLabels[loan.status] },
                ]}
              />
            ))}
          </MobileRecordList>
        )}

        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 font-medium">{isAppliance ? "Account" : "Loan"}</th>
                <th className="px-3 py-3 font-medium">Customer</th>
                {isAppliance && <th className="px-3 py-3 font-medium">Appliance</th>}
                <th className="px-3 py-3 font-medium">{isAppliance ? "Sold" : "Disbursed"}</th>
                <th className="px-3 py-3 text-right font-medium">
                  {isAppliance ? "Amount financed" : "Loan amount"}
                </th>
                <th className="px-3 py-3 text-right font-medium">Total payable</th>
                <th className="px-3 py-3 font-medium">Instalments</th>
                <th className="px-3 py-3 text-right font-medium">Outstanding</th>
                <th className="px-3 py-3 text-right font-medium">Overdue</th>
                <th className="px-3 py-3 font-medium">Next due</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAppliance ? 12 : 11}
                    className="px-5 py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    {list.all === 0
                      ? isAppliance
                        ? "No appliance financing yet. Use New appliance financing to create the first one."
                        : "No cash loans yet. Use New loan to create the first one."
                      : "No loans match your search."}
                  </td>
                </tr>
              ) : (
                visible.map((loan) => (
                  <tr key={loan.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-xs">
                      <Link
                        href={`${base}/${loan.id}`}
                        className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {loan.code}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <p className="font-medium">{loan.customerName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {loan.customerCode}
                      </p>
                    </td>
                    {isAppliance && <td className="px-3 py-3">{loan.applianceName ?? "-"}</td>}
                    <td className="px-3 py-3">{formatDate(loan.disbursementDate)}</td>
                    <td className="px-3 py-3 text-right">{formatPaise(loan.principalPaise)}</td>
                    <td className="px-3 py-3 text-right">{formatPaise(loan.totalPayablePaise)}</td>
                    <td className="px-3 py-3">
                      <InstalmentProgressCell progress={loan.progress} />
                    </td>
                    <td className="px-3 py-3 text-right">{formatPaise(loan.outstandingPaise)}</td>
                    <td
                      className={`px-3 py-3 text-right ${
                        loan.overduePaise > 0 ? "font-medium text-red-700 dark:text-red-300" : ""
                      }`}
                    >
                      {loan.overduePaise > 0
                        ? `${formatPaise(loan.overduePaise)} (${loan.daysOverdue}d)`
                        : "-"}
                    </td>
                    <td className="px-3 py-3">
                      {loan.nextDueDate ? formatDate(loan.nextDueDate) : "-"}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${loanStatusStyles[loan.status]}`}
                      >
                        {loanStatusLabels[loan.status]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Link
                        href={`${base}/${loan.id}`}
                        aria-label={`View ${loan.code}`}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        View <span aria-hidden="true">&rarr;</span>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={list.page}
          total={list.total}
          onPage={(page) => go({ page: String(page) })}
        />
      </section>
    </div>
  );
}
