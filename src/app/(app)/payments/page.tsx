import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaymentsView, type PaymentRow } from "@/components/payments-view";
import type { Prisma } from "@/generated/prisma/client";
import { paymentAccessWhere } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { chosenCompany } from "@/lib/list-company";
import { clampPage, LIST_PAGE_SIZE, oneOf, readParam } from "@/lib/lists";
import { decimalToPaise } from "@/lib/money";
import { methodLabels, type PaymentMethod } from "@/lib/payments/methods";
import { formatDateTime, localToUtc } from "@/lib/time";

export const metadata: Metadata = { title: "Payments" };

// Always read fresh data: payments are entered all day.
export const dynamic = "force-dynamic";

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

/** The day after a YYYY-MM-DD date. */
const nextDay = (day: string) => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

export default async function PaymentsPage(props: PageProps<"/payments">) {
  const session = await requireSession();
  // The payment history is only for people allowed to see it.
  const allowed = session.companies.filter((company) => company.permissions.viewPayments);
  if (allowed.length === 0) redirect("/");

  const raw = await props.searchParams;
  const company = (await chosenCompany(allowed, readParam(raw, "company")))!;
  const zone = (
    await db.company.findUniqueOrThrow({ where: { id: company.id }, select: { timezone: true } })
  ).timezone;

  const q = readParam(raw, "q");
  const method = oneOf(readParam(raw, "method"), Object.keys(methodLabels) as PaymentMethod[]);
  const status = oneOf(readParam(raw, "status"), [
    "PENDING",
    "CONFIRMED",
    "BOUNCED",
    "REVERSED",
  ] as const);
  const dayOrNone = (value: string) => (dayPattern.test(value) ? value : "");
  const from = dayOrNone(readParam(raw, "from"));
  const to = dayOrNone(readParam(raw, "to"));
  // The dates are days in the company's own time zone.
  const fromUtc = from ? localToUtc(`${from}T00:00`, zone) : null;
  const toUtc = to ? localToUtc(`${nextDay(to)}T00:00`, zone) : null;

  const base: Prisma.PaymentWhereInput = {
    AND: [paymentAccessWhere(session, "history"), { companyId: company.id }],
  };
  const filters: Prisma.PaymentWhereInput[] = [base];
  if (method) filters.push({ method });
  if (status) filters.push({ status });
  if (fromUtc) filters.push({ paidAt: { gte: fromUtc } });
  if (toUtc) filters.push({ paidAt: { lt: toUtc } });
  if (q) {
    filters.push({
      OR: [
        { receiptNumber: { contains: q } },
        { customer: { name: { contains: q } } },
        { customer: { code: { contains: q } } },
        { loan: { code: { contains: q } } },
      ],
    });
  }
  const where: Prisma.PaymentWhereInput = { AND: filters };

  const [total, all, pendingCount, confirmed] = await Promise.all([
    db.payment.count({ where }),
    db.payment.count({ where: base }),
    db.payment.count({ where: { AND: [base, { status: "PENDING" }] } }),
    // Over every payment that matches, not only the ones on this page.
    db.payment.aggregate({
      where: { AND: [where, { status: "CONFIRMED", isOpening: false }] },
      _sum: { amount: true },
    }),
  ]);
  const page = clampPage(readParam(raw, "page"), total);
  const payments = await db.payment.findMany({
    where,
    orderBy: [{ paidAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * LIST_PAGE_SIZE,
    take: LIST_PAGE_SIZE,
    include: {
      customer: { select: { name: true, code: true } },
      loan: { select: { code: true } },
      collectedBy: { select: { name: true } },
    },
  });

  const rows: PaymentRow[] = payments.map((payment) => ({
    id: payment.id,
    receiptNumber: payment.receiptNumber,
    paidAtText: formatDateTime(payment.paidAt, zone),
    customerName: payment.customer.name,
    customerCode: payment.customer.code,
    loanCode: payment.loan.code,
    amountPaise: decimalToPaise(payment.amount),
    method: payment.method,
    collectorName: payment.collectedBy.name,
    status: payment.status,
    isOpening: payment.isOpening,
  }));

  return (
    <PaymentsView
      key={company.slug}
      payments={rows}
      total={total}
      all={all}
      pendingCount={pendingCount}
      collectedPaise={decimalToPaise(confirmed._sum.amount ?? 0)}
      params={{ company: company.slug, q, method, status, from, to, page: String(page) }}
    />
  );
}
