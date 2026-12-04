"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useCompany } from "@/components/company-context";

const buildingIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-4 w-4"
    aria-hidden="true"
  >
    <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M2 21h20M8 8h2M8 12h2M8 16h2" />
  </svg>
);

/**
 * Company box for phones and tablets: a button, and a list that opens right under it (or above it, inside the
 * More sheet) and always stays inside the screen. It lists the companies this person may work in, and uses the
 * same company-switching as the rest of the app. Arrow keys, Home, End, Enter, Escape and Tab all work.
 */
export function CompanyPicker({
  tone = "light",
  placement = "down",
  compact = false,
}: {
  tone?: "light" | "dark";
  /** Which side of the button the list opens on. */
  placement?: "down" | "up";
  /** A short button for the top bar (tablet); the list is then wider than the button. */
  compact?: boolean;
}) {
  const { companies, company, setCompanySlug } = useCompany();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const dark = tone === "dark";

  const openList = () => {
    setActive(
      Math.max(
        0,
        companies.findIndex((item) => item.slug === company.slug),
      ),
    );
    setOpen(true);
  };
  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  };
  const choose = (slug: string) => {
    setCompanySlug(slug);
    close();
  };

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  const onListKeyDown = (event: React.KeyboardEvent) => {
    const last = companies.length - 1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActive((index) => Math.min(last, index + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActive((index) => Math.max(0, index - 1));
        break;
      case "Home":
        event.preventDefault();
        setActive(0);
        break;
      case "End":
        event.preventDefault();
        setActive(last);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(companies[active].slug);
        break;
      case "Escape":
        // The sheet around the picker also listens for Escape; this one closes only the list.
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case "Tab":
        close(false);
        break;
    }
  };

  const trigger = dark
    ? "bg-white/10 text-white hover:bg-white/15 focus-visible:ring-white/60"
    : "border border-slate-200 bg-white text-slate-900 shadow-sm hover:bg-slate-50 focus-visible:ring-blue-600/40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800";
  const panel = dark
    ? "border border-white/10 bg-blue-950 text-white"
    : "border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

  return (
    <div ref={box} className={`relative ${compact ? "" : "w-full"}`}>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`Company: ${company.name}. Press to change company`}
        onClick={() => (open ? close(false) : openList())}
        className={`flex items-center gap-3 rounded-2xl px-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 ${trigger} ${
          compact ? "h-10 max-w-[11rem] py-0" : "w-full py-3"
        }`}
      >
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            dark ? "bg-white/15" : "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200"
          }`}
        >
          {buildingIcon}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{company.name}</span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`h-4 w-4 shrink-0 opacity-60 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-label="Company"
          aria-activedescendant={`${id}-opt-${active}`}
          onKeyDown={onListKeyDown}
          className={`absolute z-50 max-h-[min(20rem,60dvh)] overflow-y-auto overscroll-contain rounded-2xl p-1.5 shadow-xl focus:outline-none ${panel} ${
            placement === "up" ? "bottom-full mb-2" : "top-full mt-2"
          } ${compact ? "right-0 w-64 max-w-[calc(100vw-1.5rem)]" : "inset-x-0"}`}
        >
          {companies.map((item, index) => {
            const selected = item.slug === company.slug;
            return (
              <li
                key={item.slug}
                id={`${id}-opt-${index}`}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(item.slug)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 ${
                  index === active ? (dark ? "bg-white/15" : "bg-slate-100 dark:bg-slate-800") : ""
                } ${selected ? (dark ? "bg-white/10" : "bg-blue-50 dark:bg-blue-950/50") : ""}`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    dark
                      ? "bg-white/15"
                      : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200"
                  }`}
                >
                  {buildingIcon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{item.name}</span>
                  <span
                    className={`block truncate text-xs ${
                      dark ? "text-white/60" : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {selected
                      ? "Current company"
                      : item.role === "OWNER"
                        ? "Owner"
                        : "Collection Agent"}
                  </span>
                </span>
                {selected && (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`h-5 w-5 shrink-0 ${dark ? "text-white" : "text-blue-700 dark:text-blue-300"}`}
                    aria-hidden="true"
                  >
                    <path d="m5 12 5 5 9-10" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
