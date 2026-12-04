"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { settingsSections } from "@/lib/settings-sections";

/** Tabs across the top of every Settings page. */
export function SettingsNav() {
  const pathname = usePathname();
  const items = [{ href: "/settings", label: "Overview" }, ...settingsSections];
  // The start page already shows every area as a list, so tabs there would only repeat it.
  if (pathname === "/settings") return null;

  return (
    <nav aria-label="Settings" className="-mx-1 overflow-x-auto px-1">
      <ul className="flex min-w-max gap-1 border-b border-slate-200 dark:border-slate-800">
        {items.map((item) => {
          const active =
            item.href === "/settings" ? pathname === "/settings" : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px block border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-300"
                    : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
