import { customerAccessWhere } from "@/lib/access";
import type { AppSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { addDays } from "@/lib/loans/collections";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";

/** One unpaid instalment falling due from today onwards. */
export type ScheduleRow = {
  companySlug: string;
  dueDate: string;
  amountPaise: number;
  loanId: string;
  loanCode: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  mobile: string;
  area: string;
  instalmentNumber: number;
};

/** How far ahead the "upcoming by date" pages look. */
export const UPCOMING_MAX_DAYS = 60;

/**
 * Every unpaid instalment falling due from today for the next `days` days, for the customers the
 * signed-in user may see (an Owner: all; an Agent: only the customers assigned to them).
 * Only companies where the user may use the Collections list are included.
 */
export async function loadUpcoming(
  session: AppSession,
  days: number = UPCOMING_MAX_DAYS,
): Promise<ScheduleRow[]> {
  const allowedIds = session.companies
    .filter((company) => company.permissions.useCollections)
    .map((company) => company.id);
  if (allowedIds.length === 0) return [];

  const companies = await db.company.findMany({
    where: { id: { in: allowedIds } },
    select: { id: true, slug: true, timezone: true },
  });
  const loans = await db.cashLoan.findMany({
    where: {
      companyId: { in: allowedIds },
      status: { in: ["ACTIVE", "OVERDUE"] },
      customer: customerAccessWhere(session),
    },
    include: {
      customer: { select: { id: true, name: true, code: true, mobile: true, area: true } },
      instalments: {
        select: {
          number: true,
          dueDate: true,
          expectedAmount: true,
          amountReceived: true,
          penalty: true,
        },
      },
    },
  });

  const rows: ScheduleRow[] = [];
  for (const loan of loans) {
    const company = companies.find((item) => item.id === loan.companyId);
    if (!company) continue;
    const today = todayIn(company.timezone);
    const last = addDays(today, days);
    for (const instalment of loan.instalments) {
      const dueDate = instalment.dueDate.toISOString().slice(0, 10);
      const amountPaise = Math.max(
        0,
        decimalToPaise(instalment.expectedAmount) +
          decimalToPaise(instalment.penalty) -
          decimalToPaise(instalment.amountReceived),
      );
      if (amountPaise === 0 || dueDate < today || dueDate > last) continue;
      rows.push({
        companySlug: company.slug,
        dueDate,
        amountPaise,
        loanId: loan.id,
        loanCode: loan.code,
        customerId: loan.customer.id,
        customerName: loan.customer.name,
        customerCode: loan.customer.code,
        mobile: loan.customer.mobile,
        area: loan.customer.area,
        instalmentNumber: instalment.number,
      });
    }
  }
  return rows;
}
