import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewLoanForm, type CustomerOption } from "@/components/new-loan-form";
import { customerAccessWhereIn } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";

export const metadata: Metadata = { title: "New appliance financing" };

export const dynamic = "force-dynamic";

export default async function NewApplianceFinancingPage() {
  const session = await requireSession();
  // Appliance financing is created by the Owner only.
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const customers = await db.customer.findMany({
    where: {
      status: "ACTIVE",
      OR: owned.map((company) => customerAccessWhereIn(session, company.id)),
    },
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, mobile: true, company: { select: { slug: true } } },
  });

  const penaltyRules = await db.penaltyRule.findMany({
    where: { enabled: true, companyId: { in: session.companies.map((company) => company.id) } },
    select: { company: { select: { slug: true } } },
  });
  const penaltyCompanies = penaltyRules.map((rule) => rule.company.slug);

  const options: CustomerOption[] = customers.map((customer) => ({
    id: customer.id,
    companySlug: customer.company.slug,
    code: customer.code,
    name: customer.name,
    mobile: customer.mobile,
  }));

  return (
    <NewLoanForm
      customers={options}
      penaltyCompanies={penaltyCompanies}
      today={todayIn("Asia/Kolkata")}
      topUp={null}
      kind="APPLIANCE"
    />
  );
}
