import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerEditPanel } from "@/components/customer-edit-panel";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { DeleteCustomer } from "@/components/delete-customer";
import { FollowUpsPanel } from "@/components/follow-ups-panel";
import { InstalmentProgressCell } from "@/components/instalment-progress";
import { customerAccessWhere } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { summariseCustomer, isOpenStatus } from "@/lib/customers/summary";
import { db } from "@/lib/db";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";
import { displayStatus, loanStatusLabels, loanStatusStyles } from "@/lib/loans/status";
import { loadShortInstalments } from "@/lib/loans/reducing-sync";
import {
  formatDate,
  instalmentProgress,
  summarise,
  withoutDues,
  todayIn,
  type InstalmentLine,
  markShort,
} from "@/lib/loans/summary";
import { decimalToPaise, formatPaise } from "@/lib/money";
import { methodLabels } from "@/lib/payments/methods";
import { formatDateTime, nowLocalIn } from "@/lib/time";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const metadata: Metadata = { title: "Customer" };

export const dynamic = "force-dynamic";

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className={value ? "" : "text-slate-400 dark:text-slate-500"}>{value || "-"}</dd>
    </div>
  );
}

type HistoryEvent = {
  key: string;
  sortKey: string;
  when: string;
  type:
    | "Loan disbursed"
    | "Settlement agreed"
    | "Payment received"
    | "Payment reversed"
    | "Payment awaiting confirmation"
    | "Payment rejected";
  referenceText: string;
  referenceHref: string | null;
  detail: string;
  /** Money given to the customer. */
  givenPaise: number;
  /** Money received from the customer (negative for a reversal). */
  receivedPaise: number;
};

