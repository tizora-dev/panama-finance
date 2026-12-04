"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCompany } from "@/components/company-context";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { auditGroupLabels, type AuditGroup } from "@/lib/audit/describe";
import type { AuditPage, AuditParams, AuditRow } from "@/lib/audit/load";

const inputClass =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

const groupStyles: Record<AuditGroup, string> = {
  signin: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  customers: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  loans: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  payments: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  penalties: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  followups: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
  agents: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300",
  settings: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
};

function queryOf(params: Omit<AuditParams, "page"> & { page?: number }): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || (key === "page" && value === 1)) continue;
    query.set(key, String(value));
  }
  return query.toString();
}

function Row({ row }: { row: AuditRow }) {
  const bad = row.outcome !== "SUCCESS";
  return (
    <tr className={bad ? "bg-red-50/50 dark:bg-red-950/10" : ""}>
      <td className="whitespace-nowrap px-4 py-3 align-top text-slate-600 dark:text-slate-300">
        {row.whenText}
      </td>
      <td className="px-4 py-3 align-top font-medium">{row.actor}</td>
      <td className="px-4 py-3 align-top">
        <div className="flex flex-wrap items-center gap-2">
          {row.group && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${groupStyles[row.group]}`}
            >
              {auditGroupLabels[row.group].split(" ")[0]}
            </span>
          )}
          <span className={bad ? "font-medium text-red-700 dark:text-red-300" : "font-medium"}>
            {row.title}
          </span>
        </div>
      </td>
      <td className="px-4 py-3 align-top text-slate-700 dark:text-slate-200">
        {row.summary || "-"}
        {row.ip && (
          <span className="mt-0.5 block text-xs text-slate-400 dark:text-slate-500">
            from {row.ip}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-right align-top">
        {row.href && (
          <Link
            href={row.href}
            className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Open
          </Link>
        )}
      </td>
    </tr>
  );
}

/** Who did what and when, for the selected company (Owner only). Filters are in the address. */
export function AuditView({
  params,
  data,
  error,
}: {
  params: AuditParams | null;
  data: AuditPage | null;
  error: string | null;
}) {
  const { company } = useCompany();
  const router = useRouter();
  const [draft, setDraft] = useState<Omit<AuditParams, "page" | "company">>({
    group: params?.group,
    userId: params?.userId,
    from: params?.from,
    to: params?.to,
    q: params?.q,
  });

  // The page opens for the company chosen at the top; load it when nothing is chosen yet or it changed.
  const wanted = company.slug;
  useEffect(() => {
    if (company.role === "OWNER" && params?.company !== wanted) {
      router.replace(`/audit?${queryOf({ ...draft, company: wanted, page: 1 })}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the company or the address changes
  }, [wanted, params?.company]);

  if (company.role !== "OWNER") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        The audit log is available to the Owner of {company.name} only.
      </div>
    );
  }

  const go = (patch: Partial<AuditParams>) =>
    router.push(`/audit?${queryOf({ ...draft, company: wanted, page: 1, ...patch })}`);
  const filtersQuery = (page: number) =>
    queryOf({ ...(params ?? { company: wanted }), company: wanted, page } as AuditParams);

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div>
        <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
          {company.name} audit log
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Who did what and when: sign-ins, customers, loans, payments, penalties, agents and
          settings. Entries are never edited or deleted.
        </p>
      </div>

      <section
        aria-label="Audit filters"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <form
          className="grid grid-cols-2 items-end gap-3 sm:gap-4 lg:flex lg:flex-wrap"
          onSubmit={(event) => {
            event.preventDefault();
            go({});
          }}
        >
          <label className="col-span-2 text-xs text-slate-500 sm:col-span-1 dark:text-slate-400">
            What
            <select
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
              value={draft.group ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, group: (event.target.value || undefined) as AuditGroup })
              }
            >
              <option value="">Everything</option>
              {(Object.keys(auditGroupLabels) as AuditGroup[]).map((key) => (
                <option key={key} value={key}>
                  {auditGroupLabels[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 text-xs text-slate-500 sm:col-span-1 dark:text-slate-400">
            Who
            <select
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
              value={draft.userId ?? ""}
              onChange={(event) => setDraft({ ...draft, userId: event.target.value || undefined })}
            >
              <option value="">Everyone</option>
              {(data?.people ?? []).map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            From
            <input
              type="date"
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
              value={draft.from ?? ""}
              onChange={(event) => setDraft({ ...draft, from: event.target.value || undefined })}
            />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            To
            <input
              type="date"
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
              value={draft.to ?? ""}
              onChange={(event) => setDraft({ ...draft, to: event.target.value || undefined })}
            />
          </label>
          <label className="col-span-2 min-w-[12rem] flex-1 text-xs text-slate-500 dark:text-slate-400">
            Search
            <input
              type="search"
              placeholder="Receipt, loan, customer, reason..."
              className={`${inputClass} mt-1 block w-full`}
              value={draft.q ?? ""}
              onChange={(event) => setDraft({ ...draft, q: event.target.value || undefined })}
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 lg:py-2.5"
          >
            Show
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft({});
              router.push(`/audit?${queryOf({ company: wanted })}`);
            }}
            className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-medium hover:bg-slate-100 lg:py-2.5 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Clear
          </button>
        </form>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </p>
      )}

      {data && (
        <section
          aria-label="Audit entries"
          className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Phones and tablets: one row per entry, tap to open every detail. */}
          {data.rows.length === 0 ? (
            <MobileEmpty>Nothing matches these filters.</MobileEmpty>
          ) : (
            <MobileRecordList>
              {data.rows.map((row) => (
                <MobileRecord
                  key={row.id}
                  title={row.title}
                  subtitle={`${row.whenText} · ${row.actor}`}
                  status={
                    row.group ? (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${groupStyles[row.group]}`}
                      >
                        {auditGroupLabels[row.group].split(" ")[0]}
                      </span>
                    ) : undefined
                  }
                  href={row.href ?? undefined}
                  hrefLabel="Open"
                  details={[
                    { label: "When", value: row.whenText },
                    { label: "Who", value: row.actor },
                    {
                      label: "What happened",
                      value: (
                        <span
                          className={
                            row.outcome !== "SUCCESS"
                              ? "font-medium text-red-700 dark:text-red-300"
                              : ""
                          }
                        >
                          {row.title}
                        </span>
                      ),
                      wide: true,
                    },
                    { label: "Details", value: row.summary || "-", wide: true },
                    ...(row.ip ? [{ label: "From", value: row.ip }] : []),
                  ]}
                />
              ))}
            </MobileRecordList>
          )}

          <div className="relative hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Who</th>
                  <th className="px-4 py-3 font-medium">What happened</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      Nothing matches these filters.
                    </td>
                  </tr>
                ) : (
                  data.rows.map((row) => <Row key={row.id} row={row} />)
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm dark:border-slate-800">
            <p className="text-slate-500 dark:text-slate-400">
              {data.total === 0
                ? "No entries"
                : `Showing ${(data.page - 1) * 10 + 1}-${Math.min(data.total, data.page * 10)} of ${data.total}`}
            </p>
            <div className="flex items-center gap-2">
              {data.page > 1 ? (
                <Link
                  href={`/audit?${filtersQuery(data.page - 1)}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Previous
                </Link>
              ) : (
                <span className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium opacity-40 dark:border-slate-800">
                  Previous
                </span>
              )}
              <span className="px-1 text-slate-600 dark:text-slate-300">
                Page {data.page} of {data.pages}
              </span>
              {data.page < data.pages ? (
                <Link
                  href={`/audit?${filtersQuery(data.page + 1)}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Next
                </Link>
              ) : (
                <span className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium opacity-40 dark:border-slate-800">
                  Next
                </span>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
