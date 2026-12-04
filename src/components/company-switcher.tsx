"use client";

import { useEffect, useRef, useState } from "react";
import { RoleAvatar } from "@/components/brand-logo";
import { useCompany } from "@/components/company-context";

/** "Company B" -> "CB", "tizora" -> "TI": the first letters of the first two words, or the first two letters. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const text = words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2);
  return text.toUpperCase();
}

/**
 * The company card at the bottom of the side menu. Click it to see every company you can work in and
 * pick another one. The choice is remembered (same as the Company box at the top).
 */
export function CompanySwitcher({ onPick }: { onPick?: () => void }) {
  const { companies, company, setCompanySlug } = useCompany();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canSwitch = companies.length > 1;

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

  const card = (
    <>
      <RoleAvatar role={company.role} className="h-10 w-10" />
      <div className="min-w-0 flex-1 text-left leading-tight">
        <p className="truncate text-sm font-semibold">{company.name}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {company.role === "OWNER" ? "Owner account" : "Collection Agent account"}
        </p>
      </div>
    </>
  );
  const cardClass =
    "flex w-full items-center gap-3 rounded-2xl bg-gradient-to-br from-blue-50 to-white p-3 ring-1 ring-blue-100 dark:from-blue-950/60 dark:to-slate-900 dark:ring-blue-900/60";

  // With a single company there is nothing to switch to.
  if (!canSwitch) return <div className={cardClass}>{card}</div>;

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Company: ${company.name}. Press to switch company`}
        className={`${cardClass} transition hover:ring-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:hover:ring-blue-700`}
      >
        {card}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? "" : "rotate-180"}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Switch company"
          className="absolute inset-x-0 bottom-full z-50 mb-2 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Switch company
          </p>
          <ul className="space-y-0.5">
            {companies.map((item) => {
              const current = item.slug === company.slug;
              return (
                <li key={item.slug}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    onClick={() => {
                      setCompanySlug(item.slug);
                      setOpen(false);
                      onPick?.();
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                      current
                        ? "bg-blue-50 font-semibold text-blue-900 dark:bg-blue-950/50 dark:text-blue-200"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold uppercase ${
                        current
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                      aria-hidden="true"
                    >
                      {initials(item.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{item.name}</span>
                      <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                        {item.role === "OWNER" ? "Owner" : "Collection Agent"}
                      </span>
                    </span>
                    {current && (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-5 w-5 shrink-0 text-blue-600"
                        aria-hidden="true"
                      >
                        <path d="m5 12 5 5 9-10" />
                      </svg>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
