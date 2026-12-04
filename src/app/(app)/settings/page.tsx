import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { settingsSections } from "@/lib/settings-sections";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Settings" };

export const dynamic = "force-dynamic";

/** Pages that live outside Settings but are opened from here. */
const otherPages = [
  {
    href: "/reports",
    label: "Reports",
    description: "Collections, overdue, loans and statements. Excel or PDF.",
  },
  {
    href: "/audit",
    label: "Audit Log",
    description: "Who did what and when.",
  },
] as const;

type Page = (typeof settingsSections)[number] | (typeof otherPages)[number];

/** The drawing shown beside each row (24 x 24, line style like the side menu). */
const icons: Record<Page["href"], string> = {
  "/settings/penalty": "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  "/settings/notifications": "M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9zM10 19a2 2 0 0 0 4 0",
  "/reports": "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  "/audit": "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
};

const groups: { title: string; pages: readonly Page[] }[] = [
  { title: "Set up", pages: settingsSections },
  { title: "Records", pages: otherPages },
];

function Drawing({ d, className }: { d: string; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** Start page of Settings: one row for each page. Owner only. */
export default async function SettingsPage() {
  const session = await requireSession();
  if (!session.companies.some((company) => company.role === "OWNER")) redirect("/");

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">Settings</h2>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {group.title}
          </h3>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {group.pages.map((page) => (
              <li key={page.href}>
                <Link
                  href={page.href}
                  className="flex items-center gap-4 p-4 transition-colors hover:bg-blue-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 focus-visible:ring-inset dark:hover:bg-blue-950/30"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Drawing d={icons[page.href]} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{page.label}</span>
                    <span className="block text-sm text-slate-500 dark:text-slate-400">
                      {page.description}
                    </span>
                  </span>
                  <Drawing d="m9 18 6-6-6-6" className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
