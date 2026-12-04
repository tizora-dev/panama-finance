import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CollectionsView, type CollectionRow } from "@/components/collections-view";
import { customerAccessWhere } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { chosenCompany } from "@/lib/list-company";
import { clampPage, oneOf, readParam, sliceOfPage } from "@/lib/lists";
import { collectionItem, type CollectionBucket } from "@/lib/loans/collections";
import { loadShortInstalments } from "@/lib/loans/reducing-sync";
import { instalmentProgress, todayIn, markShort } from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";

export const metadata: Metadata = { title: "Collections" };

// Always read fresh data: this is the list people work from during the day.
export const dynamic = "force-dynamic";

const bucketOrder: Record<CollectionBucket, number> = { OVERDUE: 0, DUE_TODAY: 1, UPCOMING: 2 };

export default async function CollectionsPage(props: PageProps<"/collections">) {
  const session = await requireSession();
  // Penalties are brought up to date once a day, so the amounts below are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));
  const allowed = session.companies.filter((company) => company.permissions.useCollections);
  if (allowed.length === 0) redirect("/");

  const raw = await props.searchParams;
  const company = (await chosenCompany(allowed, readParam(raw, "company")))!;
  const zone = (
    await db.company.findUniqueOrThrow({ where: { id: company.id }, select: { timezone: true } })
  ).timezone;

  // An Owner works from every customer; an Agent only from the customers assigned to them.
  // Who is overdue, and the order "worst first", come from the schedules, so every open loan is read
  // here and only one page of the result is sent to the screen.
  const loans = await db.cashLoan.findMany({
    where: {
      companyId: company.id,
      status: { in: ["ACTIVE", "OVERDUE"] },
      customer: customerAccessWhere(session),
    },
    include: {
      customer: {
        select: { id: true, name: true, code: true, mobile: true, area: true, landmark: true },
      },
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
  });

  const today = todayIn(zone);
  const rows: CollectionRow[] = [];
  const short = await loadShortInstalments(
    loans.map((loan) => loan.id),
    today,
  );
  for (const loan of loans) {
    const lines = markShort(
      loan.instalments.map((instalment) => ({
        number: instalment.number,
        dueDate: instalment.dueDate.toISOString().slice(0, 10),
        expectedPaise: decimalToPaise(instalment.expectedAmount),
        receivedPaise: decimalToPaise(instalment.amountReceived),
        penaltyPaise: decimalToPaise(instalment.penalty),
      })),
      short.get(loan.id),
    );
    const item = collectionItem(lines, today);
    if (!item) continue;
    rows.push({
      loanId: loan.id,
      loanCode: loan.code,
      customerId: loan.customer.id,
      customerName: loan.customer.name,
      customerCode: loan.customer.code,
      mobile: loan.customer.mobile,
      area: loan.customer.area,
      landmark: loan.customer.landmark,
      progress: instalmentProgress(
        lines,
        loan.instalments.map((instalment) => instalment.supersededAt !== null),
      ),
      ...item,
    });
  }

  const count = (bucket: CollectionBucket) => rows.filter((row) => row.bucket === bucket).length;
  const areas = [...new Set(rows.map((row) => row.area))].sort((a, b) => a.localeCompare(b));

  const q = readParam(raw, "q");
  const show = oneOf(readParam(raw, "show"), ["OVERDUE", "DUE_TODAY", "UPCOMING"] as const);
  const area = readParam(raw, "area");
  const needle = q.toLowerCase();
  const matching = rows
    .filter((row) => {
      if (show && row.bucket !== show) return false;
      if (area && row.area !== area) return false;
      if (!needle) return true;
      return [row.customerName, row.customerCode, row.mobile, row.loanCode, row.area]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .sort(
      (a, b) =>
        bucketOrder[a.bucket] - bucketOrder[b.bucket] ||
        b.daysOverdue - a.daysOverdue ||
        (a.nextDueDate ?? "").localeCompare(b.nextDueDate ?? "") ||
        a.loanId.localeCompare(b.loanId),
    );
  const page = clampPage(readParam(raw, "page"), matching.length);

  return (
    <CollectionsView
      key={company.slug}
      rows={sliceOfPage(matching, page)}
      total={matching.length}
      all={rows.length}
      counts={{
        OVERDUE: count("OVERDUE"),
        DUE_TODAY: count("DUE_TODAY"),
        UPCOMING: count("UPCOMING"),
      }}
      collectNowPaise={rows.reduce((sum, row) => sum + row.collectNowPaise, 0)}
      areas={areas}
      params={{ company: company.slug, q, show, area, page: String(page) }}
    />
  );
}
