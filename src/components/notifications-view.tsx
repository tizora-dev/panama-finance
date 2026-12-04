"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { markAllNotificationsRead, markNotifications } from "@/app/(app)/notifications/actions";
import { useCompany } from "@/components/company-context";
import { Pagination, pageOf } from "@/components/pagination";
import { formatDate } from "@/lib/loans/summary";
import type { NotificationType } from "@/lib/notifications/rules";
import {
  notificationHref,
  notificationTypeLabels,
  notificationTypeStyles,
  notificationTypes,
  type NotificationItem,
} from "@/lib/notifications/types";

const inputClass =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

type Show = "unread" | "all" | "resolved";

/** All internal alerts for the selected company: filter, read / unread, open the thing it is about. */
export function NotificationsView({ items }: { items: NotificationItem[] }) {
  const { company } = useCompany();
  const router = useRouter();
  const [show, setShow] = useState<Show>("unread");
  const [type, setType] = useState<NotificationType | "">("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pending, startTransition] = useTransition();

  const companyItems = useMemo(
    () => items.filter((item) => item.companySlug === company.slug),
    [items, company.slug],
  );
  const openCount = companyItems.filter((item) => !item.resolved).length;
  const unreadCount = companyItems.filter((item) => !item.resolved && !item.read).length;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return companyItems.filter((item) => {
      if (show === "unread" && (item.resolved || item.read)) return false;
      if (show === "resolved" && !item.resolved) return false;
      if (type && item.type !== type) return false;
      return !needle || `${item.title} ${item.body}`.toLowerCase().includes(needle);
    });
  }, [companyItems, show, type, query]);

  const shown = pageOf(filtered, page);
  const change =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  const setRead = (ids: string[], read: boolean) =>
    startTransition(async () => {
      await markNotifications({ ids, read });
      router.refresh();
    });

  const markAll = () =>
    startTransition(async () => {
      await markAllNotificationsRead({ companySlug: company.slug });
      router.refresh();
    });

  const card =
    "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{company.name} notifications</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Internal reminders and alerts: payments due, overdue, missed instalments, loans maturing
            and payments waiting for confirmation. Nothing is sent to customers.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAll}
            disabled={pending}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Mark all as read
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={card}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Unread</p>
          <p className="mt-1 text-2xl font-semibold">{unreadCount}</p>
        </div>
        <div className={card}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Open alerts</p>
          <p className="mt-1 text-2xl font-semibold">{openCount}</p>
        </div>
        <div className={card}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Resolved</p>
          <p className="mt-1 text-2xl font-semibold">{companyItems.length - openCount}</p>
        </div>
      </div>

      <section
        aria-label="Notifications"
        className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <label className="min-w-[12rem] flex-1">
            <span className="sr-only">Search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => change(setQuery)(event.target.value)}
              placeholder="Search customer, loan or receipt"
              className={`${inputClass} w-full placeholder:text-slate-400`}
            />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Show
            <select
              value={show}
              onChange={(event) => change(setShow)(event.target.value as Show)}
              className={`${inputClass} mt-1 block`}
            >
              <option value="unread">Unread</option>
              <option value="all">All</option>
              <option value="resolved">Resolved</option>
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            Type
            <select
              value={type}
              onChange={(event) => change(setType)(event.target.value as NotificationType | "")}
              className={`${inputClass} mt-1 block`}
            >
              <option value="">All types</option>
              {notificationTypes.map((value) => (
                <option key={value} value={value}>
                  {notificationTypeLabels[value]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {shown.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {companyItems.length === 0
              ? "No notifications yet."
              : show === "unread"
                ? "You are all caught up. Choose All to see earlier alerts."
                : "Nothing matches the filters."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((item) => {
              const href = notificationHref(item, company.role);
              const unread = !item.resolved && !item.read;
              return (
                <li
                  key={item.id}
                  className={`flex flex-wrap items-start justify-between gap-3 px-5 py-4 ${
                    unread ? "bg-blue-50/50 dark:bg-blue-950/20" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${notificationTypeStyles[item.type]}`}
                      >
                        {notificationTypeLabels[item.type]}
                      </span>
                      {unread && (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          New
                        </span>
                      )}
                      {item.resolved && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          Resolved
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-100">{item.body}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Raised {formatDate(item.createdAt.slice(0, 10))}
                      {item.relatedDate ? ` · date: ${formatDate(item.relatedDate)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {href && (
                      <Link
                        href={href}
                        onClick={() => {
                          if (unread) setRead([item.id], true);
                        }}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        Open
                      </Link>
                    )}
                    {!item.resolved && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => setRead([item.id], !item.read)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        {item.read ? "Mark unread" : "Mark read"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination page={page} total={filtered.length} onPage={setPage} />
      </section>
    </div>
  );
}
