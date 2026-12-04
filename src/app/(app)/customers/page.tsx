import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CustomersView, type CustomerRow } from "@/components/customers-view";
import type { Prisma } from "@/generated/prisma/client";
import { customerAccessWhere } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { summariseCustomer } from "@/lib/customers/summary";
import { db } from "@/lib/db";
import { chosenCompany } from "@/lib/list-company";
import { clampPage, LIST_PAGE_SIZE, oneOf, readParam } from "@/lib/lists";
import { instalmentProgress, todayIn } from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";

export const metadata: Metadata = { title: "Customers" };

// Always read fresh data: customers are added while the page is open.
export const dynamic = "force-dynamic";

export default async function CustomersPage(props: PageProps<"/customers">) {
  // The layout also checks, but pages render independently of it, so check here before reading data.
  const session = await requireSession();

  const raw = await props.searchParams;
  const company = await chosenCompany(session.companies, readParam(raw, "company"));
  if (!company) redirect("/");
  const zone = (
    await db.company.findUniqueOrThrow({ where: { id: company.id }, select: { timezone: true } })
  ).timezone;

  const q = readParam(raw, "q");
  const status = oneOf(readParam(raw, "status"), ["ACTIVE", "INACTIVE"] as const);
  const base: Prisma.CustomerWhereInput = {
    AND: [customerAccessWhere(session), { companyId: company.id }],
  };
  const filters: Prisma.CustomerWhereInput[] = [base];
  if (status) filters.push({ status });
  if (q) {
    filters.push({
      OR: [
        { code: { contains: q } },
        { name: { contains: q } },
        { mobile: { contains: q } },
        { area: { contains: q } },
        { referenceName: { contains: q } },
        { referenceMobile: { contains: q } },
      ],
    });
  }
  const where: Prisma.CustomerWhereInput = { AND: filters };

  const [total, all] = await Promise.all([
    db.customer.count({ where }),
    db.customer.count({ where: base }),
  ]);
  const page = clampPage(readParam(raw, "page"), total);
  const rows = await db.customer.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * LIST_PAGE_SIZE,
    take: LIST_PAGE_SIZE,
    include: {
      cashLoans: {
        select: {
          status: true,
          instalments: {
            select: {
              number: true,
              dueDate: true,
              expectedAmount: true,
              amountReceived: true,
              penalty: true,
              supersededAt: true,
            },
          },
        },
      },
    },
  });

  const today = todayIn(zone);
  const customers: CustomerRow[] = rows.map((row) => {
    const loans = row.cashLoans.map((loan) => ({
      status: loan.status,
      replaced: loan.instalments.map((item) => item.supersededAt !== null),
      lines: loan.instalments.map((item) => ({
        number: item.number,
        dueDate: item.dueDate.toISOString().slice(0, 10),
        expectedPaise: decimalToPaise(item.expectedAmount),
        receivedPaise: decimalToPaise(item.amountReceived),
        penaltyPaise: decimalToPaise(item.penalty),
      })),
    }));
    // Balances are worked out from each customer's loans as of today in the company's time zone.
    const balance = summariseCustomer(loans, today);
    // How many loans, and how many instalments are still to pay on the ones that are open.
    const openLoans = loans.filter((loan) => loan.status === "ACTIVE" || loan.status === "OVERDUE");
    const instalmentsLeft = openLoans.reduce(
      (sum, loan) => sum + instalmentProgress(loan.lines, loan.replaced).left,
      0,
    );
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      mobile: row.mobile,
      area: row.area,
      address: row.address,
      landmark: row.landmark,
      postalCode: row.postalCode,
      identification: row.identification,
      notes: row.notes,
      referenceName: row.referenceName,
      referenceMobile: row.referenceMobile,
      status: row.status,
      createdAt: row.createdAt.toISOString().slice(0, 10),
      totalLoans: row.cashLoans.length,
      openLoans: openLoans.length,
      instalmentsLeft,
      outstandingPaise: balance.outstandingPaise,
      overduePaise: balance.overduePaise,
      daysOverdue: balance.daysOverdue,
    };
  });

  return (
    <CustomersView
      key={company.slug}
      customers={customers}
      total={total}
      all={all}
      params={{ company: company.slug, q, status, page: String(page) }}
    />
  );
}
