"use client";

import Link from "next/link";
import { useCompany } from "@/components/company-context";
import { Pagination } from "@/components/pagination";
import { useListUrl } from "@/components/use-list-url";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { formatPaise } from "@/lib/money";
import {
  paymentStatusLabels,
  paymentStatusStyles,
  type PaymentStatus,
} from "@/lib/payments/status";
import { methodLabels, type PaymentMethod } from "@/lib/payments/methods";

export type PaymentRow = {
  id: string;
  receiptNumber: string;
  paidAtText: string;
  customerName: string;
  customerCode: string;
  loanCode: string;
  amountPaise: number;
  method: PaymentMethod;
  collectorName: string;
  status: PaymentStatus;
  /** An opening entry of an existing loan: not money collected in this period. */
  isOpening: boolean;
};

const inputClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** Payments of the selected company with search and filters, one page at a time. */
export function PaymentsView({
  payments: visible,
  total,
  all,
  pendingCount,
  collectedPaise,
  params,
}: {
  /** The payments on this page. */
  payments: PaymentRow[];
  /** How many match the filters, and how many there are at all. */
  total: number;
  all: number;
  pendingCount: number;
  /** Confirmed money over every payment that matches. */
  collectedPaise: number;
  params: {
    company: string;
    q: string;
    method: string;
    status: string;
    from: string;
    to: string;
    page: string;
  };
}) {
  const { company } = useCompany();
  const { query, setQuery, go, loading } = useListUrl(
    "/payments",
    params,
    company.permissions.viewPayments,
  );

  if (!company.permissions.viewPayments) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        You do not have permission to see the payments of {company.name}.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
            {company.name} payments
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Money received from customers. A wrong entry is reversed, never deleted.
          </p>
        </div>
        <Link
          href="/payments/new"
          className="rounded-xl bg-blue-600 px-4 py-3 text-center text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 sm:rounded-lg sm:py-2"
        >
          New payment
        </Link>
      </div>

      {pendingCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p>
            <strong>{pendingCount}</strong> {pendingCount === 1 ? "payment is" : "payments are"}{" "}
            awaiting confirmation (cheque or online). They are not counted on the loans yet.
          </p>
          <button
            type="button"
            onClick={() => go({ status: "PENDING" })}
            className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-medium hover:bg-amber-100 dark:border-amber-800 dark:hover:bg-amber-900/40"
          >
            Show them
          </button>
        </div>
      )}

      <section
        aria-label="Payment list"
        aria-busy={loading}
        className={`${loading ? "opacity-60 transition-opacity " : ""}rounded-2xl border border-slate-200 bg-white shadow-sm lg:rounded-xl dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 p-3 sm:p-4 lg:flex lg:flex-wrap lg:items-end lg:px-5 dark:border-slate-800">
          <label className="col-span-2 min-w-[12rem] flex-1">
            <span className="sr-only">Search payments</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search receipt, customer or loan"
              className={`${inputClass} w-full placeholder:text-slate-400`}
            />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            From
            <input
              type="date"
              value={params.from}
              onChange={(event) => go({ from: event.target.value })}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            To
            <input
              type="date"
              value={params.to}
              onChange={(event) => go({ to: event.target.value })}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Method
            <select
              value={params.method}
              onChange={(event) => go({ method: event.target.value })}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            >
              <option value="">All</option>
              {(Object.keys(methodLabels) as PaymentMethod[]).map((key) => (
                <option key={key} value={key}>
                  {methodLabels[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Status
            <select
              value={params.status}
              onChange={(event) => go({ status: event.target.value })}
              className={`${inputClass} mt-1 block w-full lg:w-auto`}
            >
              <option value="">All</option>
              <option value="PENDING">Awaiting confirmation</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="BOUNCED">Rejected</option>
              <option value="REVERSED">Reversed</option>
            </select>
          </label>
        </div>

        {/* Phones and tablets: one row per payment, tap to open every detail. */}
        {visible.length === 0 ? (
          <MobileEmpty>
            {all === 0
              ? "No payments yet. Use New payment to enter the first one."
              : "No payments match the filters."}
          </MobileEmpty>
        ) : (
          <MobileRecordList>
            {visible.map((payment) => {
              const faded = payment.status === "REVERSED" || payment.status === "BOUNCED";
              return (
                <MobileRecord
                  key={payment.id}
                  dim={faded}
                  title={payment.customerName}
                  subtitle={payment.paidAtText}
                  status={
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${paymentStatusStyles[payment.status]}`}
                    >
                      {paymentStatusLabels[payment.status]}
                    </span>
                  }
                  amount={formatPaise(payment.amountPaise)}
                  amountClass={faded ? "line-through" : ""}
                  amountCaption={methodLabels[payment.method]}
                  href={`/payments/${payment.id}`}
                  hrefLabel="Open receipt"
                  details={[
                    {
                      label: "Receipt",
                      value: <span className="font-mono">{payment.receiptNumber}</span>,
                    },
                    { label: "Date and time", value: payment.paidAtText },
                    {
                      label: "Customer",
                      value: `${payment.customerName} (${payment.customerCode})`,
                    },
                    { label: "Loan", value: <span className="font-mono">{payment.loanCode}</span> },
                    { label: "Amount", value: formatPaise(payment.amountPaise) },
                    { label: "Method", value: methodLabels[payment.method] },
                    { label: "Collected by", value: payment.collectorName },
                    { label: "Status", value: paymentStatusLabels[payment.status] },
                    ...(payment.isOpening ? [{ label: "Note", value: "Opening entry" }] : []),
                  ]}
                />
              );
            })}
          </MobileRecordList>
        )}

        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Receipt</th>
                <th className="px-5 py-3 font-medium">Date and time</th>
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Loan</th>
                <th className="px-5 py-3 text-right font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium">Collected by</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-5 py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    {all === 0
                      ? "No payments yet. Use New payment to enter the first one."
                      : "No payments match the filters."}
                  </td>
                </tr>
              ) : (
                visible.map((payment) => (
                  <tr
                    key={payment.id}
                    className={
                      payment.status === "REVERSED" || payment.status === "BOUNCED"
                        ? "opacity-60"
                        : ""
                    }
                  >
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                      <Link
                        href={`/payments/${payment.id}`}
                        className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {payment.receiptNumber}
                      </Link>
                      {payment.isOpening && (
                        <p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                          Opening entry
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3">{payment.paidAtText}</td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <p className="font-medium">{payment.customerName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {payment.customerCode}
                      </p>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                      {payment.loanCode}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-medium ${
                        payment.status === "REVERSED" || payment.status === "BOUNCED"
                          ? "line-through"
                          : ""
                      }`}
                    >
                      {formatPaise(payment.amountPaise)}
                    </td>
                    <td className="px-5 py-3">{methodLabels[payment.method]}</td>
                    <td className="px-5 py-3">{payment.collectorName}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          paymentStatusStyles[payment.status]
                        }`}
                      >
                        {paymentStatusLabels[payment.status]}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <p className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500 sm:px-5 dark:border-slate-800 dark:text-slate-400">
          Confirmed total of all {total} matching payments:{" "}
          <strong>{formatPaise(collectedPaise)}</strong>.
        </p>
        <Pagination
          page={Number(params.page)}
          total={total}
          onPage={(page) => go({ page: String(page) })}
        />
      </section>
    </div>
  );
}
