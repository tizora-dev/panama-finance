"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CustomerForm } from "@/components/customer-form";
import { useCompany } from "@/components/company-context";
import { Pagination } from "@/components/pagination";
import { useListUrl } from "@/components/use-list-url";
import { formatPaise } from "@/lib/money";

export type CustomerRow = {
  id: string;
  code: string;
  name: string;
  mobile: string;
  area: string;
  address: string | null;
  landmark: string | null;
  postalCode: string | null;
  identification: string | null;
  notes: string | null;
  referenceName: string | null;
  referenceMobile: string | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  /** All loans of the customer, the ones still open, and the instalments left on those. */
  totalLoans: number;
  openLoans: number;
  instalmentsLeft: number;
  outstandingPaise: number;
  overduePaise: number;
  daysOverdue: number;
};

type StatusFilter = "" | CustomerRow["status"];

const statusStyles: Record<CustomerRow["status"], string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  INACTIVE: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: "", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

/** First letters of the first two words of a name: "Raj Patel" -> "RP". */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2)).toUpperCase();
}

/** The "referred by" text, or "Direct" for a customer nobody referred. */
function Reference({ customer }: { customer: CustomerRow }) {
  if (!customer.referenceName) {
    return <span className="text-slate-500 dark:text-slate-400">Direct</span>;
  }
  return (
    <>
      <p>{customer.referenceName}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{customer.referenceMobile}</p>
    </>
  );
}

function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-full" : ""}`}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        {label}
      </dt>
      <dd className="mt-0.5 break-words text-sm text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  );
}

const chevron = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-5 w-5"
    aria-hidden="true"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/** One customer as a card for phones and tablets: a summary, and a Details button that opens everything. */
