"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createCompany, updateCompany } from "@/app/(app)/companies/actions";

export type CompanyRow = {
  id: string;
  name: string;
  legalName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  timezone: string;
  customers: number;
  loans: number;
  createdOn: string;
};

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** The Owner's companies, and a form to add another one. */
export function CompaniesView({
  rows,
  timezones,
  defaultTimezone,
}: {
  rows: CompanyRow[];
  timezones: string[];
  defaultTimezone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const empty = {
    name: "",
    legalName: "",
    phone: "",
    email: "",
    address: "",
    timezone: defaultTimezone,
  };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState({ name: "", legalName: "", phone: "", email: "", address: "" });
  const setE = (patch: Partial<typeof edit>) => setEdit((prev) => ({ ...prev, ...patch }));
  const set = (patch: Partial<typeof empty>) => setForm((prev) => ({ ...prev, ...patch }));

  const save = () => {
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await createCompany(form);
      if (result.ok) {
        setDone(`${result.name} was added. Pick it from the Company list at the top.`);
        setForm(empty);
        setOpen(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  const startEdit = (row: CompanyRow) => {
    setEditing(row.id);
    setError(null);
    setDone(null);
    setOpen(false);
    setEdit({
      name: row.name,
      legalName: row.legalName ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      address: row.address ?? "",
    });
  };

  const saveEdit = () => {
    if (!editing) return;
    setError(null);
    startTransition(async () => {
      const result = await updateCompany({ companyId: editing, ...edit });
      if (result.ok) {
        setDone(`${result.name} was updated.`);
        setEditing(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Companies</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Each company has its own customers, loans, payments and penalty rule. They are kept
            completely separate.
          </p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setEditing(null);
              setDone(null);
            }}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Add company
          </button>
        )}
      </div>

      {done && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          {done}
        </p>
      )}

      {open && (
        <section
          aria-label="Add company"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="font-semibold">New company</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium sm:col-span-2">
              Company name *
              <input
                className={inputClass}
                value={form.name}
                onChange={(event) => set({ name: event.target.value })}
                placeholder="For example Sun Finance"
              />
            </label>
            <label className="block text-sm font-medium">
              Legal name
              <input
                className={inputClass}
                value={form.legalName}
                onChange={(event) => set({ legalName: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Phone
              <input
                className={inputClass}
                value={form.phone}
                onChange={(event) => set({ phone: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Email
              <input
                type="email"
                className={inputClass}
                value={form.email}
                onChange={(event) => set({ email: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Time zone *
              <select
                className={inputClass}
                value={form.timezone}
                onChange={(event) => set({ timezone: event.target.value })}
              >
                {timezones.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium sm:col-span-2">
              Address
              <input
                className={inputClass}
                value={form.address}
                onChange={(event) => set({ address: event.target.value })}
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={save}
              disabled={pending}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save company"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
                setForm(empty);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {editing && (
        <section
          aria-label="Edit company"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="font-semibold">Edit company</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium sm:col-span-2">
              Company name *
              <input
                className={inputClass}
                value={edit.name}
                onChange={(event) => setE({ name: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Legal name
              <input
                className={inputClass}
                value={edit.legalName}
                onChange={(event) => setE({ legalName: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Phone
              <input
                className={inputClass}
                value={edit.phone}
                onChange={(event) => setE({ phone: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Email
              <input
                className={inputClass}
                value={edit.email}
                onChange={(event) => setE({ email: event.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Address
              <input
                className={inputClass}
                value={edit.address}
                onChange={(event) => setE({ address: event.target.value })}
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={saveEdit}
              disabled={pending}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save changes"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setError(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <section
        aria-label="Your companies"
        className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Phone: one card for each company */}
        <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
          {rows.map((row) => (
            <li key={row.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{row.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {row.phone ?? "No phone"} · {row.timezone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(row)}
                  className="shrink-0 rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Edit
                </button>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 px-2 py-2 dark:bg-slate-800/50">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Customers</dt>
                  <dd className="text-lg font-semibold">{row.customers}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 px-2 py-2 dark:bg-slate-800/50">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Loans</dt>
                  <dd className="text-lg font-semibold">{row.loans}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 px-2 py-2 dark:bg-slate-800/50">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">Added</dt>
                  <dd className="text-xs font-medium leading-tight">
                    {row.createdOn.split(",")[0]}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>

        {/* Tablet and larger: the table */}
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Company</th>
                <th className="px-5 py-3 font-medium">Phone</th>
                <th className="px-5 py-3 font-medium">Time zone</th>
                <th className="px-5 py-3 text-right font-medium">Customers</th>
                <th className="px-5 py-3 text-right font-medium">Loans</th>
                <th className="px-5 py-3 font-medium">Added</th>
                <th className="px-5 py-3 font-medium">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-5 py-3 font-medium">{row.name}</td>
                  <td className="px-5 py-3">{row.phone ?? "-"}</td>
                  <td className="px-5 py-3">{row.timezone}</td>
                  <td className="px-5 py-3 text-right">{row.customers}</td>
                  <td className="px-5 py-3 text-right">{row.loans}</td>
                  <td className="px-5 py-3 text-slate-500 dark:text-slate-400">{row.createdOn}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => startEdit(row)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
