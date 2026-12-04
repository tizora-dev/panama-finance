import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReportsView } from "@/components/reports-view";
import { requireSession } from "@/lib/auth";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";
import { buildReport, loadReportOptions } from "@/lib/reports/load";
import { parseReportParams } from "@/lib/reports/params";

export const metadata: Metadata = { title: "Reports" };

export const dynamic = "force-dynamic";

export default async function ReportsPage(props: PageProps<"/reports">) {
  const session = await requireSession();
  // Reports are for Owners. (An Agent prints a customer's statement from the customer page.)
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const params = parseReportParams(await props.searchParams);
  let doc = null;
  let error: string | null = null;
  if (params) {
    // Penalties are brought up to date, so the amounts are current.
    await ensurePenaltiesUpToDate(owned.map((company) => company.id));
    const built = await buildReport(session, params);
    if (built.ok) doc = built.doc;
    else error = built.error;
  }

  return (
    <ReportsView
      params={params}
      doc={doc}
      error={error}
      options={await loadReportOptions(session)}
    />
  );
}
