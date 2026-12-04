"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";

/**
 * Phones and tablets only (hidden from 1024px up, where the tables are used): a list of records, one row each.
 * The name and date are on the left, the status and amount on the right. Tap a row to open every detail of it.
 */
export function MobileRecordList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-slate-100 lg:hidden dark:divide-slate-800">{children}</ul>;
}

/** Shown instead of the list when nothing matches. */
export function MobileEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="px-5 py-8 text-center text-sm text-slate-500 lg:hidden dark:text-slate-400">
      {children}
    </p>
  );
}

export type RecordDetail = { label: string; value: ReactNode; wide?: boolean };

export function MobileRecord({
  title,
  subtitle,
  status,
  amount,
  amountClass = "",
  amountCaption,
  dim = false,
  details,
  href,
  hrefLabel = "View",
  extra,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Small chip or text at the top right. */
  status?: ReactNode;
  /** The main figure at the right, under the status. */
  amount?: ReactNode;
  amountClass?: string;
  amountCaption?: ReactNode;
  /** Rejected or reversed entries are shown faded. */
  dim?: boolean;
  /** Everything else about the record, shown when it is opened. */
  details: RecordDetail[];
  /** The record's own page, shown as a button inside the opened row. */
  href?: string;
  hrefLabel?: string;
  /** More buttons or notes inside the opened row. */
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <li className={dim ? "opacity-70" : ""}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-start gap-3 px-4 py-3.5 text-left focus:outline-none focus-visible:bg-blue-50/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600/40 dark:focus-visible:bg-slate-800/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[15px] font-semibold leading-snug">{title}</span>
          {subtitle && (
            <span className="mt-0.5 block break-words text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </span>
          )}
        </span>
        <span className="shrink-0 text-right">
          {status && <span className="block">{status}</span>}
          {amount !== undefined && (
            <span className={`mt-1 block break-all text-[15px] font-semibold ${amountClass}`}>
              {amount}
            </span>
          )}
          {amountCaption && (
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {amountCaption}
            </span>
          )}
        </span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`mt-0.5 h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={panelId}
          className="border-t border-slate-100 bg-slate-50/70 px-4 py-4 dark:border-slate-800 dark:bg-slate-950/30"
        >
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 min-[420px]:grid-cols-2">
            {details.map((item) => (
              <div key={item.label} className={`min-w-0 ${item.wide ? "col-span-full" : ""}`}>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  {item.label}
                </dt>
                <dd className="mt-0.5 break-words text-sm text-slate-800 dark:text-slate-100">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
          {extra}
          {href && (
            <Link
              href={href}
              className="mt-4 block rounded-xl bg-blue-700 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            >
              {hrefLabel}
            </Link>
          )}
        </div>
      )}
    </li>
  );
}
