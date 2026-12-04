"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { signOut } from "@/app/login/actions";
import { AccountMenu } from "@/components/account-menu";
import { CompanyPicker } from "@/components/company-picker";
import { CompanySwitcher } from "@/components/company-switcher";
import { LogoMark } from "@/components/brand-logo";
import { useCompany } from "@/components/company-context";
import { MobileNav, type MobileNavGroup, type MobileNavItem } from "@/components/mobile-nav";
import { NotificationBell } from "@/components/notification-bell";
import { ThemeToggle } from "@/components/theme-toggle";

type NavItem = {
  label: string;
  icon: ReactNode;
  /** Hidden from Collection Agents (the proposal limits agents to customers and payments). */
  ownerOnly?: boolean;
  /** Pages that exist so far have a link; the rest are shown as "coming soon". */
  href?: string;
};

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const navItems: NavItem[] = [
  {
    label: "Dashboard",
    href: "/",
    icon: (
      <Icon>
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </Icon>
    ),
  },
  {
    label: "Customers",
    href: "/customers",
    icon: (
      <Icon>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
        <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2.2.6 3.5 2.4 3.5 5.5" />
      </Icon>
    ),
  },
  {
    label: "Cash Loans",
    href: "/cash-loans",
    ownerOnly: true,
    icon: (
      <Icon>
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.8" />
        <path d="M6 9.5v.01M18 14.5v.01" />
      </Icon>
    ),
  },
  {
    // For an agent the Owner has allowed; the Owner has the full Cash Loans page instead.
    label: "Add Existing Loan",
    href: "/cash-loans/new",
    icon: (
      <Icon>
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <path d="M12 9.5v5M9.5 12h5" />
      </Icon>
    ),
  },
  {
    label: "Appliance Finance",
    href: "/appliance-finance",
    ownerOnly: true,
    icon: (
      <Icon>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M5 9h14" />
        <circle cx="12" cy="15" r="2.5" />
      </Icon>
    ),
  },
  {
    label: "Notifications",
    href: "/notifications",
    icon: (
      <Icon>
        <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z" />
        <path d="M10 19a2 2 0 0 0 4 0" />
      </Icon>
    ),
  },
  {
    label: "Collections",
    href: "/collections",
    icon: (
      <Icon>
        <path d="M4 7h16l-1.5 11a2 2 0 0 1-2 1.7H7.5a2 2 0 0 1-2-1.7L4 7z" />
        <path d="M9 7a3 3 0 0 1 6 0" />
      </Icon>
    ),
  },
  {
    label: "Payments",
    href: "/payments",
    icon: (
      <Icon>
        <rect x="2.5" y="5" width="19" height="14" rx="2" />
        <path d="M2.5 10h19M6 15h4" />
      </Icon>
    ),
  },
  {
    label: "Collection Agents",
    href: "/agents",
    ownerOnly: true,
    icon: (
      <Icon>
        <circle cx="10" cy="8" r="3.5" />
        <path d="M3 20c0-3.6 3.1-6 7-6" />
        <path d="m15 17 2 2 4-4.5" />
      </Icon>
    ),
  },
  {
    label: "Reports",
    href: "/reports",
    ownerOnly: true,
    icon: (
      <Icon>
        <path d="M4 20V4M4 20h16" />
        <path d="M8 16v-4M12 16V8M16 16v-6" />
      </Icon>
    ),
  },
  {
    label: "Audit Log",
    href: "/audit",
    ownerOnly: true,
    icon: (
      <Icon>
        <path d="M7 3h7l4 4v14H7z" />
        <path d="M14 3v4h4M10 12h5M10 16h5" />
      </Icon>
    ),
  },
  {
    label: "Help & FAQ",
    href: "/help",
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17h.01" />
      </Icon>
    ),
  },
  {
    label: "Companies",
    href: "/companies",
    ownerOnly: true,
    icon: (
      <Icon>
        <path d="M4 20V5.5A1.5 1.5 0 0 1 5.5 4h7A1.5 1.5 0 0 1 14 5.5V20" />
        <path d="M14 10h4.5A1.5 1.5 0 0 1 20 11.5V20M2.5 20h19" />
        <path d="M8 8h2M8 12h2M8 16h2" />
      </Icon>
    ),
  },
  {
    label: "Settings",
    href: "/settings",
    ownerOnly: true,
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
      </Icon>
    ),
  },
];

