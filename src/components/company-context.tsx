"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { COMPANY_COOKIE } from "@/lib/company-cookie";
import type { Permissions } from "@/lib/permissions";

export type CompanyOption = {
  slug: string;
  name: string;
  /** What the signed-in user is in this company. */
  role: "OWNER" | "AGENT";
  permissions: Permissions;
};

type CompanyContextValue = {
  /** Only the companies this user may enter (decided on the server). */
  companies: CompanyOption[];
  company: CompanyOption;
  setCompanySlug: (slug: string) => void;
};

const CompanyContext = createContext<CompanyContextValue | null>(null);

/**
 * Remembers which of the user's companies is selected while moving between pages.
 * The list comes from the server; every server action re-checks access on its own.
 */
export function CompanyProvider({
  companies,
  initialSlug,
  children,
}: {
  companies: CompanyOption[];
  /** The company the user last picked (remembered in a cookie), if they still have access to it. */
  initialSlug?: string;
  children: ReactNode;
}) {
  const [slug, setSlug] = useState(
    companies.some((item) => item.slug === initialSlug) ? initialSlug! : companies[0].slug,
  );

  // Remember the choice, so a refresh, a new tab or the next visit opens the same company.
  const setCompanySlug = useCallback((next: string) => {
    setSlug(next);
    document.cookie = `${COMPANY_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const value = useMemo<CompanyContextValue>(
    () => ({
      companies,
      company: companies.find((item) => item.slug === slug) ?? companies[0],
      setCompanySlug,
    }),
    [companies, slug, setCompanySlug],
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompany(): CompanyContextValue {
  const value = useContext(CompanyContext);
  if (!value) {
    throw new Error("useCompany must be used inside CompanyProvider");
  }
  return value;
}
