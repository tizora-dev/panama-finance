"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchBell,
  markAllNotificationsRead,
  markNotifications,
} from "@/app/(app)/notifications/actions";
import { useCompany } from "@/components/company-context";
import {
  notificationHref,
  notificationTypeLabels,
  notificationTypeStyles,
} from "@/lib/notifications/types";
import type { BellData } from "@/lib/notifications/visible";

const REFRESH_MS = 30_000;

/** Bell in the page header: how many unread alerts, and the newest few. */
export function NotificationBell() {
  const { company } = useCompany();
  const pathname = usePathname();
  const [bell, setBell] = useState<Record<string, BellData>>({});
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await fetchBell();
      if (result.ok) setBell(result.bell);
    } catch {
      // The bell is a convenience; a failed refresh just keeps what was shown.
    }
  }, []);

  // Refresh when a page changes, every 30 seconds, and when the tab is shown again.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch; state is set after it resolves
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, pathname]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const data = bell[company.slug] ?? { unread: 0, latest: [] };

  const openItem = async (id: string) => {
    setOpen(false);
    await markNotifications({ ids: [id], read: true });
    await refresh();
  };

  const markAll = async () => {
    await markAllNotificationsRead({ companySlug: company.slug });
    await refresh();
  };

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={
          data.unread > 0 ? `Notifications, ${data.unread} unread` : "Notifications, none unread"
        }
        aria-expanded={open}
        className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {data.unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-semibold leading-none text-white">
            {data.unread > 99 ? "99+" : data.unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[4.25rem] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[22rem] dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <p className="text-sm font-semibold">
              Notifications{data.unread > 0 ? ` (${data.unread})` : ""}
            </p>
            {data.unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-300"
              >
                Mark all read
              </button>
            )}
          </div>
          {data.latest.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Nothing new. You are all caught up.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.latest.map((item) => {
                const href = notificationHref(item, company.role) ?? "/notifications";
                return (
                  <li key={item.id}>
                    <Link
                      href={href}
                      onClick={() => void openItem(item.id)}
                      className="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${notificationTypeStyles[item.type]}`}
                      >
                        {notificationTypeLabels[item.type]}
                      </span>
                      <span className="mt-1 block text-sm text-slate-700 dark:text-slate-200">
                        {item.body}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-slate-200 px-4 py-3 text-center text-sm font-medium text-blue-700 hover:bg-slate-50 dark:border-slate-800 dark:text-blue-300 dark:hover:bg-slate-800/60"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
