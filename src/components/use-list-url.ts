"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useCompany } from "@/components/company-context";
import { listQuery } from "@/lib/lists";

const TYPING_PAUSE_MS = 350;

/**
 * Keeps a list page's search, filters and page number in the address, so the server sends one page.
 * `params` are what the server used for the rows now on screen.
 */
export function useListUrl(
  path: string,
  params: Record<string, string> & { company: string; q: string },
  /** False when this person cannot see the list of the company picked at the top. */
  enabled = true,
) {
  const router = useRouter();
  const { company } = useCompany();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(params.q);
  // The company at the top changed and its rows are not here yet.
  const switching = enabled && params.company !== company.slug;

  const open = (next: Record<string, string>) =>
    startTransition(() => {
      router.replace(`${path}?${listQuery(next)}`, { scroll: false });
    });
  /** A filter or page change; anything other than the page starts again at page 1. */
  const go = (patch: Record<string, string>) =>
    open({ ...params, q: query.trim(), page: "1", ...patch, company: company.slug });

  useEffect(() => {
    if (!enabled) return;
    if (switching) {
      open({ company: company.slug });
      return;
    }
    if (query.trim() === params.q) return;
    // Wait for a pause in typing before asking the server.
    const timer = window.setTimeout(() => go({}), TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the typing or the company changes
  }, [query, company.slug, params.company, params.q, enabled]);

  return { query, setQuery, go, loading: pending || switching };
}