/** The page one level up: /customers/123 -> /customers, /customers -> / (the dashboard). */
function parentPath(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  parts.pop();
  return parts.length === 0 ? "/" : `/${parts.join("/")}`;
}

/** Small "Back" button: goes to the previous page, or one level up if there is no history. */
function BackButton({ pathname }: { pathname: string }) {
  const router = useRouter();
  const parent = parentPath(pathname);
  const label = parent === "/" ? "Back to dashboard" : "Back";

  return (
    <button
      type="button"
      onClick={() => {
        const cameFromHere =
          window.history.length > 1 && document.referrer.startsWith(window.location.origin);
        if (cameFromHere) router.back();
        else router.push(parent);
      }}
      aria-label={label}
      title={label}
      className="group flex h-9 items-center gap-1 rounded-full border border-slate-200 bg-white pl-2 pr-3 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-800 dark:hover:bg-blue-950/50 dark:hover:text-blue-300"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4 transition-transform group-hover:-translate-x-0.5"
        aria-hidden="true"
      >
        <path d="m15 18-6-6 6-6" />
      </svg>
      Back
    </button>
  );
}

/** Menu sections, in the order they appear. */
const navGroups: { title: string; labels: string[] }[] = [
  {
    title: "Main menu",
    labels: ["Dashboard", "Customers", "Collections", "Notifications", "Payments"],
  },
  { title: "Financing", labels: ["Cash Loans", "Add Existing Loan", "Appliance Finance"] },
  {
    title: "Manage",
    // Reports and Audit Log are opened from Settings, to keep the menu short.
    labels: ["Collection Agents", "Companies", "Settings"],
  },
  { title: "Help", labels: ["Help & FAQ"] },
];

