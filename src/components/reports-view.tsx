"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCompany } from "@/components/company-context";
import { MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { Pagination, pageOf } from "@/components/pagination";
import { loanStatusLabels } from "@/lib/loans/status";
import { methodLabels } from "@/lib/payments/methods";
import { cellText } from "@/lib/reports/format";
import type { ReportOptions } from "@/lib/reports/load";
import { reportQuery } from "@/lib/reports/params";
import {
  collectionGroupLabels,
  reportDefinitions,
  type CollectionGroup,
  type ReportDefinition,
  type ReportDoc,
  type ReportParams,
  type ReportTable,
} from "@/lib/reports/types";

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

const groups = ["Financial", "Collection", "Loan", "Appliance", "Customer"] as const;

/** A table of a report on screen, 10 rows to a page. */
function TableCard({ table }: { table: ReportTable }) {
  const [page, setPage] = useState(1);
  const shown = pageOf(table.rows, page);
  const right = (kind: string) => (kind === "money" || kind === "int" ? "text-right" : "");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {table.title && (
        <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <h3 className="font-semibold">{table.title}</h3>
        </div>
      )}
      {/* Phones and tablets: one row per line of the report; the first column is the heading, the first
          money column the figure at the right, and everything else opens with a tap. */}
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500 lg:hidden dark:text-slate-400">
          Nothing to show.
        </p>
      ) : (
        <MobileRecordList>
          {shown.map((row, index) => {
            const [first, ...others] = table.columns;
            const figure = others.find((column) => column.kind === "money");
            return (
              <MobileRecord
                key={index}
                title={
                  <span className="whitespace-pre-line">{cellText(first, row[first.key])}</span>
                }
                amount={figure ? cellText(figure, row[figure.key]) : undefined}
                amountCaption={figure?.label}
                details={table.columns.map((column) => ({
                  label: column.label,
                  value: (
                    <span className="whitespace-pre-line">{cellText(column, row[column.key])}</span>
                  ),
                }))}
              />
            );
          })}
        </MobileRecordList>
      )}
      {table.totals && (
        <dl className="border-t border-slate-300 bg-slate-50 px-4 py-3 text-sm lg:hidden dark:border-slate-700 dark:bg-slate-800/50">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Totals
          </dt>
          {table.columns.map((column) => (
            <div key={column.key} className="flex justify-between gap-3 py-0.5">
              <dt className="text-slate-500 dark:text-slate-400">{column.label}</dt>
              <dd className="font-semibold">{cellText(column, table.totals?.[column.key])}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="relative hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <tr>
              {table.columns.map((column) => (
                <th key={column.key} className={`px-4 py-3 font-medium ${right(column.kind)}`}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.length === 0 ? (
              <tr>
                <td
                  colSpan={table.columns.length}
                  className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                >
                  Nothing to show.
                </td>
              </tr>
            ) : (
              shown.map((row, index) => (
                <tr key={index}>
                  {table.columns.map((column) => (
                    <td
                      key={column.key}
                      className={`px-4 py-2.5 whitespace-pre-line ${right(column.kind)}`}
                    >
                      {cellText(column, row[column.key])}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {table.totals && (
            <tfoot className="border-t border-slate-300 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-800/50">
              <tr>
                {table.columns.map((column) => (
                  <td key={column.key} className={`px-4 py-2.5 ${right(column.kind)}`}>
                    {cellText(column, table.totals?.[column.key])}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Pagination page={page} total={table.rows.length} onPage={setPage} />
    </section>
  );
}

/** Reports of the selected company: pick one, set the filters, see it, download Excel or PDF. */
export function ReportsView({
  params,
  doc,
  error,
  options,
}: {
  params: ReportParams | null;
  doc: ReportDoc | null;
  error: string | null;
  options: Record<string, ReportOptions>;
}) {
  const { company } = useCompany();
  const router = useRouter();
  const choices = options[company.slug] ?? { agents: [], areas: [], customers: [] };
  const definition: ReportDefinition | null = params
    ? (reportDefinitions.find((item) => item.id === params.report) ?? null)
    : null;
  // The report on screen belongs to the company chosen when it was run.
  const stale = Boolean(params && params.report !== "statement" && params.company !== company.slug);

  const [draft, setDraft] = useState<ReportParams | null>(params);
  const [seen, setSeen] = useState(params);
  if (params !== seen) {
    setSeen(params);
    setDraft(params);
  }
  const set = (patch: Partial<ReportParams>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  if (company.role !== "OWNER") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        Reports are available to the Owner of {company.name} only.
      </div>
    );
  }

  const run = (next: ReportParams) => router.push(`/reports?${reportQuery(next)}`);
  const downloadBase = params ? reportQuery({ ...params, company: company.slug }) : "";
  const has = (filter: ReportDefinition["filters"][number]) =>
    definition?.filters.includes(filter) ?? false;

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div>
        <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
          {company.name} reports
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Choose a report, set the filters, then see it here or download it as Excel or PDF.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => (
          <section
            key={group}
            aria-label={`${group} reports`}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {group} reports
            </h3>
            <ul className="mt-2 space-y-1.5">
              {reportDefinitions
                .filter((item) => item.group === group)
                .map((item) => {
                  const active = params?.report === item.id;
                  return (
                    <li key={item.id}>
                      <Link
                        href={`/reports?${reportQuery({ report: item.id, company: company.slug })}`}
                        aria-current={active ? "page" : undefined}
                        className={`block rounded-xl border px-3 py-2 text-sm transition ${
                          active
                            ? "border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
                            : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                        }`}
                      >
                        <span className="font-medium">{item.label}</span>
                        <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                          {item.description}
                        </span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </div>

      {definition && draft && (
        <section
          aria-label="Report filters"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="font-semibold">{definition.label}</h3>
          <form
            className="mt-4 grid grid-cols-1 items-end gap-3 min-[480px]:grid-cols-2 sm:gap-4 lg:flex lg:flex-wrap"
            onSubmit={(event) => {
              event.preventDefault();
              run({ ...draft, company: company.slug });
            }}
          >
            {has("dates") && (
              <>
                <label className="text-xs text-slate-500 dark:text-slate-400">
                  From
                  <input
                    type="date"
                    className={`${inputClass} block`}
                    value={draft.from ?? ""}
                    onChange={(event) => set({ from: event.target.value || undefined })}
                  />
                </label>
                <label className="text-xs text-slate-500 dark:text-slate-400">
                  To
                  <input
                    type="date"
                    className={`${inputClass} block`}
                    value={draft.to ?? ""}
                    onChange={(event) => set({ to: event.target.value || undefined })}
                  />
                </label>
              </>
            )}
            {has("groupBy") && (
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Group by
                <select
                  className={`${inputClass} block`}
                  value={draft.groupBy ?? "day"}
                  onChange={(event) => set({ groupBy: event.target.value as CollectionGroup })}
                >
                  {(Object.keys(collectionGroupLabels) as CollectionGroup[]).map((key) => (
                    <option key={key} value={key}>
                      {collectionGroupLabels[key]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {has("kind") && (
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Loan type
                <select
                  className={`${inputClass} block`}
                  value={draft.kind ?? ""}
                  onChange={(event) =>
                    set({ kind: (event.target.value || undefined) as ReportParams["kind"] })
                  }
                >
                  <option value="">Cash loans and appliance</option>
                  <option value="CASH">Cash loans</option>
                  <option value="APPLIANCE">Appliance financing</option>
                </select>
              </label>
            )}
            {has("status") && (
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Status
                <select
                  className={`${inputClass} block`}
                  value={draft.status ?? ""}
                  onChange={(event) => set({ status: event.target.value || undefined })}
                >
                  <option value="">All</option>
                  {definition.id === "payments"
                    ? [
                        ["CONFIRMED", "Received"],
                        ["PENDING", "Awaiting confirmation"],
                        ["BOUNCED", "Rejected"],
                        ["REVERSED", "Reversed"],
                      ].map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))
                    : Object.entries(loanStatusLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                </select>
              </label>
            )}
            {has("method") && (
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Payment method
                <select
                  className={`${inputClass} block`}
                  value={draft.method ?? ""}
                  onChange={(event) =>
                    set({ method: (event.target.value || undefined) as ReportParams["method"] })
                  }
                >
                  <option value="">All methods</option>
                  {Object.entries(methodLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {has("agent") && (
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Collection agent
                <select
                  className={`${inputClass} block`}
                  value={draft.agentId ?? ""}
                  onChange={(event) => set({ agentId: event.target.value || undefined })}
                >
                  <option value="">All</option>
                  {choices.agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {has("area") && (
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Town / area
                <select
                  className={`${inputClass} block`}
                  value={draft.area ?? ""}
                  onChange={(event) => set({ area: event.target.value || undefined })}
                >
                  <option value="">All areas</option>
                  {choices.areas.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {has("customer") && (
              <label className="min-w-[14rem] text-xs text-slate-500 dark:text-slate-400">
                Customer {definition.id === "statement" ? "*" : ""}
                <select
                  className={`${inputClass} block`}
                  value={draft.customerId ?? ""}
                  onChange={(event) => set({ customerId: event.target.value || undefined })}
                >
                  <option value="">
                    {definition.id === "statement" ? "Choose a customer" : "All customers"}
                  </option>
                  {choices.customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {has("overdueOnly") && (
              <label className="flex items-center gap-2 pb-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(draft.overdueOnly)}
                  onChange={(event) => set({ overdueOnly: event.target.checked })}
                />
                Overdue customers only
              </label>
            )}
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 min-[480px]:col-span-2 lg:py-2.5"
            >
              Run report
            </button>
          </form>
        </section>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </p>
      )}

      {stale && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          You changed the company at the top. Press <strong>Run report</strong> to see this report
          for {company.name}.
        </p>
      )}

      {doc && !stale && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
            <div>
              <h3 className="text-xl font-semibold tracking-tight">{doc.title}</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {doc.companyName} · generated on {doc.generatedOn}
              </p>
              {doc.filters.length > 0 && (
                <ul className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {doc.filters.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <a
                href={`/reports/export?${downloadBase}&format=xlsx`}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              >
                Download Excel
              </a>
              <a
                href={`/reports/export?${downloadBase}&format=pdf`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Download PDF
              </a>
            </div>
          </div>

          {doc.party && (
            <div className="rounded-2xl border border-emerald-200 border-l-4 border-l-blue-600 bg-blue-50 px-5 py-4 dark:border-emerald-900 dark:bg-blue-950/30">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                {doc.party.heading}
              </p>
              <p className="text-lg font-semibold">{doc.party.name}</p>
              {doc.party.lines.map((line) => (
                <p key={line} className="text-sm text-slate-600 dark:text-slate-300">
                  {line}
                </p>
              ))}
            </div>
          )}

          {doc.summary.length > 0 && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {doc.summary.map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
                  <p className="mt-1 text-lg font-semibold">{item.value}</p>
                </div>
              ))}
            </div>
          )}

          {doc.truncated && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Only the first rows are shown. Narrow the filters to see everything.
            </p>
          )}

          {doc.tables.map((table, index) => (
            <TableCard key={`${table.title ?? "table"}-${index}`} table={table} />
          ))}
        </div>
      )}
    </div>
  );
}
