// One page of the Cash loans or Appliance finance list. Server only.

import type { Prisma } from "@/generated/prisma/client";
import type { LoanRow } from "@/components/loans-view";
import { db } from "@/lib/db";
import { clampPage, LIST_PAGE_SIZE, sliceOfPage } from "@/lib/lists";
import { displayStatus, loanStatusLabels, type LoanStatus } from "@/lib/loans/status";
import { loadShortInstalments } from "@/lib/loans/reducing-sync";
import {
  instalmentProgress,
  markShort,
  summarise,
  todayIn,
  withoutDues,
} from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";

const instalmentFields = {
  number: true,
  dueDate: true,
  expectedAmount: true,
  amountReceived: true,
  penalty: true,
  supersededAt: true,
} satisfies Prisma.LoanInstalmentSelect;

type Instalments = Prisma.LoanInstalmentGetPayload<{ select: typeof instalmentFields }>[];

const linesOf = (instalments: Instalments) =>
  instalments.map((item) => ({
    number: item.number,
    dueDate: item.dueDate.toISOString().slice(0, 10),
    expectedPaise: decimalToPaise(item.expectedAmount),
    receivedPaise: decimalToPaise(item.amountReceived),
    penaltyPaise: decimalToPaise(item.penalty),
  }));

export type LoanListPage = { rows: LoanRow[]; total: number; all: number; page: number };

export async function loadLoanList(input: {
  company: { id: string; slug: string };
  kind: "CASH" | "APPLIANCE";
  search: string;
  /** "" for every status. */
  status: LoanStatus | "";
  page: string;
}): Promise<LoanListPage> {
  const company = await db.company.findUniqueOrThrow({
    where: { id: input.company.id },
    select: { timezone: true },
  });
  const today = todayIn(company.timezone);
  const base: Prisma.CashLoanWhereInput = { companyId: input.company.id, kind: input.kind };
  const text = input.search;
  const where: Prisma.CashLoanWhereInput = text
    ? {
        AND: [
          base,
          {
            OR: [
              { code: { contains: text } },
              { applianceName: { contains: text } },
              { customer: { name: { contains: text } } },
              { customer: { code: { contains: text } } },
            ],
          },
        ],
      }
    : base;
  const orderBy: Prisma.CashLoanOrderByWithRelationInput[] = [
    { createdAt: "desc" },
    { id: "desc" },
  ];

  let total: number;
  let page: number;
  let ids: string[];
  if (input.status === "") {
    total = await db.cashLoan.count({ where });
    page = clampPage(input.page, total);
    const found = await db.cashLoan.findMany({
      where,
      orderBy,
      skip: (page - 1) * LIST_PAGE_SIZE,
      take: LIST_PAGE_SIZE,
      select: { id: true },
    });
    ids = found.map((loan) => loan.id);
  } else {
    // The status shown is partly worked out from the schedule (Overdue, Completed), so the loans
    // that could show it are checked first, with only the figures needed for that.
    const candidates = await db.cashLoan.findMany({
      where: { AND: [where, { status: { in: [...new Set([input.status, "ACTIVE" as const])] } }] },
      orderBy,
      select: {
        id: true,
        status: true,
        restructuredAt: true,
        instalments: { select: instalmentFields },
      },
    });
    const matching = candidates.filter(
      (loan) =>
        displayStatus(
          loan.status,
          summarise(linesOf(loan.instalments), today),
          loan.restructuredAt !== null,
        ) === input.status,
    );
    total = matching.length;
    page = clampPage(input.page, total);
    ids = sliceOfPage(matching, page).map((loan) => loan.id);
  }

  const [loans, all] = await Promise.all([
    db.cashLoan.findMany({
      where: { id: { in: ids }, companyId: input.company.id },
      orderBy,
      include: {
        customer: { select: { name: true, code: true } },
        instalments: { select: instalmentFields },
      },
    }),
    db.cashLoan.count({ where: base }),
  ]);

  const short = await loadShortInstalments(ids, today);
  const rows: LoanRow[] = loans.map((loan) => {
    const lines = markShort(linesOf(loan.instalments), short.get(loan.id));
    const worked = summarise(lines, today);
    const summary = loan.status === "SETTLED" ? withoutDues(worked) : worked;
    const status = displayStatus(loan.status, summary, loan.restructuredAt !== null);
    return {
      id: loan.id,
      companySlug: input.company.slug,
      code: loan.code,
      customerName: loan.customer.name,
      customerCode: loan.customer.code,
      applianceName: loan.applianceName,
      disbursementDate: loan.disbursementDate.toISOString().slice(0, 10),
      principalPaise: decimalToPaise(loan.principal),
      totalPayablePaise: decimalToPaise(loan.totalPayable),
      outstandingPaise: summary.outstandingPaise,
      // A written-off amount is no longer being collected, so it is not shown as overdue.
      overduePaise: loan.status === "WRITTEN_OFF" ? 0 : summary.overduePaise,
      daysOverdue: loan.status === "WRITTEN_OFF" ? 0 : summary.daysOverdue,
      progress: instalmentProgress(
        lines,
        loan.instalments.map((item) => item.supersededAt !== null),
      ),
      nextDueDate: summary.nextDueDate,
      status,
    };
  });

  return { rows, total, all, page };
}

/** The status filter values the lists accept. */
export const loanStatusValues = Object.keys(loanStatusLabels) as LoanStatus[];