/** True from the width where the side menu is always on screen (Tailwind "lg"). */
function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia("(min-width: 1024px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const isDesktopNow = () => window.matchMedia("(min-width: 1024px)").matches;

/** Pages opened from Settings that keep Settings marked in the menu. */
const underSettings = ["/reports", "/audit"];

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Whether the side menu marks this entry as the page being shown. */
function isMarked(pathname: string, href: string): boolean {
  if (isActive(pathname, href)) return true;
  return href === "/settings" && underSettings.some((page) => isActive(pathname, page));
}

export function AppShell({
  children,
  userName,
  username,
}: {
  children: ReactNode;
  userName: string;
  username: string;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const isDesktop = useSyncExternalStore(subscribeDesktop, isDesktopNow, () => true);
  // The "More" sheet belongs to phones and tablets; at desktop width the side menu is used instead.
  const sheetOpen = moreOpen && !isDesktop;
  const pathname = usePathname();
  const { companies, company, setCompanySlug } = useCompany();
  const visibleItems = navItems
    .filter((item) => !item.ownerOnly || company.role === "OWNER")
    .filter((item) => item.label !== "Collections" || company.permissions.useCollections)
    .filter(
      (item) =>
        item.label !== "Add Existing Loan" ||
        (company.role === "AGENT" && company.permissions.addExistingLoans),
    )
    .filter(
      (item) =>
        item.label !== "Payments" ||
        company.permissions.viewPayments ||
        company.permissions.enterPayments,
    )
    // Someone who may only enter payments goes straight to the entry form.
    .map((item) =>
      item.label === "Payments" && !company.permissions.viewPayments
        ? { ...item, href: "/payments/new" }
        : item,
    );
  const title = navItems.find((item) => item.href && isActive(pathname, item.href))?.label ?? "";

  // Phones and tablets: Home, Customers, Collections and Payments on the bottom bar (whichever of them this
  // person may open); every other allowed page goes in the More sheet.
  const barLabels = ["Dashboard", "Customers", "Collections", "Payments"];
  const toMobile = (item: (typeof visibleItems)[number]): MobileNavItem | null =>
    item.href
      ? {
          label: item.label === "Dashboard" ? "Home" : item.label,
          href: item.href,
          icon: item.icon,
        }
      : null;
  const tabs = barLabels
    .map((label) => visibleItems.find((item) => item.label === label))
    .flatMap((item) => (item ? [toMobile(item)] : []))
    .filter((item): item is MobileNavItem => item !== null);
  const moreGroups: MobileNavGroup[] = navGroups
    .map((group) => ({
      title: group.title,
      items: visibleItems
        .filter((item) => group.labels.includes(item.label) && !barLabels.includes(item.label))
        .flatMap((item) => [toMobile(item)])
        .filter((item): item is MobileNavItem => item !== null),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex min-h-screen bg-slate-50 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside
        id="sidebar"
        className="print:hidden sticky top-0 z-40 hidden h-screen w-64 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex h-16 items-center gap-3 px-5">
          <LogoMark className="h-10 w-10" />
          <div className="leading-tight">
            <p className="text-base font-semibold tracking-tight">Finance Collection</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Management System</p>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
          {navGroups.map((group) => {
            const items = visibleItems.filter((item) => group.labels.includes(item.label));
            if (items.length === 0) return null;
            return (
              <div key={group.title} className="mb-5">
                <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.title}
                </p>
                <ul className="space-y-1">
                  {items.map((item) => (
                    <li key={item.label}>
                      {item.href ? (
                        <Link
                          href={item.href}
                          aria-current={isMarked(pathname, item.href) ? "page" : undefined}
                          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                            isMarked(pathname, item.href)
                              ? "bg-slate-950 text-white shadow-md shadow-slate-900/20 dark:bg-white dark:text-slate-900"
                              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          }`}
                        >
                          {item.icon}
                          {item.label}
                        </Link>
                      ) : (
                        <span
                          aria-disabled="true"
                          title="Coming soon"
                          className="flex cursor-not-allowed items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 dark:text-slate-600"
                        >
                          {item.icon}
                          <span className="flex-1 whitespace-nowrap">{item.label}</span>
                          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                            Soon
                          </span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="space-y-3 p-4">
          <CompanySwitcher />
          <form action={signOut}>
            <button
              type="submit"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-300"
            >
              <Icon>
                <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
                <path d="M10 17l-5-5 5-5M5 12h11" />
              </Icon>
              Log out
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur-md sm:h-16 sm:gap-3 dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
          <button
            type="button"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-controls="more-sheet"
            aria-expanded={sheetOpen}
            className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            onClick={() => setMoreOpen(true)}
          >
            <Icon>
              <path d="M4 6h16M4 12h16M4 18h16" />
            </Icon>
          </button>

          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <span className="hidden text-slate-500 sm:inline dark:text-slate-400">
              Finance Collection
            </span>
            <span
              aria-hidden="true"
              className="hidden text-slate-300 sm:inline dark:text-slate-600"
            >
              ›
            </span>
            {pathname === "/" && (
              <span className="flex min-w-0 items-center gap-2 sm:hidden">
                <LogoMark className="h-8 w-8 shrink-0" />
                <span className="min-w-0 text-sm font-semibold leading-tight">
                  <span className="block truncate">Finance Collection</span>
                  <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                    System
                  </span>
                </span>
              </span>
            )}
            <h1
              className={`truncate text-base font-semibold sm:text-sm ${pathname === "/" ? "max-sm:sr-only" : ""}`}
            >
              {title}
            </h1>
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden sm:block lg:hidden">
              <CompanyPicker compact />
            </div>
            <label className="hidden items-center gap-2 text-sm lg:flex">
              <span className="hidden text-slate-500 sm:inline dark:text-slate-400">Company</span>
              <select
                value={company.slug}
                onChange={(event) => setCompanySlug(event.target.value)}
                aria-label="Company"
                className="max-w-[8.5rem] truncate rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 sm:max-w-none sm:px-3 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {companies.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <NotificationBell />
            <ThemeToggle />
            <AccountMenu name={userName} username={username} role={company.role} />
          </div>
        </header>

        <main className="flex-1 px-4 py-4 max-lg:pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:max-lg:pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          {/* Phones: the company box lives here, because the top bar has no room for it. */}
          <div className="print:hidden mx-auto mb-4 max-w-7xl sm:hidden">
            <CompanyPicker />
          </div>
          {pathname !== "/" && (
            <div className="mx-auto mb-4 flex max-w-7xl items-center print:hidden">
              <BackButton pathname={pathname} />
            </div>
          )}
          {children}
        </main>
      </div>

      <MobileNav
        tabs={tabs}
        groups={moreGroups}
        pathname={pathname}
        open={sheetOpen}
        onOpenChange={setMoreOpen}
        footer={
          <>
            <CompanyPicker tone="dark" placement="up" />
            <form action={signOut}>
              <button
                type="submit"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Icon>
                  <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
                  <path d="M10 17l-5-5 5-5M5 12h11" />
                </Icon>
                Log out
              </button>
            </form>
          </>
        }
      />
    </div>
  );
}
