import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuditView } from "@/components/audit-view";
import { requireSession } from "@/lib/auth";
import { loadAudit, type AuditParams } from "@/lib/audit/load";

export const metadata: Metadata = { title: "Audit log" };

export const dynamic = "force-dynamic";

const blank = (value: unknown) => (value === "" || value === null ? undefined : value);

const schema = z.object({
  company: z.preprocess(blank, z.string().trim().max(64).default("")),
  group: z.preprocess(
    blank,
    z
      .enum([
        "signin",
        "customers",
        "loans",
        "payments",
        "penalties",
        "followups",
        "agents",
        "settings",
      ])
      .optional(),
  ),
  userId: z.preprocess(blank, z.string().trim().max(36).optional()),
  from: z.preprocess(
    blank,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  ),
  to: z.preprocess(
    blank,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  ),
  q: z.preprocess(blank, z.string().trim().max(100).optional()),
  page: z.preprocess((value) => Number(value) || 1, z.number().int().min(1).max(100000)),
});

export default async function AuditPage(props: PageProps<"/audit">) {
  const session = await requireSession();
  // The audit log is for Owners only.
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const raw = await props.searchParams;
  const flat = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = schema.safeParse(flat);
  const params: AuditParams | null = parsed.success ? (parsed.data as AuditParams) : null;

  const result = params && params.company ? await loadAudit(session, params) : null;
  return (
    <AuditView
      params={params}
      data={result && result.ok ? result : null}
      error={result && !result.ok ? result.error : null}
    />
  );
}
