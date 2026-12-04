// Works the reports out from the database. Each report returns a ReportDoc (see types.ts) that the screen,
// the Excel file and the PDF all use. Access is decided here, from the signed-in user, never from the
// request: the Owner of a company runs every report of it; an Agent may only produce the statement of a
// customer assigned to them, and only if they may see payment history.

import { customerAccessWhere } from "@/lib/access";
import type { AppSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { addDays } from "@/lib/loans/collections";
import { displayStatus, loanStatusLabels, type LoanStatus } from "@/lib/loans/status";
import { loadShortInstalments } from "@/lib/loans/reducing-sync";
import { settledRows } from "@/lib/loans/settlement";
import {
  balanceOf,
  formatDate,
  stateOf,
  summarise,
  todayIn,
  type InstalmentLine,
  markShort,
} from "@/lib/loans/summary";
import { decimalToPaise, formatPaise } from "@/lib/money";
import { methodLabels, type PaymentMethod } from "@/lib/payments/methods";
import { paymentStatusLabels } from "@/lib/payments/status";
import { groupCollections, type CollectionInput } from "@/lib/reports/collections";
import {
  collectionGroupLabels,
  type CellValue,
  type CollectionGroup,
  type ReportColumn,
  type ReportDoc,
  type ReportParams,
  type ReportTable,
} from "@/lib/reports/types";
import { localToUtc } from "@/lib/time";

/** A safety limit: a report never returns more rows than this. */
export const MAX_REPORT_ROWS = 5000;

type Result = { ok: true; doc: ReportDoc } | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });

const kindLabel = (kind: "CASH" | "APPLIANCE") =>
  kind === "APPLIANCE" ? "Appliance" : "Cash loan";

const isIso = (value: string | undefined): value is string =>
  value !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The calendar day a moment falls on in a time zone. */
function dateIn(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
}

function dateRange(params: ReportParams, timeZone: string) {
  const from = isIso(params.from) ? params.from : undefined;
  const to = isIso(params.to) ? params.to : undefined;
  const fromUtc = from ? localToUtc(`${from}T00:00`, timeZone) : null;
  const toUtc = to ? localToUtc(`${addDays(to, 1)}T00:00`, timeZone) : null;
  const text =
    from && to
      ? `From ${formatDate(from)} to ${formatDate(to)}`
      : from
        ? `From ${formatDate(from)}`
        : to
          ? `Up to ${formatDate(to)}`
          : null;
  return { from, to, fromUtc, toUtc, text };
}

