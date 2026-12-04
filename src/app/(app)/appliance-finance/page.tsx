import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoansView } from "@/components/loans-view";
import { requireSession } from "@/lib/auth";
import { chosenCompany } from "@/lib/list-company";
import { oneOf, readParam } from "@/lib/lists";
import { loadLoanList, loanStatusValues } from "@/lib/loans/list";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";

export const metadata: Metadata = { title: "Appliance Finance" };

// Always read fresh data: loans change as they are created and paid.
export const dynamic = "force-dynamic";

export default async function ApplianceFinancePage(props: PageProps<"/appliance-finance">) {
  const session = await requireSession();
  // Penalties are brought up to date once a day, so the amounts below are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));
  // Appliance financing is Owner-only. A Collection Agent has no way in.
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const raw = await props.searchParams;
  const company = (await chosenCompany(owned, readParam(raw, "company")))!;
  const q = readParam(raw, "q");
  const status = oneOf(readParam(raw, "status"), loanStatusValues);
  const list = await loadLoanList({
    company,
    kind: "APPLIANCE",
    search: q,
    status,
    page: readParam(raw, "page"),
  });

  return (
    <LoansView
      key={company.slug}
      kind="APPLIANCE"
      list={list}
      params={{ company: company.slug, q, status, page: String(list.page) }}
    />
  );
}