function CustomerCard({
  customer,
  open,
  onToggle,
  canEdit,
}: {
  customer: CustomerRow;
  open: boolean;
  onToggle: () => void;
  canEdit: boolean;
}) {
  const panelId = `customer-details-${customer.id}`;
  const overdue = customer.overduePaise > 0;

  return (
    <li className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-start gap-3 p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600/50"
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-200"
        >
          {initials(customer.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block break-words text-base font-semibold leading-snug">
                {customer.name}
              </span>
              <span className="mt-0.5 block font-mono text-xs text-slate-500 dark:text-slate-400">
                {customer.code}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyles[customer.status]}`}
            >
              {customer.status === "ACTIVE" ? "Active" : "Inactive"}
            </span>
          </span>
          <span className="mt-1.5 block break-words text-sm text-slate-600 dark:text-slate-300">
            {customer.mobile} · {customer.area}
          </span>
          <span className="mt-3 grid grid-cols-2 gap-2">
            <span className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Outstanding
              </span>
              <span className="block text-sm font-semibold">
                {customer.outstandingPaise ? formatPaise(customer.outstandingPaise) : "-"}
              </span>
            </span>
            <span
              className={`rounded-xl px-3 py-2 ${
                overdue ? "bg-red-50 dark:bg-red-950/40" : "bg-slate-50 dark:bg-slate-800/60"
              }`}
            >
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Overdue
              </span>
              <span
                className={`block text-sm font-semibold ${
                  overdue ? "text-red-700 dark:text-red-300" : ""
                }`}
              >
                {overdue ? `${formatPaise(customer.overduePaise)} (${customer.daysOverdue}d)` : "-"}
              </span>
            </span>
          </span>
          <span className="mt-3 flex items-center justify-between text-sm font-medium text-blue-700 dark:text-blue-300">
            {open ? "Hide details" : "Details"}
            <span className={`transition-transform ${open ? "rotate-180" : ""}`}>{chevron}</span>
          </span>
        </span>
      </button>

      {open && (
        <div
          id={panelId}
          className="border-t border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/30"
        >
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 min-[420px]:grid-cols-2">
            <Field label="Customer">{customer.name}</Field>
            <Field label="Code">
              <span className="font-mono text-xs">{customer.code}</span>
            </Field>
            <Field label="Mobile">
              <a
                href={`tel:${customer.mobile.replace(/[^+\d]/g, "")}`}
                className="text-blue-700 underline dark:text-blue-300"
              >
                {customer.mobile}
              </a>
            </Field>
            <Field label="Status">{customer.status === "ACTIVE" ? "Active" : "Inactive"}</Field>
            <Field label="Area">{customer.area}</Field>
            {customer.postalCode && <Field label="PIN / ZIP">{customer.postalCode}</Field>}
            {customer.address && (
              <Field label="Address" wide>
                {customer.address}
              </Field>
            )}
            {customer.landmark && (
              <Field label="Landmark" wide>
                {customer.landmark}
              </Field>
            )}
            <Field label="Reference (referred by)">
              <Reference customer={customer} />
            </Field>
            {customer.identification && (
              <Field label="Cédula number">{customer.identification}</Field>
            )}
            <Field label="Loans">
              {customer.totalLoans === 0 ? (
                "No loans"
              ) : (
                <>
                  {customer.openLoans} open of {customer.totalLoans}
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {customer.instalmentsLeft} instalments left
                  </span>
                </>
              )}
            </Field>
            <Field label="Outstanding">
              {customer.outstandingPaise ? formatPaise(customer.outstandingPaise) : "-"}
            </Field>
            <Field label="Overdue">
              {overdue ? `${formatPaise(customer.overduePaise)} (${customer.daysOverdue}d)` : "-"}
            </Field>
            <Field label="Added">{customer.createdAt}</Field>
            {customer.notes && (
              <Field label="Notes" wide>
                <span className="whitespace-pre-line">{customer.notes}</span>
              </Field>
            )}
          </dl>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link
              href={`/customers/${customer.id}`}
              className={`rounded-xl bg-blue-700 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-600/40 ${
                canEdit ? "" : "col-span-2"
              }`}
            >
              View
            </Link>
            {canEdit && (
              <Link
                href={`/customers/${customer.id}?edit=1`}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-medium hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
              >
                Edit
              </Link>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** Customer list for the selected company, one page at a time, with search and the add form. */
export function CustomersView({
  customers: visible,
  total,
  all,
  params,
}: {
  /** The customers on this page. */
  customers: CustomerRow[];
  /** How many match the search, and how many there are at all. */
  total: number;
  all: number;
  params: { company: string; q: string; status: string; page: string };
}) {
  const { company } = useCompany();
  const { query, setQuery, go, loading } = useListUrl("/customers", params);
  const status = params.status as StatusFilter;
  const setStatus = (value: StatusFilter) => go({ status: value });
  const [showForm, setShowForm] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const emptyText =
    all === 0
      ? "No customers yet. Use Add customer to create the first one."
      : "No customers match your search.";

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
            {company.name} customers
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Saved in the database. Switch company at the top to see the other company&apos;s list.
          </p>
        </div>
        {company.permissions.addCustomers && (
          <button
            type="button"
            onClick={() => setShowForm((open) => !open)}
            aria-expanded={showForm}
            className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 sm:w-auto sm:rounded-lg sm:py-2"
          >
            {showForm ? "Hide add customer form" : "Add customer"}
          </button>
        )}
      </div>

      {showForm && company.permissions.addCustomers && (
        <CustomerForm
          companySlug={company.slug}
          companyName={company.name}
          onClose={() => setShowForm(false)}
        />
      )}

      <section
        aria-label="Customer list"
        aria-busy={loading}
        className={`${loading ? "opacity-60 transition-opacity " : ""}rounded-2xl border border-slate-200 bg-white shadow-sm lg:rounded-xl dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 sm:p-4 lg:flex-row lg:items-center lg:px-5 dark:border-slate-800">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Search customers</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, code, mobile, area or reference"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 lg:rounded-lg lg:py-2 lg:text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          {/* Phones and tablets: three buttons side by side. */}
          <div
            role="group"
            aria-label="Status"
            className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 lg:hidden dark:bg-slate-800"
          >
            {statusOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={status === option.value}
                onClick={() => setStatus(option.value)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  status === option.value
                    ? "bg-white text-blue-800 shadow-sm dark:bg-slate-900 dark:text-blue-200"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {/* Desktop: the drop-down it always had. */}
          <label className="hidden items-center gap-2 text-sm lg:flex">
            <span className="text-slate-500 dark:text-slate-400">Status</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
        </div>

        {/* Phones and tablets: cards. */}
        <div className="lg:hidden">
          {visible.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {emptyText}
            </p>
          ) : (
            <ul className="grid gap-3 bg-slate-50/60 p-3 sm:p-4 md:grid-cols-2 dark:bg-slate-950/20">
              {visible.map((customer) => (
                <CustomerCard
                  key={customer.id}
                  customer={customer}
                  open={openId === customer.id}
                  onToggle={() => setOpenId(openId === customer.id ? null : customer.id)}
                  canEdit={company.permissions.editCustomers}
                />
              ))}
            </ul>
          )}
        </div>

        {/* Desktop: the full table with every column. */}
        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[62rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 font-medium">Code</th>
                <th className="px-3 py-3 font-medium">Customer</th>
                <th className="px-3 py-3 font-medium">Mobile</th>
                <th className="px-3 py-3 font-medium">Area</th>
                <th className="px-3 py-3 font-medium">Reference (referred by)</th>
                <th className="px-3 py-3 font-medium">Loans</th>
                <th className="px-3 py-3 text-right font-medium">Outstanding</th>
                <th className="px-3 py-3 text-right font-medium">Overdue</th>
                <th className="px-3 py-3 font-medium">Added</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="px-5 py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    {emptyText}
                  </td>
                </tr>
              ) : (
                visible.map((customer) => (
                  <tr key={customer.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-xs">
                      {customer.code}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-medium">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {customer.name}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{customer.mobile}</td>
                    <td className="px-3 py-3">{customer.area}</td>
                    <td className="px-3 py-3">
                      <Reference customer={customer} />
                    </td>
                    <td className="px-3 py-3">
                      {customer.totalLoans === 0 ? (
                        <span className="text-slate-500 dark:text-slate-400">No loans</span>
                      ) : (
                        <>
                          <p>
                            {customer.openLoans} open of {customer.totalLoans}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {customer.instalmentsLeft} instalments left
                          </p>
                        </>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {customer.outstandingPaise ? formatPaise(customer.outstandingPaise) : "-"}
                    </td>
                    <td
                      className={`px-3 py-3 text-right ${
                        customer.overduePaise > 0
                          ? "font-medium text-red-700 dark:text-red-300"
                          : ""
                      }`}
                    >
                      {customer.overduePaise > 0
                        ? `${formatPaise(customer.overduePaise)} (${customer.daysOverdue}d)`
                        : "-"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{customer.createdAt}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyles[customer.status]}`}
                      >
                        {customer.status === "ACTIVE" ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Link
                        href={`/customers/${customer.id}`}
                        aria-label={`View ${customer.name}`}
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
          page={Number(params.page)}
          total={total}
          onPage={(page) => go({ page: String(page) })}
        />
      </section>
    </div>
  );
}