const col = (key: string, label: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({
  key,
  label,
  kind,
});

function lines(
  instalments: {
    number: number;
    dueDate: Date;
    expectedAmount: { toString(): string };
    amountReceived: { toString(): string };
    penalty: { toString(): string };
  }[],
): InstalmentLine[] {
  return instalments.map((item) => ({
    number: item.number,
    dueDate: item.dueDate.toISOString().slice(0, 10),
    expectedPaise: decimalToPaise(item.expectedAmount),
    receivedPaise: decimalToPaise(item.amountReceived),
    penaltyPaise: decimalToPaise(item.penalty),
  }));
}

function sum(rows: Record<string, CellValue>[], key: string): number {
  return rows.reduce(
    (total, row) => total + (typeof row[key] === "number" ? (row[key] as number) : 0),
    0,
  );
}

// ---------------------------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------------------------

export async function buildReport(session: AppSession, params: ReportParams): Promise<Result> {
  if (params.report === "statement") return statement(session, params);

  const member = session.companies.find((item) => item.slug === params.company);
  if (!member) return fail("Choose a company.");
  if (member.role !== "OWNER") return fail("Only the Owner of this company can run reports.");
  const company = await db.company.findUnique({
    where: { id: member.id },
    select: { id: true, name: true, timezone: true },
  });
  if (!company) return fail("Company not found.");

  const base = {
    companyName: company.name,
    generatedOn: formatDate(todayIn(company.timezone)),
  };

  switch (params.report) {
    case "receivables":
      return receivables(company, base);
    case "collections":
      return collections(company, base, params);
    case "loans":
      return loansReport(company, base, params, false);
    case "appliance":
      return loansReport(company, base, params, true);
    case "customers":
      return customersReport(company, base, params);
    case "payments":
      return paymentsReport(company, base, params);
  }
}

type Company = { id: string; name: string; timezone: string };
type Base = { companyName: string; generatedOn: string };

// ---------------------------------------------------------------------------------------------
// Financial: receivables
// ---------------------------------------------------------------------------------------------

async function receivables(company: Company, base: Base): Promise<Result> {
  const [loans, payments] = await Promise.all([
    db.cashLoan.findMany({
      where: { companyId: company.id, status: { in: ["ACTIVE", "OVERDUE"] } },
      select: {
        kind: true,
        instalments: {
          select: {
            principalDue: true,
            principalPaid: true,
            interestDue: true,
            interestPaid: true,
            penalty: true,
            penaltyPaid: true,
          },
        },
      },
    }),
    db.payment.findMany({
      where: { companyId: company.id, status: "CONFIRMED", isOpening: false },
      select: { amount: true, loan: { select: { kind: true } } },
    }),
  ]);

  const figures = {
    CASH: { accounts: 0, principal: 0, interest: 0, penalty: 0, collected: 0 },
    APPLIANCE: { accounts: 0, principal: 0, interest: 0, penalty: 0, collected: 0 },
  };
  for (const loan of loans) {
    const f = figures[loan.kind];
    let open = 0;
    for (const item of loan.instalments) {
      const principal = Math.max(
        0,
        decimalToPaise(item.principalDue) - decimalToPaise(item.principalPaid),
      );
      const interest = Math.max(
        0,
        decimalToPaise(item.interestDue) - decimalToPaise(item.interestPaid),
      );
      const penalty = Math.max(0, decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid));
      f.principal += principal;
      f.interest += interest;
      f.penalty += penalty;
      open += principal + interest + penalty;
    }
    if (open > 0) f.accounts += 1;
  }
  for (const payment of payments)
    figures[payment.loan.kind].collected += decimalToPaise(payment.amount);

  const rows: Record<string, CellValue>[] = (["CASH", "APPLIANCE"] as const).map((kind) => {
    const f = figures[kind];
    return {
      type: kind === "CASH" ? "Cash loans" : "Appliance financing",
      accounts: f.accounts,
      principal: f.principal,
      interest: f.interest,
      penalty: f.penalty,
      receivable: f.principal + f.interest + f.penalty,
      collected: f.collected,
    };
  });
  const totals: Record<string, CellValue> = {
    type: "Total",
    accounts: sum(rows, "accounts"),
    principal: sum(rows, "principal"),
    interest: sum(rows, "interest"),
    penalty: sum(rows, "penalty"),
    receivable: sum(rows, "receivable"),
    collected: sum(rows, "collected"),
  };

  return {
    ok: true,
    doc: {
      ...base,
      title: "Receivables summary",
      filters: ["Open accounts as of today (written-off and closed accounts are not counted)"],
      summary: [
        { label: "Total receivables", value: formatPaise(totals.receivable as number) },
        { label: "Principal outstanding", value: formatPaise(totals.principal as number) },
        { label: "Interest outstanding", value: formatPaise(totals.interest as number) },
        ...((totals.penalty as number) > 0
          ? [{ label: "Penalty outstanding", value: formatPaise(totals.penalty as number) }]
          : []),
        { label: "Total collections", value: formatPaise(totals.collected as number) },
      ],
      tables: [
        withoutEmptyPenalty({
          columns: [
            col("type", "Account type"),
            col("accounts", "Open accounts", "int"),
            col("principal", "Principal outstanding", "money"),
            col("interest", "Interest outstanding", "money"),
            col("penalty", "Penalty outstanding", "money"),
            col("receivable", "Total receivable", "money"),
            col("collected", "Collected so far", "money"),
          ],
          rows,
          totals,
        }),
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Collection
// ---------------------------------------------------------------------------------------------

async function collections(company: Company, base: Base, params: ReportParams): Promise<Result> {
  const range = dateRange(params, company.timezone);
  const by: CollectionGroup = params.groupBy ?? "day";

  const payments = await db.payment.findMany({
    where: {
      companyId: company.id,
      status: "CONFIRMED",
      isOpening: false,
      ...(range.fromUtc || range.toUtc
        ? {
            paidAt: {
              ...(range.fromUtc ? { gte: range.fromUtc } : {}),
              ...(range.toUtc ? { lt: range.toUtc } : {}),
            },
          }
        : {}),
      ...(params.method ? { method: params.method } : {}),
      ...(params.agentId ? { collectedById: params.agentId } : {}),
      ...(params.kind ? { loan: { kind: params.kind } } : {}),
      ...(params.area ? { customer: { area: params.area } } : {}),
    },
    orderBy: { paidAt: "asc" },
    take: MAX_REPORT_ROWS + 1,
    select: {
      paidAt: true,
      amount: true,
      method: true,
      collectedBy: { select: { name: true } },
      customer: { select: { area: true } },
      loan: { select: { kind: true } },
    },
  });
  const truncated = payments.length > MAX_REPORT_ROWS;
  const used = truncated ? payments.slice(0, MAX_REPORT_ROWS) : payments;

  const input: CollectionInput[] = used.map((payment) => ({
    paidOn: dateIn(payment.paidAt, company.timezone),
    amountPaise: decimalToPaise(payment.amount),
    agentName: payment.collectedBy.name,
    area: payment.customer.area,
    method: payment.method as PaymentMethod,
    kind: payment.loan.kind,
  }));
  const grouped = groupCollections(input, by);
  const rows: Record<string, CellValue>[] = grouped.map((row) => ({
    group: row.group,
    receipts: row.receipts,
    amount: row.amountPaise,
  }));
  const totalPaise = sum(rows, "amount");
  const receipts = sum(rows, "receipts");

  const filters = [`Grouped by: ${collectionGroupLabels[by]}`];
  if (range.text) filters.push(range.text);
  if (params.kind) filters.push(`Account type: ${kindLabel(params.kind)}`);
  if (params.method) filters.push(`Payment method: ${methodLabels[params.method]}`);
  if (params.area) filters.push(`Town / area: ${params.area}`);
  if (params.agentId) {
    const agent = await db.user.findUnique({
      where: { id: params.agentId },
      select: { name: true },
    });
    if (agent) filters.push(`Collector: ${agent.name}`);
  }

  return {
    ok: true,
    doc: {
      ...base,
      title: "Collections",
      filters,
      summary: [
        { label: "Total collected", value: formatPaise(totalPaise) },
        { label: "Receipts", value: String(receipts) },
      ],
      tables: [
        {
          columns: [
            col("group", collectionGroupLabels[by].replace(/ \(.*\)/, "")),
            col("receipts", "Receipts", "int"),
            col("amount", "Amount collected", "money"),
          ],
          rows,
          totals: { group: "Total", receipts, amount: totalPaise },
        },
      ],
      truncated,
    },
  };
}

/** A table's penalty column is left out when no row has any penalty. */
function withoutEmptyPenalty(table: ReportTable): ReportTable {
  if (table.rows.some((row) => Number(row.penalty ?? 0) !== 0)) return table;
  return { ...table, columns: table.columns.filter((column) => column.key !== "penalty") };
}

// ---------------------------------------------------------------------------------------------
// Loans and appliance accounts
// ---------------------------------------------------------------------------------------------

async function loansReport(
  company: Company,
  base: Base,
  params: ReportParams,
  applianceOnly: boolean,
): Promise<Result> {
  const range = dateRange(params, company.timezone);
  const today = todayIn(company.timezone);
  const kind = applianceOnly ? ("APPLIANCE" as const) : params.kind;

  const loans = await db.cashLoan.findMany({
    where: {
      companyId: company.id,
      ...(kind ? { kind } : {}),
      ...(range.from || range.to
        ? {
            disbursementDate: {
              ...(range.from ? { gte: new Date(`${range.from}T00:00:00.000Z`) } : {}),
              ...(range.to ? { lte: new Date(`${range.to}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ disbursementDate: "desc" }, { createdAt: "desc" }],
    take: MAX_REPORT_ROWS + 1,
    include: {
      customer: { select: { name: true, code: true } },
      settlementOf: { select: { oldLoan: { select: { code: true } } } },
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
  const truncated = loans.length > MAX_REPORT_ROWS;

  const wanted = params.status && params.status !== "ALL" ? (params.status as LoanStatus) : null;
  const rows: Record<string, CellValue>[] = [];
  for (const loan of truncated ? loans.slice(0, MAX_REPORT_ROWS) : loans) {
    const summary = summarise(lines(loan.instalments), today);
    const status = displayStatus(loan.status, summary, loan.restructuredAt !== null);
    if (wanted && status !== wanted) continue;
    const open = loan.status === "ACTIVE" || loan.status === "OVERDUE";
    const common = {
      code: loan.code,
      customer: `${loan.customer.name} (${loan.customer.code})`,
      date: loan.disbursementDate.toISOString().slice(0, 10),
      total: decimalToPaise(loan.totalPayable),
      received: summary.totalReceivedPaise,
      outstanding: open ? summary.outstandingPaise : 0,
      overdue: open ? summary.overduePaise : 0,
      daysOverdue: open ? summary.daysOverdue : 0,
      status: loanStatusLabels[status],
    };
    rows.push(
      applianceOnly
        ? {
            ...common,
            // What was sold: name, then category and serial number, then the delivery date.
            appliance: [
              loan.applianceName ?? "",
              [loan.applianceCategory, loan.serialNumber].filter(Boolean).join(" | "),
              loan.deliveryDate
                ? `Delivered ${formatDate(loan.deliveryDate.toISOString().slice(0, 10))}`
                : "Not delivered yet",
            ]
              .filter(Boolean)
              .join("\n"),
            sale: loan.salePrice ? decimalToPaise(loan.salePrice) : 0,
            down: loan.downPayment ? decimalToPaise(loan.downPayment) : 0,
            amount: decimalToPaise(loan.principal),
            charge: decimalToPaise(loan.interestAmount),
          }
        : {
            ...common,
            // No money was given for a settlement loan, so it adds nothing to the amount column.
            type: loan.settlementOf
              ? `Settlement of ${loan.settlementOf.oldLoan.code}`
              : kindLabel(loan.kind),
            amount: loan.settlementOf ? 0 : decimalToPaise(loan.principal),
          },
    );
  }

  const columns: ReportColumn[] = applianceOnly
    ? [
        col("code", "Account"),
        col("customer", "Customer"),
        col("appliance", "Appliance"),
        col("date", "Sold on", "date"),
        col("sale", "Sale price", "money"),
        col("down", "Down payment", "money"),
        col("amount", "Amount financed", "money"),
        col("charge", "Finance charge", "money"),
        col("outstanding", "Outstanding", "money"),
        col("status", "Status"),
      ]
    : [
        col("code", "Account"),
        col("type", "Type"),
        col("customer", "Customer"),
        col("date", "Date", "date"),
        col("amount", "Amount", "money"),
        col("total", "Total payable", "money"),
        col("received", "Received", "money"),
        col("outstanding", "Outstanding", "money"),
        col("overdue", "Overdue", "money"),
        col("daysOverdue", "Days overdue", "int"),
        col("status", "Status"),
      ];
  const totals: Record<string, CellValue> = { code: "Total" };
  for (const column of columns) {
    if (column.kind === "money") totals[column.key] = sum(rows, column.key);
  }

  const filters: string[] = [];
  if (range.text)
    filters.push(`${applianceOnly ? "Sold" : "Disbursed"}: ${range.text.toLowerCase()}`);
  if (wanted) filters.push(`Status: ${loanStatusLabels[wanted]}`);
  if (!applianceOnly && params.kind) filters.push(`Account type: ${kindLabel(params.kind)}`);

  return {
    ok: true,
    doc: {
      ...base,
      title: applianceOnly ? "Appliance sales and balances" : "Loans and appliance accounts",
      filters,
      summary: [
        { label: applianceOnly ? "Appliance accounts" : "Accounts", value: String(rows.length) },
        {
          label: applianceOnly ? "Total financed" : "Total amount",
          value: formatPaise(sum(rows, "amount")),
        },
        { label: "Total outstanding", value: formatPaise(sum(rows, "outstanding")) },
      ],
      tables: [{ columns, rows, totals }],
      truncated,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------------------------

async function customersReport(
  company: Company,
  base: Base,
  params: ReportParams,
): Promise<Result> {
  const today = todayIn(company.timezone);
  const customers = await db.customer.findMany({
    where: {
      companyId: company.id,
      ...(params.area ? { area: params.area } : {}),
      cashLoans: { some: {} },
    },
    orderBy: { name: "asc" },
    take: MAX_REPORT_ROWS + 1,
    select: {
      code: true,
      name: true,
      mobile: true,
      area: true,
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
            },
          },
        },
      },
    },
  });
  const truncated = customers.length > MAX_REPORT_ROWS;

  const rows: Record<string, CellValue>[] = [];
  for (const customer of truncated ? customers.slice(0, MAX_REPORT_ROWS) : customers) {
    let accounts = 0;
    let outstanding = 0;
    let overdue = 0;
    let days = 0;
    let paid = 0;
    for (const loan of customer.cashLoans) {
      const summary = summarise(lines(loan.instalments), today);
      paid += summary.totalReceivedPaise;
      if (loan.status === "ACTIVE" || loan.status === "OVERDUE") {
        if (summary.outstandingPaise > 0) accounts += 1;
        outstanding += summary.outstandingPaise;
        overdue += summary.overduePaise;
        days = Math.max(days, summary.daysOverdue);
      }
    }
    if (params.overdueOnly && overdue === 0) continue;
    rows.push({
      code: customer.code,
      name: customer.name,
      mobile: customer.mobile,
      area: customer.area,
      accounts,
      outstanding,
      overdue,
      days,
      paid,
    });
  }
  rows.sort(
    (a, b) =>
      (b.overdue as number) - (a.overdue as number) ||
      (b.outstanding as number) - (a.outstanding as number),
  );

  const filters: string[] = [
    params.overdueOnly ? "Overdue customers only" : "All customers with an account",
  ];
  if (params.area) filters.push(`Town / area: ${params.area}`);

  return {
    ok: true,
    doc: {
      ...base,
      title: params.overdueOnly ? "Overdue customers" : "Customer outstanding balances",
      filters,
      summary: [
        { label: "Customers", value: String(rows.length) },
        { label: "Total outstanding", value: formatPaise(sum(rows, "outstanding")) },
        { label: "Total overdue", value: formatPaise(sum(rows, "overdue")) },
      ],
      tables: [
        {
          columns: [
            col("code", "Code"),
            col("name", "Customer"),
            col("mobile", "Mobile"),
            col("area", "Town / area"),
            col("accounts", "Open accounts", "int"),
            col("outstanding", "Outstanding", "money"),
            col("overdue", "Overdue", "money"),
            col("days", "Days overdue", "int"),
            col("paid", "Paid so far", "money"),
          ],
          rows,
          totals: {
            code: "Total",
            outstanding: sum(rows, "outstanding"),
            overdue: sum(rows, "overdue"),
            paid: sum(rows, "paid"),
          },
        },
      ],
      truncated,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Payment history
// ---------------------------------------------------------------------------------------------

async function paymentsReport(company: Company, base: Base, params: ReportParams): Promise<Result> {
  const range = dateRange(params, company.timezone);
  const status =
    params.status && ["PENDING", "CONFIRMED", "REVERSED", "BOUNCED"].includes(params.status)
      ? (params.status as "PENDING" | "CONFIRMED" | "REVERSED" | "BOUNCED")
      : null;

  const payments = await db.payment.findMany({
    where: {
      companyId: company.id,
      ...(status ? { status } : {}),
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(params.method ? { method: params.method } : {}),
      ...(params.agentId ? { collectedById: params.agentId } : {}),
      ...(range.fromUtc || range.toUtc
        ? {
            paidAt: {
              ...(range.fromUtc ? { gte: range.fromUtc } : {}),
              ...(range.toUtc ? { lt: range.toUtc } : {}),
            },
          }
        : {}),
    },
    orderBy: { paidAt: "desc" },
    take: MAX_REPORT_ROWS + 1,
    select: {
      paidAt: true,
      receiptNumber: true,
      amount: true,
      method: true,
      reference: true,
      status: true,
      isOpening: true,
      customer: { select: { name: true, code: true } },
      loan: { select: { code: true } },
      collectedBy: { select: { name: true } },
      enteredBy: { select: { name: true } },
    },
  });
  const truncated = payments.length > MAX_REPORT_ROWS;
  const used = truncated ? payments.slice(0, MAX_REPORT_ROWS) : payments;

  const rows: Record<string, CellValue>[] = used.map((payment) => ({
    date: dateIn(payment.paidAt, company.timezone),
    receipt: payment.receiptNumber,
    customer: `${payment.customer.name} (${payment.customer.code})`,
    account: payment.loan.code,
    method: payment.isOpening
      ? "Paid before this system"
      : methodLabels[payment.method as PaymentMethod],
    reference: payment.reference ?? "",
    amount: decimalToPaise(payment.amount),
    status: paymentStatusLabels[payment.status] ?? payment.status,
    collector: payment.collectedBy.name,
    enteredBy: payment.enteredBy.name,
  }));
  const confirmed = used
    .filter((payment) => payment.status === "CONFIRMED")
    .reduce((total, payment) => total + decimalToPaise(payment.amount), 0);

  const filters: string[] = [];
  if (range.text) filters.push(range.text);
  if (status) filters.push(`Status: ${paymentStatusLabels[status] ?? status}`);
  if (params.method) filters.push(`Payment method: ${methodLabels[params.method]}`);
  let party: ReportDoc["party"];
  if (params.customerId) {
    const chosen = await db.customer.findFirst({
      where: { id: params.customerId, companyId: company.id },
      select: { name: true, code: true, mobile: true },
    });
    if (chosen) {
      party = {
        heading: "Customer",
        name: chosen.name,
        lines: [`Customer code: ${chosen.code}`, `Mobile: ${chosen.mobile}`],
      };
    }
  }

  return {
    ok: true,
    doc: {
      ...base,
      title: "Payment history",
      party,
      fileTag: party?.name,
      filters,
      summary: [
        { label: "Payments listed", value: String(rows.length) },
        { label: "Confirmed amount", value: formatPaise(confirmed) },
      ],
      tables: [
        {
          columns: [
            col("date", "Date", "date"),
            col("receipt", "Receipt"),
            col("customer", "Customer"),
            col("account", "Account"),
            col("method", "Method"),
            col("reference", "Reference"),
            col("amount", "Amount", "money"),
            col("status", "Status"),
            col("collector", "Collected by"),
            col("enteredBy", "Entered by"),
          ],
          rows,
        },
      ],
      truncated,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Customer statement
// ---------------------------------------------------------------------------------------------

async function statement(session: AppSession, params: ReportParams): Promise<Result> {
  if (!params.customerId) return fail("Choose a customer.");
  const customer = await db.customer.findFirst({
    where: { AND: [{ id: params.customerId }, customerAccessWhere(session)] },
    include: {
      company: { select: { name: true, timezone: true } },
      cashLoans: {
        where: params.loanId ? { id: params.loanId } : undefined,
        orderBy: { createdAt: "asc" },
        include: {
          instalments: { orderBy: { number: "asc" } },
          topUps: { orderBy: [{ givenOn: "asc" }, { createdAt: "asc" }] },
        },
      },
    },
  });
  if (!customer) return fail("Customer not found.");
  // One loan of the customer: the statement is that loan alone, with its whole schedule.
  const single = Boolean(params.loanId);
  if (single && customer.cashLoans.length === 0) return fail("Loan not found.");

  const member = session.companies.find((item) => item.id === customer.companyId);
  if (!member) return fail("Customer not found.");
  // The statement lists payments, so an Agent needs the right to see payment history.
  if (member.role !== "OWNER" && !member.permissions.viewPayments) {
    return fail(
      "You do not have permission to see payment history, so you cannot print a statement.",
    );
  }

  const zone = customer.company.timezone;
  const today = todayIn(zone);
  const range = dateRange(params, zone);

  const payments = await db.payment.findMany({
    where: {
      companyId: customer.companyId,
      customerId: customer.id,
      status: "CONFIRMED",
      ...(single ? { cashLoanId: customer.cashLoans[0].id } : {}),
      ...(range.fromUtc || range.toUtc
        ? {
            paidAt: {
              ...(range.fromUtc ? { gte: range.fromUtc } : {}),
              ...(range.toUtc ? { lt: range.toUtc } : {}),
            },
          }
        : {}),
    },
    orderBy: { paidAt: "asc" },
    select: {
      paidAt: true,
      receiptNumber: true,
      amount: true,
      method: true,
      reference: true,
      isOpening: true,
      loan: { select: { code: true } },
    },
  });

  const short = await loadShortInstalments(
    customer.cashLoans.map((loan) => loan.id),
    today,
  );

  // Accounts
  const accountRows: Record<string, CellValue>[] = [];
  const unpaidRows: Record<string, CellValue>[] = [];
  let outstanding = 0;
  let overdue = 0;
  for (const loan of customer.cashLoans) {
    const instalmentLines = markShort(
      lines(loan.instalments.filter((item) => item.supersededAt === null)),
      short.get(loan.id),
    );
    const summary = summarise(instalmentLines, today);
    const status = displayStatus(loan.status, summary, loan.restructuredAt !== null);
    const open = loan.status === "ACTIVE" || loan.status === "OVERDUE";
    const received = loan.instalments.reduce(
      (total, item) => total + decimalToPaise(item.amountReceived),
      0,
    );
    if (open) {
      outstanding += summary.outstandingPaise;
      overdue += summary.overduePaise;
    }
    accountRows.push({
      code: loan.code,
      type: kindLabel(loan.kind),
      what: loan.kind === "APPLIANCE" ? (loan.applianceName ?? "") : "",
      date: loan.disbursementDate.toISOString().slice(0, 10),
      total: decimalToPaise(loan.totalPayable),
      received,
      outstanding: open ? summary.outstandingPaise : 0,
      overdue: open ? summary.overduePaise : 0,
      status: loanStatusLabels[status],
    });
    if (open || single) {
      // A settled loan: no balance, and no interest that was never owed.
      const closedRows =
        loan.status === "SETTLED"
          ? settledRows(
              loan.instalments.map((item) => ({
                number: item.number,
                principalDuePaise: decimalToPaise(item.principalDue),
                interestDuePaise: decimalToPaise(item.interestDue),
                penaltyPaise: decimalToPaise(item.penalty),
                principalPaidPaise: decimalToPaise(item.principalPaid),
                interestPaidPaise: decimalToPaise(item.interestPaid),
                penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
              })),
              loan.kind !== "APPLIANCE" && loan.interestMethod === "REDUCING",
            )
          : null;
      for (const line of instalmentLines) {
        const closed = closedRows?.get(line.number);
        const balance = closed ? 0 : balanceOf(line);
        // A statement of one loan shows every instalment, paid ones too.
        if (balance === 0 && !single) continue;
        unpaidRows.push({
          account: loan.code,
          number: line.number,
          due: line.dueDate,
          expected: closed?.expectedPaise ?? line.expectedPaise,
          received: line.receivedPaise,
          penalty: line.penaltyPaise,
          balance,
          // Nothing expected and nothing received: the whole amount moved to the next instalment.
          state:
            line.expectedPaise === 0 && line.receivedPaise === 0
              ? "Not paid, moved to next"
              : line.short
                ? "Part paid, moved to next"
                : // A settled loan asks for nothing more; what was unpaid is only history.
                  closed && balanceOf(line) > 0
                  ? "Settled"
                  : {
                      OVERDUE: "Overdue",
                      DUE_TODAY: "Due today",
                      PARTLY_PAID: "Part paid",
                      UPCOMING: "Upcoming",
                      PAID: "Paid",
                      NOT_PAID: "Not paid, moved to next",
                    }[stateOf(line, today)],
        });
      }
    }
  }
  const paidAll = sum(accountRows, "received");

  // More money given on a running loan (a top-up), with the rate that was agreed for it.
  const topUpRows: Record<string, CellValue>[] = customer.cashLoans.flatMap((loan) =>
    loan.topUps.map((top) => ({
      date: top.givenOn.toISOString().slice(0, 10),
      account: loan.code,
      amount: decimalToPaise(top.amount),
      method: methodLabels[top.method as PaymentMethod],
      reference: top.reference ?? "",
      rate:
        top.interestAmount !== null
          ? `${formatPaise(decimalToPaise(top.interestAmount))} interest${top.rate === null ? "" : ` (${Number(top.rate.toString())}% of the new money)`}`
          : top.rate === null
            ? "Same as the loan"
            : `${Number(top.rate.toString())}% on ${top.rateApplies === "WHOLE" ? "the whole balance" : "the new money only"}`,
      note: top.note ?? "",
    })),
  );
  topUpRows.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const paymentRows: Record<string, CellValue>[] = payments.map((payment) => ({
    date: dateIn(payment.paidAt, zone),
    receipt: payment.receiptNumber,
    account: payment.loan.code,
    method: payment.isOpening
      ? "Paid before this system"
      : methodLabels[payment.method as PaymentMethod],
    reference: payment.reference ?? "",
    amount: decimalToPaise(payment.amount),
  }));
  unpaidRows.sort((a, b) => String(a.due).localeCompare(String(b.due)));

  const tables: ReportTable[] = [
    {
      title: "Accounts",
      columns: [
        col("code", "Account"),
        col("type", "Type"),
        col("what", "Appliance"),
        col("date", "Opened", "date"),
        col("total", "Total payable", "money"),
        col("received", "Received", "money"),
        col("outstanding", "Outstanding", "money"),
        col("overdue", "Overdue", "money"),
        col("status", "Status"),
      ],
      rows: accountRows,
      totals: {
        code: "Total",
        total: sum(accountRows, "total"),
        received: sum(accountRows, "received"),
        outstanding: sum(accountRows, "outstanding"),
        overdue: sum(accountRows, "overdue"),
      },
    },
    ...(topUpRows.length > 0
      ? [
          {
            title: "Refinances (money added)",
            columns: [
              col("date", "Date", "date"),
              col("account", "Account"),
              col("amount", "Amount added", "money"),
              col("method", "Given by"),
              col("reference", "Cheque / transfer no."),
              col("rate", "Interest rate"),
              col("note", "Note"),
            ],
            rows: topUpRows,
            totals: { date: "Total", amount: sum(topUpRows, "amount") },
          },
        ]
      : []),
    {
      title: range.text ? `Payments received (${range.text.toLowerCase()})` : "Payments received",
      columns: [
        col("date", "Date", "date"),
        col("receipt", "Receipt"),
        col("account", "Account"),
        col("method", "Method"),
        col("reference", "Reference"),
        col("amount", "Amount", "money"),
      ],
      rows: paymentRows,
      totals: { date: "Total", amount: sum(paymentRows, "amount") },
    },
    withoutEmptyPenalty({
      title: single ? "Instalment schedule" : "Unpaid instalments",
      columns: [
        col("account", "Account"),
        col("number", "No.", "int"),
        col("due", "Due date", "date"),
        col("expected", "Instalment", "money"),
        col("received", "Received", "money"),
        col("penalty", "Penalty", "money"),
        col("balance", "Balance", "money"),
        col("state", "Status"),
      ],
      rows: unpaidRows,
      totals: { account: "Total", balance: sum(unpaidRows, "balance") },
    }),
  ];

  return {
    ok: true,
    doc: {
      companyName: customer.company.name,
      generatedOn: formatDate(today),
      title: single ? "Loan statement" : "Customer statement",
      filters: range.text ? [range.text] : [`Statement up to ${formatDate(today)}`],
      party: {
        heading: "Statement for",
        name: customer.name,
        lines: [
          `Customer code: ${customer.code}`,
          `Mobile: ${customer.mobile}`,
          single ? `Account: ${customer.cashLoans[0].code}` : "",
          [customer.address, customer.area, customer.postalCode].filter(Boolean).join(", "),
        ].filter(Boolean),
      },
      fileTag: single
        ? `${customer.name} ${customer.cashLoans[0].code}`
        : `${customer.name} ${customer.code}`,
      summary: [
        { label: "Total outstanding", value: formatPaise(outstanding) },
        { label: "Overdue", value: formatPaise(overdue) },
        { label: "Total paid so far", value: formatPaise(paidAll) },
      ],
      tables,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Choices for the report screen (agents, towns, customers of the companies this user owns)
// ---------------------------------------------------------------------------------------------

export type ReportOptions = {
  agents: { id: string; name: string }[];
  areas: string[];
  customers: { id: string; label: string }[];
};

export async function loadReportOptions(
  session: AppSession,
): Promise<Record<string, ReportOptions>> {
  const result: Record<string, ReportOptions> = {};
  for (const company of session.companies.filter((item) => item.role === "OWNER")) {
    const [members, customers] = await Promise.all([
      db.companyMembership.findMany({
        where: { companyId: company.id, isActive: true, user: { deletedAt: null } },
        select: { user: { select: { id: true, name: true } } },
      }),
      db.customer.findMany({
        where: { companyId: company.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true, area: true },
      }),
    ]);
    result[company.slug] = {
      agents: members.map((row) => row.user).sort((a, b) => a.name.localeCompare(b.name)),
      areas: [...new Set(customers.map((row) => row.area))].sort((a, b) => a.localeCompare(b)),
      customers: customers.map((row) => ({ id: row.id, label: `${row.name} (${row.code})` })),
    };
  }
  return result;
}
