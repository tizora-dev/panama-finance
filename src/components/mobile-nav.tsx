"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

export type MobileNavItem = { label: string; href: string; icon: ReactNode };
export type MobileNavGroup = { title: string; items: MobileNavItem[] };

const FOCUSABLE = 'a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])';

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

const closeIcon = (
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
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

const moreIcon = (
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
    <rect x="4" y="4" width="6" height="6" rx="1.5" />
    <rect x="14" y="4" width="6" height="6" rx="1.5" />
    <rect x="4" y="14" width="6" height="6" rx="1.5" />
    <rect x="14" y="14" width="6" height="6" rx="1.5" />
  </svg>
);

/**
 * Phones and tablets only (hidden from 1024px up, where the side menu is used): a bar along the bottom with
 * the main pages, and a "More" sheet with every other page the person may open. The links are the same ones
 * the side menu shows, already filtered by role and permissions in the app shell.
 */
export function MobileNav({
  tabs,
  groups,
  pathname,
  open,
  onOpenChange,
  footer,
}: {
  /** The pages on the bar itself (up to four). */
  tabs: MobileNavItem[];
  /** Everything else, grouped, shown in the More sheet. */
  groups: MobileNavGroup[];
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Company box and log out, shown at the bottom of the More sheet. */
  footer: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const moreActive = groups.some((group) =>
    group.items.some((item) => isActive(pathname, item.href)),
  );

  // While the sheet is open: the page behind does not scroll, Tab stays inside the sheet, Escape closes it,
  // and focus goes back to whatever opened it.
  useEffect(() => {
    if (!open) return;
    const sheet = sheetRef.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => Array.from(sheet?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    (
      focusable().find((item) => item.getAttribute("aria-current") === "page") ?? focusable()[0]
    )?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, [open, onOpenChange]);

  const tabClass = (active: boolean) =>
    `relative flex min-w-0 flex-col items-center justify-center gap-1 px-1 pb-1.5 pt-2.5 text-[11px] font-medium transition-colors focus:outline-none focus-visible:bg-blue-50 dark:focus-visible:bg-slate-800 ${
      active
        ? "text-blue-700 dark:text-blue-300"
        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
    }`;

  return (
    <>
      <nav
        aria-label="Quick navigation"
        className="print:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <ul className="grid auto-cols-fr grid-flow-col">
          {tabs.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.label} className="min-w-0">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={tabClass(active)}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-blue-700 dark:bg-blue-300"
                    />
                  )}
                  {item.icon}
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls="more-sheet"
              onClick={() => onOpenChange(true)}
              className={`w-full ${tabClass(moreActive)}`}
            >
              {moreActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-blue-700 dark:bg-blue-300"
                />
              )}
              {moreIcon}
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {open && (
        <div className="print:hidden fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => onOpenChange(false)}
            className="absolute inset-0 bg-slate-950/60"
          />
          <div
            id="more-sheet"
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-blue-900 text-white shadow-2xl dark:bg-blue-950"
          >
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <h2 className="text-lg font-semibold">More</h2>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => onOpenChange(false)}
                className="-mr-2 flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/50"
              >
                {closeIcon}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-2">
              {groups.map((group) => (
                <div key={group.title} className="mb-3">
                  <p className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-white/50">
                    {group.title}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map((item) => {
                      const active = isActive(pathname, item.href);
                      return (
                        <li key={item.label}>
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            onClick={() => onOpenChange(false)}
                            className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                              active
                                ? "bg-white/15 text-white"
                                : "text-white/80 hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            {item.icon}
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-white/10 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
