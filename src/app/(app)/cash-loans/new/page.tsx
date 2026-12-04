import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewLoanForm, type CustomerOption } from "@/components/new-loan-form";
import { customerAccessWhereIn } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";

export const metadata: Metadata = { title: "New cash loan" };

export const dynamic = "force-dynamic";

export default async function NewCashLoanPage(props: PageProps<"/cash-loans/new">) {
  const session = await requireSession();
  const { topUpOf } = await props.searchParams;
  const owned = session.companies.filter((company) => company.role === "OWNER");
  // An agent the Owner has allowed may add existing loans for their own customers.
  const agentCompanies = session.companies.filter(
    (company) => company.role === "AGENT" && company.permissions.addExistingLoans,
  );
  if (owned.length === 0 && agentCompanies.length === 0) redirect("/");

  const customers = await db.customer.findMany({
    where: {
      status: "ACTIVE",
      OR: [...owned, ...agentCompanies].map((company) =>
        customerAccessWhereIn(session, company.id),
      ),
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

  // "Additional financing" opens this page from an existing loan.
  const parent =
    typeof topUpOf === "string"
      ? await db.cashLoan.findFirst({
          where: { id: topUpOf, companyId: { in: owned.map((company) => company.id) } },
          select: { id: true, code: true, customerId: true, company: { select: { slug: true } } },
        })
      : null;

  return (
    <NewLoanForm
      customers={options}
      penaltyCompanies={penaltyCompanies}
      today={todayIn("Asia/Kolkata")}
      topUp={
        parent
          ? {
              loanId: parent.id,
              code: parent.code,
              customerId: parent.customerId,
              companySlug: parent.company.slug,
            }
          : null
      }
    />
  );
}
