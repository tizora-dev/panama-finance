import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CompaniesView, type CompanyRow } from "@/components/companies-view";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Companies" };

export const dynamic = "force-dynamic";

export default async function CompaniesPage() {
  const session = await requireSession();
  // Companies are managed by Owners only.
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const companies = await db.company.findMany({
    where: { id: { in: owned.map((company) => company.id) } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      legalName: true,
      phone: true,
      email: true,
      address: true,
      timezone: true,
      createdAt: true,
      _count: { select: { customers: true, cashLoans: true } },
    },
  });

  const rows: CompanyRow[] = companies.map((company) => ({
    id: company.id,
    name: company.name,
    legalName: company.legalName,
    phone: company.phone,
    email: company.email,
    address: company.address,
    timezone: company.timezone,
    customers: company._count.customers,
    loans: company._count.cashLoans,
    createdOn: formatDateTime(company.createdAt, company.timezone),
  }));

  return (
    <CompaniesView
      rows={rows}
      timezones={Intl.supportedValuesOf("timeZone")}
      defaultTimezone={companies[0]?.timezone ?? "UTC"}
    />
  );
}
