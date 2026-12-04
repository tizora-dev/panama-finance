import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ReducingRestructureForm } from "@/components/reducing-restructure-form";
import { RestructureForm } from "@/components/restructure-form";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { reducingInputFor } from "@/lib/loans/reducing-sync";
import { outstandingOf } from "@/lib/loans/restructure";
import { todayIn } from "@/lib/loans/summary";
import { currentTerms } from "@/lib/loans/terms";
import { decimalToPaise } from "@/lib/money";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";

export const metadata: Metadata = { title: "Restructure loan" };

export const dynamic = "force-dynamic";

export default async function RestructureLoanPage(
  props: PageProps<"/cash-loans/[id]/restructure">,
) {
  const { id } = await props.params;
  const session = await requireSession();
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const loan = await db.cashLoan.findFirst({
    where: { id, companyId: { in: owned.map((company) => company.id) } },
    include: {
      customer: { select: { name: true, code: true } },
      company: { select: { slug: true, timezone: true } },
      instalments: { orderBy: { number: "asc" } },
      topUps: true,
      restructures: true,
    },
  });
  if (!loan) notFound();
  // Only a loan that is still being collected can be restructured.
  if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") redirect(`/cash-loans/${loan.id}`);

  // Bring the penalty up to date first, so the figures shown are the ones used.
  const today = todayIn(loan.company.timezone);
  const rule = await loadRuleConfig(loan.companyId);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${loan.companyId} FOR UPDATE`;
    await accrueLoan(tx, { companyId: loan.companyId, loanId: loan.id, rule, today });
  });
  const header = {
    id: loan.id,
    code: loan.code,
    companySlug: loan.company.slug,
    customerName: `${loan.customer.name} (${loan.customer.code})`,
  };
  // A reducing-balance loan keeps its principal and rate; only the amount and dates change.
  if (loan.interestMethod === "REDUCING") {
    const base = reducingInputFor(loan);
    const terms = currentTerms(loan);
    if (!base || terms.frequency === "CUSTOM") redirect(`/cash-loans/${loan.id}`);
    return (
      <ReducingRestructureForm
        loan={header}
        base={{ ...base, paid: [...base.paid] }}
        today={today}
        current={{
          instalmentPaise: decimalToPaise(terms.instalmentAmount),
          frequency: terms.frequency,
          rate: String(Number(loan.interestRate ?? 0)),
        }}
      />
    );
  }
  const fresh = await db.loanInstalment.findMany({ where: { loanId: loan.id } });

  const outstanding = outstandingOf(
    fresh.map((item) => ({
      principalDuePaise: decimalToPaise(item.principalDue),
      interestDuePaise: decimalToPaise(item.interestDue),
      penaltyPaise: decimalToPaise(item.penalty),
      principalPaidPaise: decimalToPaise(item.principalPaid),
      interestPaidPaise: decimalToPaise(item.interestPaid),
      penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
    })),
  );

  return <RestructureForm loan={header} outstanding={outstanding} today={today} />;
}