export default async function CustomerProfilePage(props: PageProps<"/customers/[id]">) {
  const { id } = await props.params;
  // "?edit=1" (the Edit button on the customer list) opens the edit form straight away.
  const { edit } = await props.searchParams;
  const session = await requireSession();
  // Penalties are brought up to date once a day, so the amounts below are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));

  // A customer of a company this user does not belong to looks like "not found".
  const customer = await db.customer.findFirst({
    where: { AND: [{ id }, customerAccessWhere(session)] },
    include: {
      company: { select: { name: true, timezone: true } },
      assignments: {
        where: { endedAt: null },
        include: { membership: { include: { user: { select: { id: true, name: true } } } } },
      },
      cashLoans: {
        orderBy: { createdAt: "desc" },
        include: {
          instalments: { orderBy: { number: "asc" } },
          settlementOf: { select: { oldLoan: { select: { code: true } } } },
        },
      },
      payments: {
        orderBy: { paidAt: "desc" },
        include: {
          loan: { select: { code: true } },
          collectedBy: { select: { name: true } },
        },
      },
    },
  });
  if (!customer) notFound();

  const isOwner = session.companies.some(
    (company) => company.id === customer.companyId && company.role === "OWNER",
  );
  // What this person may do for this customer's company.
  const permissions = session.companies.find(
    (company) => company.id === customer.companyId,
  )!.permissions;
  // Payment history is only shown to people allowed to see it.
  const visiblePayments = permissions.viewPayments ? customer.payments : [];
  const zone = customer.company.timezone;
  const today = todayIn(zone);

  // Follow-ups for this customer, and who an Owner may give one to.
  const followUps = await db.followUp.findMany({
    where: { companyId: customer.companyId, customerId: customer.id },
    orderBy: { dueDate: "desc" },
    take: 50,
    include: {
      assignedTo: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });
  const assignable = isOwner
    ? (
        await db.companyMembership.findMany({
          where: {
            companyId: customer.companyId,
            isActive: true,
            user: { deletedAt: null, isActive: true },
          },
          select: { user: { select: { id: true, name: true } } },
        })
      )
        .map((row) => row.user)
        .sort((x, y) => x.name.localeCompare(y.name))
    : [];

  const short = await loadShortInstalments(
    customer.cashLoans.map((loan) => loan.id),
    today,
  );
  const loans = customer.cashLoans.map((loan) => {
    const lines: InstalmentLine[] = markShort(
      loan.instalments.map((item) => ({
        number: item.number,
        dueDate: item.dueDate.toISOString().slice(0, 10),
        expectedPaise: decimalToPaise(item.expectedAmount),
        receivedPaise: decimalToPaise(item.amountReceived),
        penaltyPaise: decimalToPaise(item.penalty),
      })),
      short.get(loan.id),
    );
    const worked = summarise(lines, today);
    const summary = loan.status === "SETTLED" ? withoutDues(worked) : worked;
    const progress = instalmentProgress(
      lines,
      loan.instalments.map((item) => item.supersededAt !== null),
    );
    return {
      loan,
      lines,
      summary,
      progress,
      status: displayStatus(loan.status, summary, loan.restructuredAt !== null),
    };
  });

  const combined = summariseCustomer(
    loans.map(({ loan, lines }) => ({ status: loan.status, lines })),
    today,
  );
  const confirmedPayments = visiblePayments.filter((payment) => payment.status === "CONFIRMED");
  const totalPaidPaise = confirmedPayments.reduce(
    (sum, payment) => sum + decimalToPaise(payment.amount),
    0,
  );

  // Everything that happened on the account, newest first. Reversals are their own line so the
  // history stays complete. Loan disbursements are loan terms, so only an Owner sees them.
  const events: HistoryEvent[] = [];
  if (isOwner) {
    for (const { loan } of loans) {
      const date = loan.disbursementDate.toISOString().slice(0, 10);
      events.push({
        key: `loan-${loan.id}`,
        sortKey: `${date}T00:00`,
        when: formatDate(date),
        type: loan.settlementOf ? "Settlement agreed" : "Loan disbursed",
        referenceText: loan.code,
        referenceHref: `/${loan.kind === "APPLIANCE" ? "appliance-finance" : "cash-loans"}/${loan.id}`,
        detail: loan.settlementOf
          ? `Settlement of ${loan.settlementOf.oldLoan.code}, no money given`
          : loan.kind === "APPLIANCE"
            ? `Appliance financing: ${loan.applianceName ?? "appliance"}`
            : `Cash loan, paid out by ${methodLabels[loan.disbursementMethod].toLowerCase()}`,
        givenPaise: loan.settlementOf ? 0 : decimalToPaise(loan.principal),
        receivedPaise: 0,
      });
    }
  }
  for (const payment of visiblePayments) {
    const amountPaise = decimalToPaise(payment.amount);
    events.push({
      key: `pay-${payment.id}`,
      sortKey: nowLocalIn(zone, payment.paidAt),
      when: formatDateTime(payment.paidAt, zone),
      type:
        payment.status === "PENDING"
          ? "Payment awaiting confirmation"
          : payment.status === "BOUNCED"
            ? "Payment rejected"
            : "Payment received",
      referenceText: payment.receiptNumber,
      referenceHref: `/payments/${payment.id}`,
      detail: `${methodLabels[payment.method]} on ${payment.loan.code}, collected by ${payment.collectedBy.name}`,
      givenPaise: 0,
      receivedPaise: payment.status === "PENDING" || payment.status === "BOUNCED" ? 0 : amountPaise,
    });
    if (payment.status === "REVERSED" && payment.reversedAt) {
      events.push({
        key: `rev-${payment.id}`,
        sortKey: nowLocalIn(zone, payment.reversedAt),
        when: formatDateTime(payment.reversedAt, zone),
        type: "Payment reversed",
        referenceText: payment.receiptNumber,
        referenceHref: `/payments/${payment.id}`,
        detail: payment.reversalReason ?? "",
        givenPaise: 0,
        receivedPaise: -amountPaise,
      });
    }
  }
  events.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const openLoanForPayment = loans.filter(({ loan }) => isOpenStatus(loan.status));
  const active = customer.status === "ACTIVE";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <Link href="/customers" className="hover:underline">
              Customers
            </Link>{" "}
            / {customer.company.name}
          </p>
          <h2 className="mt-1 flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
            {customer.name}
            <span className="font-mono text-sm font-normal text-slate-500 dark:text-slate-400">
              {customer.code}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                active
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {active ? "Active" : "Inactive"}
            </span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{customer.mobile}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isOwner || permissions.viewPayments) && (
            <>
              <a
                href={`/reports/export?report=statement&customerId=${customer.id}&format=pdf`}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Statement (PDF)
              </a>
              <a
                href={`/reports/export?report=statement&customerId=${customer.id}&format=xlsx`}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Statement (Excel)
              </a>
            </>
          )}
          {openLoanForPayment.length > 0 && permissions.enterPayments && (
            <Link
              href={
                openLoanForPayment.length === 1
                  ? `/payments/new?loanId=${openLoanForPayment[0].loan.id}`
                  : "/payments/new"
              }
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Record payment
            </Link>
          )}
          {isOwner && active && (
            <Link
              href="/cash-loans/new"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              New loan
            </Link>
          )}
        </div>
      </div>

      {permissions.editCustomers && (
        <CustomerEditPanel
          customerId={customer.id}
          companyName={customer.company.name}
          startOpen={edit === "1"}
          initialValues={{
            name: customer.name,
            mobile: customer.mobile,
            address: customer.address ?? "",
            area: customer.area,
            landmark: customer.landmark ?? "",
            postalCode: customer.postalCode ?? "",
            identification: customer.identification ?? "",
            referenceName: customer.referenceName ?? "",
            referenceMobile: customer.referenceMobile ?? "",
            referenceIdentification: customer.referenceIdentification ?? "",
            referenceRelation: customer.referenceRelation ?? "",
            collectionDay: customer.collectionDay === null ? "" : String(customer.collectionDay),
            status: customer.status,
            notes: customer.notes ?? "",
          }}
        />
      )}

      {isOwner && (
        <DeleteCustomer
          customerId={customer.id}
          customerName={customer.name}
          hasHistory={customer.cashLoans.length > 0 || customer.payments.length > 0}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Total outstanding" value={formatPaise(combined.outstandingPaise)} />
        <Stat
          label="Next payment due"
          value={
            combined.nextDueDate
              ? `${formatDate(combined.nextDueDate)} · ${formatPaise(combined.nextDuePaise)}`
              : "-"
          }
        />
        <Stat
          label="Overdue amount"
          value={combined.overduePaise > 0 ? formatPaise(combined.overduePaise) : "None"}
          tone={combined.overduePaise > 0 ? "text-red-700 dark:text-red-300" : ""}
        />
        <Stat
          label="Days overdue"
          value={combined.daysOverdue > 0 ? `${combined.daysOverdue} days` : "0"}
          tone={combined.daysOverdue > 0 ? "text-red-700 dark:text-red-300" : ""}
        />
        <Stat label="Active financing accounts" value={String(combined.activeAccounts)} />
        {permissions.viewPayments && (
          <Stat label="Total amount paid" value={formatPaise(totalPaidPaise)} />
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-semibold">Customer details</h3>
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Mobile / WhatsApp" value={customer.mobile} />
          <Detail label="Address" value={customer.address} />
          <Detail label="Town / area" value={customer.area} />
          <Detail label="PIN / ZIP code" value={customer.postalCode} />
          <Detail label="Landmark" value={customer.landmark} />
          <Detail label="Cédula number" value={customer.identification} />
          <Detail
            label="Collection day"
            value={customer.collectionDay === null ? null : WEEKDAYS[customer.collectionDay]}
          />
          <Detail
            label="Referred by"
            value={
              customer.referenceName
                ? `${customer.referenceName}${
                    customer.referenceRelation ? ` (${customer.referenceRelation})` : ""
                  } (${customer.referenceMobile})${
                    customer.referenceIdentification
                      ? `, Cédula ${customer.referenceIdentification}`
                      : ""
                  }`
                : "Direct customer"
            }
          />
          <Detail
            label="Added on"
            value={formatDate(customer.createdAt.toISOString().slice(0, 10))}
          />
          {isOwner && (
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Assigned to</dt>
              <dd>
                {customer.assignments.length === 0 ? (
                  <span className="text-slate-400 dark:text-slate-500">
                    No agent (only Owners can see this customer)
                  </span>
                ) : (
                  customer.assignments.map((assignment, index) => (
                    <span key={assignment.id}>
                      {index > 0 && ", "}
                      <Link
                        href={`/agents/${assignment.membership.user.id}`}
                        className="text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {assignment.membership.user.name}
                      </Link>
                    </span>
                  ))
                )}
              </dd>
            </div>
          )}
          <div className="sm:col-span-2">
            <Detail label="Internal notes" value={customer.notes} />
          </div>
        </dl>
      </section>

      <FollowUpsPanel
        customerId={customer.id}
        today={today}
        currentUserId={session.userId}
        assignable={assignable}
        rows={followUps.map((row) => ({
          id: row.id,
          dueDate: row.dueDate.toISOString().slice(0, 10),
          note: row.note,
          status: row.status,
          outcome: row.outcome,
          assignedToName: row.assignedTo.name,
          createdByName: row.createdBy.name,
          canClose:
            isOwner || row.assignedToId === session.userId || row.createdById === session.userId,
        }))}
      />

      <section
        aria-label="Linked financing accounts"
        className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="font-semibold">Linked cash loans and appliance financing</h3>
        </div>
        {/* Phones and tablets: one row per account, tap to open every detail. */}
        {loans.length === 0 ? (
          <MobileEmpty>No loans or appliance accounts for this customer yet.</MobileEmpty>
        ) : (
          <MobileRecordList>
            {loans.map(({ loan, summary, status, progress }) => (
              <MobileRecord
                key={loan.id}
                title={<span className="font-mono">{loan.code}</span>}
                subtitle={
                  loan.kind === "APPLIANCE"
                    ? `Appliance${loan.applianceName ? ` · ${loan.applianceName}` : ""}`
                    : "Cash loan"
                }
                status={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${loanStatusStyles[status]}`}
                  >
                    {loanStatusLabels[status]}
                  </span>
                }
                amount={formatPaise(summary.outstandingPaise)}
                amountCaption="Outstanding"
                href={
                  isOwner
                    ? `/${loan.kind === "APPLIANCE" ? "appliance-finance" : "cash-loans"}/${loan.id}`
                    : undefined
                }
                hrefLabel={loan.kind === "APPLIANCE" ? "Open account" : "Open loan"}
                details={[
                  { label: "Account", value: <span className="font-mono">{loan.code}</span> },
                  {
                    label: "Type",
                    value:
                      loan.kind === "APPLIANCE"
                        ? `Appliance${loan.applianceName ? ` (${loan.applianceName})` : ""}`
                        : "Cash loan",
                  },
                  { label: "Instalments", value: <InstalmentProgressCell progress={progress} /> },
                  { label: "Outstanding", value: formatPaise(summary.outstandingPaise) },
                  {
                    label: "Overdue",
                    value:
                      summary.overduePaise > 0 ? (
                        <span className="font-medium text-red-700 dark:text-red-300">
                          {formatPaise(summary.overduePaise)} ({summary.daysOverdue}d)
                        </span>
                      ) : (
                        "-"
                      ),
                  },
                  {
                    label: "Next due",
                    value: summary.nextDueDate ? formatDate(summary.nextDueDate) : "-",
                  },
                  { label: "Status", value: loanStatusLabels[status] },
                ]}
              />
            ))}
          </MobileRecordList>
        )}
        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Account</th>
                <th className="px-5 py-3 font-medium">Type</th>
                <th className="px-5 py-3 font-medium">Instalments</th>
                <th className="px-5 py-3 text-right font-medium">Outstanding</th>
                <th className="px-5 py-3 text-right font-medium">Overdue</th>
                <th className="px-5 py-3 font-medium">Next due</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loans.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-6 text-center text-slate-500 dark:text-slate-400"
                  >
                    No loans or appliance accounts for this customer yet.
                  </td>
                </tr>
              ) : (
                loans.map(({ loan, summary, status, progress }) => (
                  <tr key={loan.id}>
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                      {isOwner ? (
                        <Link
                          href={`/${loan.kind === "APPLIANCE" ? "appliance-finance" : "cash-loans"}/${loan.id}`}
                          className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                        >
                          {loan.code}
                        </Link>
                      ) : (
                        loan.code
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {loan.kind === "APPLIANCE" ? (
                        <span>
                          Appliance
                          {loan.applianceName ? (
                            <span className="block text-xs text-slate-500 dark:text-slate-400">
                              {loan.applianceName}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        "Cash loan"
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <InstalmentProgressCell progress={progress} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      {formatPaise(summary.outstandingPaise)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right ${summary.overduePaise > 0 ? "font-medium text-red-700 dark:text-red-300" : ""}`}
                    >
                      {summary.overduePaise > 0
                        ? `${formatPaise(summary.overduePaise)} (${summary.daysOverdue}d)`
                        : "-"}
                    </td>
                    <td className="px-5 py-3">
                      {summary.nextDueDate ? formatDate(summary.nextDueDate) : "-"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${loanStatusStyles[status]}`}
                      >
                        {loanStatusLabels[status]}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Cash loans and appliance financing are separate accounts; the totals above add them
          together.
        </p>
      </section>

      {permissions.viewPayments && (
        <section
          aria-label="Transaction history"
          className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h3 className="font-semibold">Transaction history</h3>
          </div>
          {events.length === 0 ? (
            <MobileEmpty>No transactions yet.</MobileEmpty>
          ) : (
            <MobileRecordList>
              {events.map((event) => (
                <MobileRecord
                  key={event.key}
                  title={event.type}
                  subtitle={event.when}
                  amount={
                    event.receivedPaise
                      ? formatPaise(event.receivedPaise)
                      : isOwner && event.givenPaise
                        ? formatPaise(event.givenPaise)
                        : "-"
                  }
                  amountClass={event.receivedPaise < 0 ? "text-red-700 dark:text-red-300" : ""}
                  amountCaption={
                    event.receivedPaise
                      ? "Received"
                      : event.givenPaise && isOwner
                        ? "Given"
                        : undefined
                  }
                  href={event.referenceHref ?? undefined}
                  hrefLabel="Open"
                  details={[
                    { label: "Date", value: event.when },
                    { label: "Type", value: event.type },
                    {
                      label: "Reference",
                      value: <span className="font-mono">{event.referenceText}</span>,
                    },
                    { label: "Details", value: event.detail || "-", wide: true },
                    ...(isOwner
                      ? [
                          {
                            label: "Given",
                            value: event.givenPaise ? formatPaise(event.givenPaise) : "-",
                          },
                        ]
                      : []),
                    {
                      label: "Received",
                      value: event.receivedPaise ? formatPaise(event.receivedPaise) : "-",
                    },
                  ]}
                />
              ))}
            </MobileRecordList>
          )}
          <div className="relative hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Reference</th>
                  <th className="px-5 py-3 font-medium">Details</th>
                  {isOwner && <th className="px-5 py-3 text-right font-medium">Given</th>}
                  <th className="px-5 py-3 text-right font-medium">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {events.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isOwner ? 6 : 5}
                      className="px-5 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      No transactions yet.
                    </td>
                  </tr>
                ) : (
                  events.map((event) => (
                    <tr key={event.key}>
                      <td className="px-5 py-3">{event.when}</td>
                      <td
                        className={`px-5 py-3 ${event.type === "Payment reversed" ? "text-red-700 dark:text-red-300" : ""}`}
                      >
                        {event.type}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                        {event.referenceHref ? (
                          <Link
                            href={event.referenceHref}
                            className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                          >
                            {event.referenceText}
                          </Link>
                        ) : (
                          event.referenceText
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                        {event.detail}
                      </td>
                      {isOwner && (
                        <td className="px-5 py-3 text-right">
                          {event.givenPaise ? formatPaise(event.givenPaise) : "-"}
                        </td>
                      )}
                      <td
                        className={`px-5 py-3 text-right ${event.receivedPaise < 0 ? "text-red-700 dark:text-red-300" : ""}`}
                      >
                        {event.receivedPaise ? formatPaise(event.receivedPaise) : "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
