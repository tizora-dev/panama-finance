import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  NewPaymentForm,
  type CollectorOption,
  type LoanOption,
} from "@/components/new-payment-form";
import { customerAccessWhere } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";
import { balanceOf, summarise, todayIn } from "@/lib/loans/summary";
import { reducingPayoff } from "@/lib/loans/reducing";
import { reducingInputFor } from "@/lib/loans/reducing-sync";
import { decimalToPaise } from "@/lib/money";
import { nowLocalIn } from "@/lib/time";

export const metadata: Metadata = { title: "New payment" };

export const dynamic = "force-dynamic";

export default async function NewPaymentPage(props: PageProps<"/payments/new">) {
  const session = await requireSession();
  // Penalties are brought up to date once a day, so the amounts below are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));
  const enterIds = session.companies
    .filter((company) => company.permissions.enterPayments)
    .map((company) => company.id);
  if (enterIds.length === 0) redirect("/");
  const { loanId } = await props.searchParams;

  const companies = await db.company.findMany({
    where: { id: { in: session.companies.map((company) => company.id) } },
    select: { id: true, slug: true, timezone: true },
  });

  const loans = await db.cashLoan.findMany({
    where: {
      companyId: { in: enterIds },
      customer: customerAccessWhere(session),
      status: { in: ["ACTIVE", "OVERDUE"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { name: true, code: true, mobile: true } },
      instalments: { orderBy: { number: "asc" } },
      topUps: true,
      restructures: true,
    },
  });

  const options: LoanOption[] = loans.map((loan) => {
    const company = companies.find((item) => item.id === loan.companyId)!;
    const lines = loan.instalments.map((item) => ({
      number: item.number,
      dueDate: item.dueDate.toISOString().slice(0, 10),
      expectedPaise: decimalToPaise(item.expectedAmount),
      receivedPaise: decimalToPaise(item.amountReceived),
      penaltyPaise: decimalToPaise(item.penalty),
    }));
    const summary = summarise(lines, todayIn(company.timezone));
    const instalments = loan.instalments
      .map((item, index) => ({
        id: item.id,
        number: item.number,
        dueDate: lines[index].dueDate,
        balancePaise: balanceOf(lines[index]),
        // The instalment an unpaid balance would move to: the next one still in the schedule.
        nextNumber:
          loan.instalments.find(
            (other) => other.number > item.number && other.supersededAt === null,
          )?.number ?? null,
        penaltyLeftPaise: Math.max(
          0,
          decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid),
        ),
        interestLeftPaise: Math.max(
          0,
          decimalToPaise(item.interestDue) - decimalToPaise(item.interestPaid),
        ),
        principalLeftPaise: Math.max(
          0,
          decimalToPaise(item.principalDue) - decimalToPaise(item.principalPaid),
        ),
      }))
      .filter((item) => item.balancePaise > 0);
    const reducing = loan.interestMethod === "REDUCING";
    const replay = reducing ? reducingInputFor(loan) : null;
    return {
      id: loan.id,
      companySlug: company.slug,
      code: loan.code,
      customerId: loan.customerId,
      customerName: loan.customer.name,
      customerCode: loan.customer.code,
      customerMobile: loan.customer.mobile,
      // A reducing loan can only be paid off up to today's interest plus the principal left; the
      // instalments after the current one are a projection.
      outstandingPaise: reducing
        ? instalments.reduce((sum, item) => sum + item.penaltyLeftPaise, 0) +
          reducingPayoff(instalments)
        : summary.outstandingPaise,
      reducing,
      // Lets the preview work the loan out as it stood on the chosen payment date.
      replay: replay
        ? {
            ...replay,
            paid: [...replay.paid],
            ids: loan.instalments.map((item) => [item.number, item.id] as [number, string]),
          }
        : null,
      overduePaise: summary.overduePaise,
      nextDueDate: summary.nextDueDate,
      nextDuePaise: summary.nextDuePaise,
      instalments,
    };
  });

  // An Owner may name who collected the money; an Agent is always the collector of their own entry.
  const collectors: Record<string, CollectorOption[]> = {};
  for (const membership of session.companies.filter((company) => company.role === "OWNER")) {
    const members = await db.companyMembership.findMany({
      where: { companyId: membership.id, isActive: true, user: { isActive: true } },
      select: { role: true, user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    });
    collectors[membership.slug] = members.map((member) => ({
      id: member.user.id,
      name: member.user.name,
      role: member.role,
    }));
  }

  const nowLocal: Record<string, string> = {};
  for (const company of companies) nowLocal[company.slug] = nowLocalIn(company.timezone);

  return (
    <NewPaymentForm
      loans={options}
      collectors={collectors}
      nowLocal={nowLocal}
      currentUserId={session.userId}
      initialLoanId={typeof loanId === "string" ? loanId : null}
    />
  );
}
