import type { Metadata } from "next";
import { DashboardPage } from "@/components/dashboard-page";
import type { CompanyStats } from "@/components/dashboard-view";
import { customerAccessWhereIn } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";
import { owedBreakdown } from "@/lib/loans/breakdown";
import { addDays, collectionItem, LONG_OVERDUE_DAYS } from "@/lib/loans/collections";
import { currentTerms } from "@/lib/loans/terms";
import { balanceOf, summarise, todayIn } from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";
import { methodLabels } from "@/lib/payments/methods";
import { formatDateTime, localToUtc, nowLocalIn } from "@/lib/time";

export const metadata: Metadata = { title: "Dashboard" };

// Numbers come from the database, so read them fresh on every visit.
export const dynamic = "force-dynamic";

function greetingFor(zone: string): string {
  const hour = Number(nowLocalIn(zone).slice(11, 13));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function Home() {
  // The layout also checks, but pages render independently of it, so check here before reading data.
  const session = await requireSession();
  // Penalties are brought up to date once a day, so the amounts below are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const timezones = new Map(
    (
      await db.company.findMany({
        where: { id: { in: session.companies.map((company) => company.id) } },
        select: { id: true, timezone: true },
      })
    ).map((company) => [company.id, company.timezone]),
  );

  const entries = await Promise.all(
    session.companies.map(async (company): Promise<[string, CompanyStats]> => {
      const zone = timezones.get(company.id) ?? "Asia/Kolkata";
      const isOwner = company.role === "OWNER";
      // An Owner sees the whole company; an Agent only the customers assigned to them.
      const customerScope = customerAccessWhereIn(session, company.id);

      const [total, newThisMonth, payments] = await Promise.all([
        db.customer.count({ where: customerScope }),
        db.customer.count({
          where: { AND: [customerScope, { createdAt: { gte: startOfMonth } }] },
        }),
        db.payment.findMany({
          // Recent payments are only read for people who may see payment history.
          where: company.permissions.viewPayments
            ? { customer: customerScope, isOpening: false }
            : { id: { in: [] } },
          orderBy: { paidAt: "desc" },
          take: 6,
          include: { customer: { select: { name: true } } },
        }),
      ]);

      const today = todayIn(zone);
      const openLoans = await db.cashLoan.findMany({
        where: {
          companyId: company.id,
          status: { in: ["ACTIVE", "OVERDUE"] },
          customer: customerScope,
        },
        select: {
          code: true,
          kind: true,
          id: true,
          customerId: true,
          frequency: true,
          instalmentAmount: true,
          payDay1: true,
          payDay2: true,
          topUps: { select: { instalmentAmount: true, createdAt: true } },
          restructures: {
            select: {
              fromInstalment: true,
              instalmentAmount: true,
              frequency: true,
              payDay1: true,
              payDay2: true,
              createdAt: true,
            },
          },
          customer: { select: { name: true, collectionDay: true } },
          instalments: {
            select: {
              dueDate: true,
              expectedAmount: true,
              amountReceived: true,
              penalty: true,
              principalDue: true,
              principalPaid: true,
              interestDue: true,
              interestPaid: true,
              penaltyPaid: true,
            },
          },
        },
      });

      let expectedTodayPaise = 0;
      // How each loan was last paid (cash, bank or online), to filter the "Collection by day" list.
      const lastMethod = new Map<string, "CASH" | "BANK" | "ONLINE">();
      const recent = await db.payment.findMany({
        where: {
          companyId: company.id,
          status: "CONFIRMED",
          isOpening: false,
          customer: customerScope,
        },
        orderBy: { paidAt: "desc" },
        select: { cashLoanId: true, method: true },
      });
      for (const payment of recent) {
        if (lastMethod.has(payment.cashLoanId)) continue;
        lastMethod.set(
          payment.cashLoanId,
          payment.method === "ONLINE" ? "ONLINE" : payment.method === "CASH" ? "CASH" : "BANK",
        );
      }
      const byDay: NonNullable<CompanyStats["loans"]>["byDay"] = [];
      let activeLoans = 0;
      let activeAppliance = 0;
      let outstandingPaise = 0;
      let overduePaise = 0;
      let needsCollection = 0;
      let longOverdueAccounts = 0;
      let longOverduePaise = 0;
      const owed = { principalPaise: 0, interestPaise: 0, penaltyPaise: 0 };
      let overdueAccounts = 0;
      const overdueCustomers = new Set<string>();
      const attention: NonNullable<CompanyStats["loans"]>["attention"] = [];
      for (const loan of openLoans) {
        const lines = loan.instalments.map((item, index) => ({
          number: index + 1,
          dueDate: item.dueDate.toISOString().slice(0, 10),
          expectedPaise: decimalToPaise(item.expectedAmount),
          receivedPaise: decimalToPaise(item.amountReceived),
          penaltyPaise: decimalToPaise(item.penalty),
        }));
        const summary = summarise(lines, today);
        const split = owedBreakdown(
          loan.instalments.map((item) => ({
            principalDuePaise: decimalToPaise(item.principalDue),
            principalPaidPaise: decimalToPaise(item.principalPaid),
            interestDuePaise: decimalToPaise(item.interestDue),
            interestPaidPaise: decimalToPaise(item.interestPaid),
            penaltyPaise: decimalToPaise(item.penalty),
            penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
          })),
        );
        owed.principalPaise += split.principalPaise;
        owed.interestPaise += split.interestPaise;
        owed.penaltyPaise += split.penaltyPaise;
        if (summary.overduePaise > 0 && summary.daysOverdue >= LONG_OVERDUE_DAYS) {
          longOverdueAccounts++;
          longOverduePaise += summary.overduePaise;
        }
        for (const line of lines) {
          if (line.dueDate === today) expectedTodayPaise += balanceOf(line);
        }
        // One row per loan and weekday: what is overdue on that weekday, and the next one to come.
        const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
        const perDay = new Map<number, { pastPaise: number; futurePaise: number }>();
        const cycle = currentTerms(loan).frequency;
        const pinnedDay =
          cycle === "WEEKLY" || cycle === "FORTNIGHTLY" ? loan.customer.collectionDay : null;
        let nextTaken = false;
        for (const line of lines) {
          const balance = balanceOf(line);
          if (balance === 0) continue;
          // A weekly or fortnightly customer with a set collection day is shown on that day.
          const weekday = pinnedDay !== null ? pinnedDay : dayOf(line.dueDate);
          const entry = perDay.get(weekday) ?? { pastPaise: 0, futurePaise: 0 };
          if (line.dueDate < today) entry.pastPaise += balance;
          else if (!nextTaken) {
            entry.futurePaise += balance;
            nextTaken = true;
          } else continue;
          perDay.set(weekday, entry);
        }
        for (const [weekday, entry] of perDay) {
          byDay.push({
            customerId: loan.customerId,
            customerName: loan.customer.name,
            loanCode: loan.code,
            weekday,
            pastPaise: entry.pastPaise,
            futurePaise: entry.futurePaise,
            method: lastMethod.get(loan.id) ?? "CASH",
          });
        }
        const chase = collectionItem(lines, today);
        if (chase && chase.bucket !== "UPCOMING") needsCollection++;
        if (summary.outstandingPaise > 0) {
          if (loan.kind === "APPLIANCE") activeAppliance++;
          else activeLoans++;
        }
        outstandingPaise += summary.outstandingPaise;
        overduePaise += summary.overduePaise;
        if (summary.overduePaise > 0) {
          overdueAccounts++;
          overdueCustomers.add(loan.customerId);
          attention.push({
            customerId: loan.customerId,
            customerName: loan.customer.name,
            loanCode: loan.code,
            overduePaise: summary.overduePaise,
            daysOverdue: summary.daysOverdue,
          });
        }
      }
      attention.sort((a, b) => b.daysOverdue - a.daysOverdue || b.overduePaise - a.overduePaise);

      // "Today" is the company's own calendar day, not the server's. An Agent's figure is the
      // payments they entered; an Owner's is everything received.
      const dayStart = localToUtc(`${today}T00:00`, zone) ?? new Date();
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
      const collectedToday = await db.payment.aggregate({
        where: {
          companyId: company.id,
          status: "CONFIRMED",
          paidAt: { gte: dayStart, lt: dayEnd },
          isOpening: false,
          customer: customerScope,
          ...(isOwner ? {} : { enteredById: session.userId }),
        },
        _sum: { amount: true },
        _count: { _all: true },
      });

      // Money received on each of the last 30 days (company calendar days), for the chart.
      // Same scope as "today": everything for an Owner, the agent's own entries for an Agent.
      const firstDay = addDays(today, -29);
      const since = localToUtc(`${firstDay}T00:00`, zone) ?? dayStart;
      const received = await db.payment.findMany({
        where: {
          companyId: company.id,
          status: "CONFIRMED",
          paidAt: { gte: since },
          isOpening: false,
          customer: customerScope,
          ...(isOwner ? {} : { enteredById: session.userId }),
        },
        select: { paidAt: true, amount: true },
      });
      const perDay = new Map<string, number>();
      for (const payment of received) {
        const day = nowLocalIn(zone, payment.paidAt).slice(0, 10);
        perDay.set(day, (perDay.get(day) ?? 0) + decimalToPaise(payment.amount));
      }
      const daily = Array.from({ length: 30 }, (_, index) => {
        const date = addDays(firstDay, index);
        return { date, paise: perDay.get(date) ?? 0 };
      });

      return [
        company.slug,
        {
          greeting: greetingFor(zone),
          dateText: new Intl.DateTimeFormat("en-GB", {
            timeZone: zone,
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(new Date()),
          customers: { total, newThisMonth },
          daily,
          messages: isOwner
            ? await db.messageTemplate.findMany({
                where: { companyId: company.id },
                orderBy: { createdAt: "asc" },
                select: { id: true, title: true, body: true },
              })
            : [],
          loans: {
            collectedTodayPaise: decimalToPaise(collectedToday._sum.amount ?? 0),
            collectedTodayCount: collectedToday._count._all,
            expectedTodayPaise,
            todayWeekday: new Date(`${today}T00:00:00Z`).getUTCDay(),
            byDay,
            activeLoans,
            activeAppliance,
            outstandingPaise,
            overduePaise,
            overdueCustomers: overdueCustomers.size,
            overdueAccounts,
            needsCollection,
            principalPaise: owed.principalPaise,
            interestPaise: owed.interestPaise,
            penaltyPaise: owed.penaltyPaise,
            longOverdueAccounts,
            longOverduePaise,
            // Cheques, bank transfers and online payments the Owner has still to confirm.
            pendingActions: isOwner
              ? await db.payment.count({ where: { companyId: company.id, status: "PENDING" } })
              : 0,
            attention: attention.slice(0, 5),
          },
          recentPayments: payments.map((payment) => ({
            id: payment.id,
            receiptNumber: payment.receiptNumber,
            customerName: payment.customer.name,
            amountPaise: decimalToPaise(payment.amount),
            methodLabel: methodLabels[payment.method],
            whenText: formatDateTime(payment.paidAt, zone),
            state:
              payment.status === "CONFIRMED"
                ? "received"
                : payment.status === "PENDING"
                  ? "pending"
                  : "reversed",
          })),
        },
      ];
    }),
  );

  return (
    <DashboardPage
      stats={Object.fromEntries(entries)}
      username={session.username}
      displayName={session.name}
    />
  );
}
