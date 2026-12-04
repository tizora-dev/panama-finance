import Link from "next/link";
import { Fragment } from "react";
import { notFound, redirect } from "next/navigation";
import { AttachmentsPanel } from "@/components/attachments-panel";
import { LoanActions } from "@/components/loan-actions";
import { LoanPenaltyTerms } from "@/components/loan-penalty-terms";
import { WEEKDAYS, weekdayName } from "@/lib/loans/schedule";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { WaivePenalty } from "@/components/waive-penalty";
import { TopUpPanel } from "@/components/top-up-panel";
import { WriteOffPanel } from "@/components/write-off-panel";
import { SettlementPanel } from "@/components/settlement-panel";
import { owedNow, settledRows } from "@/lib/loans/settlement";
import { requireSession } from "@/lib/auth";
import { reducingInputFor, reducingRowsFor } from "@/lib/loans/reducing-sync";
import { currentTerms } from "@/lib/loans/terms";
import { db } from "@/lib/db";
import { ensurePenaltiesUpToDate, loadRuleConfig } from "@/lib/penalties/accrue";
import { describeRule } from "@/lib/penalties/rule";
import { displayStatus, loanStatusLabels, loanStatusStyles } from "@/lib/loans/status";
import {
  balanceOf,
  formatDate,
  stateOf,
  summarise,
  withoutDues,
  todayIn,
  type InstalmentLine,
  type InstalmentState,
  movedOn,
} from "@/lib/loans/summary";
import { decimalToPaise, formatPaise } from "@/lib/money";
import { formatDateTime } from "@/lib/time";

type ShownState = InstalmentState | "PART_MOVED" | "SETTLED";

const stateLabels: Record<ShownState, string> = {
  PAID: "Paid",
  NOT_PAID: "Not paid, moved to next",
  PARTLY_PAID: "Part paid",
  PART_MOVED: "Part paid, moved to next",
  OVERDUE: "Overdue",
  DUE_TODAY: "Due today",
  UPCOMING: "Upcoming",
  SETTLED: "Settled",
};

const stateStyles: Record<ShownState, string> = {
  PAID: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  NOT_PAID: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  PART_MOVED: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  PARTLY_PAID: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  OVERDUE: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  DUE_TODAY: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  UPCOMING: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SETTLED: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
};

/** An instalment emptied because all of it moved to the next one: it was not paid, so it must not read "Paid". */
function movedOutTo(
  item: { number: number; supersededAt: Date | null },
  line: { expectedPaise: number; receivedPaise: number },
  moves: { from: { number: number }; to: { number: number } }[],
): number | null {
  if (item.supersededAt || line.expectedPaise !== 0 || line.receivedPaise !== 0) return null;
  return moves.find((move) => move.from.number === item.number)?.to.number ?? null;
}

/** "Was $20.00: $15.00 paid, $5.00 moved to #4": what an instalment originally asked, when part of it moved on. */
function wasNote(
  item: { number: number },
  line: { expectedPaise: number; receivedPaise: number },
  moves: {
    from: { number: number };
    to: { number: number };
    principal: { toString(): string };
    interest: { toString(): string };
    penalty: { toString(): string };
  }[],
): string | null {
  const out = moves.filter((move) => move.from.number === item.number);
  if (out.length === 0 || line.receivedPaise === 0) return null;
  const moved = out.reduce(
    (sum, move) =>
      sum +
      decimalToPaise(move.principal) +
      decimalToPaise(move.interest) +
      decimalToPaise(move.penalty),
    0,
  );
  const was = line.expectedPaise + moved;
  return `Was ${formatPaise(was)}: ${formatPaise(line.receivedPaise)} paid, ${formatPaise(moved)} moved on to #${out[out.length - 1].to.number}`;
}

/** Shown instead of $0.00 in the figures of an instalment that was emptied by a move. */
const emptied = <span className="text-slate-400 dark:text-slate-500">&ndash;</span>;

const movedStyle = "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300";

const historyLabels: Record<string, string> = {
  "loan.created": "Loan created",
  "loan.notes_updated": "Notes changed",
  "loan.closed": "Loan closed",
  "loan.restructured": "Loan restructured",
  "loan.written_off": "Loan written off",
  "loan.write_off_reversed": "Write-off reversed",
  "loan.settled": "Loan settled",
  "loan.topped_up": "Refinance added",
  "loan.penalty_terms_changed": "Penalty terms changed",
};

const frequencyLabels = {
  MONTHLY: "Fixed monthly date",
  TWICE_MONTHLY: "Two payment dates per month",
  WEEKLY: "Every week (same weekday)",
  FORTNIGHTLY: "Every 2 weeks (same weekday)",
  CUSTOM: "Custom schedule",
} as const;

import { paymentStatusLabels } from "@/lib/payments/status";

const methodLabels = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  ONLINE: "Online payment",
  CHEQUE: "Cheque",
} as const;

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

/** One loan or appliance account: the same page for both, with the appliance details when it is one. */
export async function LoanDetail({
  id,
  route,
  documentsFailed = false,
}: {
  id: string;
  route: "cash-loans" | "appliance-finance";
  /** Set when the loan was just created but a document picked on the form could not be saved. */
  documentsFailed?: boolean;
}) {
  const session = await requireSession();
  // Penalties are brought up to date once a day, so the amounts below are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  // Only a loan of a company this user owns can be opened; anything else looks like "not found".
  const loan = await db.cashLoan.findFirst({
    where: { id, companyId: { in: owned.map((company) => company.id) } },
    include: {
      customer: { select: { name: true, code: true, mobile: true } },
      company: { select: { name: true, timezone: true } },
      createdBy: { select: { name: true } },
      instalments: { orderBy: { number: "asc" } },
      topUps: { orderBy: [{ givenOn: "asc" }, { createdAt: "asc" }] },
      carryForwards: {
        where: { reversedAt: null },
        include: {
          from: { select: { number: true } },
          to: { select: { number: true } },
          payment: { select: { receiptNumber: true } },
        },
      },
      payments: {
        orderBy: { paidAt: "desc" },
        include: { collectedBy: { select: { name: true } } },
      },
      restructures: {
        orderBy: { createdAt: "desc" },
        include: { authorisedBy: { select: { name: true } } },
      },
      settlement: {
        include: {
          newLoan: { select: { id: true, code: true } },
          authorisedBy: { select: { name: true } },
        },
      },
      settlementOf: { include: { oldLoan: { select: { id: true, code: true } } } },
      writeOff: {
        include: {
          authorisedBy: { select: { name: true } },
          reversedBy: { select: { name: true } },
        },
      },
      attachments: {
        where: { removedAt: null, kind: "LOAN_DOCUMENT" },
        orderBy: { createdAt: "desc" },
        include: { uploadedBy: { select: { name: true } } },
      },
      additionalTo: { select: { id: true, code: true } },
      additionalLoans: {
        orderBy: { createdAt: "asc" },
        select: { id: true, code: true, principal: true },
      },
      penaltyEntries: {
        orderBy: { createdAt: "desc" },
        include: {
          instalment: { select: { number: true } },
          createdBy: { select: { name: true } },
        },
      },
    },
  });
  if (!loan) notFound();

  // A cash loan lives under Cash loans and an appliance account under Appliance finance.
  const isAppliance = loan.kind === "APPLIANCE";
  const home = isAppliance ? "appliance-finance" : "cash-loans";
  if (route !== home) redirect(`/${home}/${loan.id}`);

  const today = todayIn(loan.company.timezone);
  const lines: InstalmentLine[] = loan.instalments.map((item) => ({
    number: item.number,
    dueDate: item.dueDate.toISOString().slice(0, 10),
    expectedPaise: decimalToPaise(item.expectedAmount),
    receivedPaise: decimalToPaise(item.amountReceived),
    penaltyPaise: decimalToPaise(item.penalty),
  }));
  const worked = summarise(lines, today);
  const summary = loan.status === "SETTLED" ? withoutDues(worked) : worked;
  const status = displayStatus(loan.status, summary, loan.restructuredAt !== null);
  const isOpen = loan.status === "ACTIVE" || loan.status === "OVERDUE";
  // Reducing-balance loans: the principal still unpaid at the start of every instalment.
  const reducing = loan.interestMethod === "REDUCING" && !isAppliance;
  const replayed = reducing ? (reducingRowsFor(loan, today) ?? []) : [];
  const openings = new Map(replayed.map((row) => [row.number, row.openingPaise]));
  // Instalments closed with only part of their money: the rest moved to the next one.
  const partPaid = new Set(replayed.filter((row) => row.short).map((row) => row.number));
  const balanceNowPaise = loan.instalments.reduce(
    (sum, item) =>
      sum + Math.max(0, decimalToPaise(item.principalDue) - decimalToPaise(item.principalPaid)),
    0,
  );
  const topUpsAt = (number: number) => loan.topUps.filter((item) => item.fromInstalment === number);
  /** "at 12% on the new money only", "at 12% on the whole balance", or "" for the loan's rate. */
  const rateNote = (top: (typeof loan.topUps)[number]) =>
    top.interestAmount !== null
      ? ` with ${formatPaise(decimalToPaise(top.interestAmount))} interest${top.rate === null ? "" : ` (${Number(top.rate.toString())}% of the new money)`}`
      : top.rate === null
        ? ""
        : ` at ${Number(top.rate.toString())}% on ${top.rateApplies === "WHOLE" ? "the whole balance" : "the new money only"}`;
  // On a flat loan the first interest rate no longer describes the total once money has been added.
  const flatToppedUp = loan.topUps.some((item) => item.interestAmount !== null);
  // The rate the loan is on now: an earlier top-up may have changed it for the whole balance.
  const wholeRate = loan.topUps
    .filter((item) => item.rateApplies === "WHOLE" && item.rate !== null)
    .sort((a, b) => a.fromInstalment - b.fromInstalment)
    .at(-1)?.rate;
  const rateNow = reducing
    ? String(Number(wholeRate ?? loan.interestRate ?? 0))
    : loan.interestType === "PERCENT_OF_LOAN" && loan.interestRate !== null
      ? String(Number(loan.interestRate))
      : "";
  // What the customer pays now (a restructured reducing loan keeps its first terms on the loan).
  const terms = currentTerms(loan);
  // Penalty is only shown once some has been charged, so a loan without it stays uncluttered.
  const hasPenalty = loan.instalments.some((item) => decimalToPaise(item.penalty) > 0);
  // The penalty column and the "waive" column go together.
  const columns = (reducing ? 11 : 10) - (hasPenalty ? 0 : 2);
  const writtenOff = loan.status === "WRITTEN_OFF" && loan.writeOff && !loan.writeOff.reversedAt;
  // On a reducing-balance loan, interest on later instalments is not owed yet.
  const figuresNow = owedNow(
    loan.instalments.map((item) => ({
      number: item.number,
      principalDuePaise: decimalToPaise(item.principalDue),
      interestDuePaise: decimalToPaise(item.interestDue),
      penaltyPaise: decimalToPaise(item.penalty),
      principalPaidPaise: decimalToPaise(item.principalPaid),
      interestPaidPaise: decimalToPaise(item.interestPaid),
      penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
    })),
    loan.interestMethod === "REDUCING",
  );
  // A settled loan has nothing left to pay: its rows show no balance and no interest never owed.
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
          reducing,
        )
      : null;
  /** What a discounted pay-off gave up on one instalment ("" when there is nothing to say). */
  const givenUpNote = (number: number) => {
    const paise = loan.settlement ? 0 : (closedRows?.get(number)?.givenUpPaise ?? 0);
    return paise > 0 ? `${formatPaise(paise)} given up` : "";
  };
  /** The badge of one instalment. A settled loan asks for nothing more, so nothing shows as due. */
  const shownState = (worked: InstalmentState, number: number): ShownState => {
    if (worked === "PAID") return partPaid.has(number) ? "PART_MOVED" : "PAID";
    return loan.status === "SETTLED" && worked !== "NOT_PAID" ? "SETTLED" : worked;
  };
  // Instalments replaced by a restructure are not counted as "paid" instalments.
  // An instalment whose amount moved to a later one is not counted either way.
  const liveIndexes = loan.instalments.flatMap((item, index) =>
    item.supersededAt || movedOn(lines[index]) ? [] : [index],
  );
  const livePaid = liveIndexes.filter(
    (index) => stateOf(lines[index], today) === "PAID" && !partPaid.has(index + 1),
  ).length;

  // Everything that was done to this loan, newest first.
  const historyRows = await db.auditLog.findMany({
    where: { companyId: loan.companyId, entityType: "cash_loan", entityId: loan.id },
    orderBy: { occurredAt: "desc" },
    take: 50,
    include: { actor: { select: { name: true } } },
  });
  const companyRule = await loadRuleConfig(loan.companyId);
  const customMoney = (value: { toString(): string }) =>
    decimalToPaise(value) === 0 ? "" : (decimalToPaise(value) / 100).toFixed(2);
  const companyPenaltyOn = companyRule?.enabled ?? false;
  const penaltyAdded = loan.penaltyCustom && loan.penaltyCustomOn;
  const penaltyTermsSummary = !loan.penaltyCustom
    ? `Follows the company rule. ${companyRule ? describeRule(companyRule) : "No rule has been saved yet."}`
    : !loan.penaltyCustomOn
      ? `No penalty is charged on this loan.${loan.penaltyCustomReason ? ` Reason: ${loan.penaltyCustomReason}` : ""}`
      : `${companyPenaltyOn ? "This loan has its own terms." : "Penalty is added on this loan."} ${describeRule(
          {
            enabled: true,
            mode: loan.penaltyCustomMode ?? "ONE_TIME_FIXED",
            fixedPaise: decimalToPaise(loan.penaltyCustomFixed),
            percentMilli: Math.round(Number(loan.penaltyCustomPercent.toString()) * 1000),
            graceDays: loan.penaltyCustomGrace,
            maxPerInstalmentPaise:
              loan.penaltyCustomMax === null ? null : decimalToPaise(loan.penaltyCustomMax),
            appliesFrom: companyPenaltyOn ? (companyRule?.appliesFrom ?? "") : "",
          },
        )}${loan.penaltyCustomReason ? ` Reason: ${loan.penaltyCustomReason}` : ""}`;
  const hasPayments = summary.totalReceivedPaise > 0;
  // A settlement loan is a debt that was agreed to, so it cannot simply be closed.
  const canClose =
    (loan.status === "ACTIVE" || loan.status === "OVERDUE") && !hasPayments && !loan.settlementOf;
  const settleFigures = owedNow(
    loan.instalments.map((item) => ({
      number: item.number,
      principalDuePaise: decimalToPaise(item.principalDue),
      interestDuePaise: decimalToPaise(item.interestDue),
      penaltyPaise: decimalToPaise(item.penalty),
      principalPaidPaise: decimalToPaise(item.principalPaid),
      interestPaidPaise: decimalToPaise(item.interestPaid),
      penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
    })),
    loan.interestMethod === "REDUCING",
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {documentsFailed && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 print:hidden dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          The loan is saved, but a document could not be added (it may be too big or not a PDF /
          picture). You can add it under Supporting documents below.
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <Link href={`/${home}`} className="hover:underline">
              {isAppliance ? "Appliance finance" : "Cash loans"}
            </Link>{" "}
            / {loan.company.name}
          </p>
          <h2 className="mt-1 flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
            {loan.code}
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${loanStatusStyles[status]}`}
            >
              {loanStatusLabels[status]}
            </span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {loan.customer.name} ({loan.customer.code}) · {loan.customer.mobile}
          </p>
        </div>

        {/* This loan alone, for when the customer asks for the paper of one loan. */}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Link
            href={`/${route}/${loan.id}/slip`}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {route === "cash-loans" ? "Loan slip" : "Appliance slip"}
          </Link>
          <a
            href={`/reports/export?report=statement&customerId=${loan.customerId}&loanId=${loan.id}&format=pdf`}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Statement (PDF)
          </a>
          <a
            href={`/reports/export?report=statement&customerId=${loan.customerId}&loanId=${loan.id}&format=xlsx`}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Statement (Excel)
          </a>
        </div>
      </div>

      {loan.additionalTo && (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900">
          Additional financing on{" "}
          <Link
            href={`/${home}/${loan.additionalTo.id}`}
            className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
          >
            {loan.additionalTo.code}
          </Link>
          .
        </p>
      )}

      {loan.isExisting && (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900">
          Added as an existing loan (given on{" "}
          {formatDate(loan.disbursementDate.toISOString().slice(0, 10))}).
          {(companyPenaltyOn || penaltyAdded) &&
            (loan.penaltyFrom
              ? ` No penalty is charged on instalments due before ${formatDate(loan.penaltyFrom.toISOString().slice(0, 10))}.`
              : " Penalty is charged on all overdue instalments.")}
        </p>
      )}

      {loan.settlement && (
        <div
          role="note"
          className="rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200"
        >
          <strong>Settled</strong> on{" "}
          {formatDate(loan.settlement.settledOn.toISOString().slice(0, 10))} by{" "}
          {loan.settlement.authorisedBy.name}. Owed{" "}
          {formatPaise(
            decimalToPaise(loan.settlement.outstandingPrincipal) +
              decimalToPaise(loan.settlement.outstandingInterest) +
              decimalToPaise(loan.settlement.outstandingPenalty),
          )}{" "}
          (principal {formatPaise(decimalToPaise(loan.settlement.outstandingPrincipal))}, interest{" "}
          {formatPaise(decimalToPaise(loan.settlement.outstandingInterest))}
          {decimalToPaise(loan.settlement.outstandingPenalty) > 0 &&
            `, penalty ${formatPaise(decimalToPaise(loan.settlement.outstandingPenalty))}`}
          ), agreed <strong>{formatPaise(decimalToPaise(loan.settlement.agreedAmount))}</strong>,
          given up {formatPaise(decimalToPaise(loan.settlement.waivedAmount))}. Now collected on{" "}
          <Link
            href={`/cash-loans/${loan.settlement.newLoan.id}`}
            className="font-semibold underline"
          >
            {loan.settlement.newLoan.code}
          </Link>
          . Reason: {loan.settlement.reason}. The schedule below is kept as history.
        </div>
      )}

      {loan.status === "SETTLED" && !loan.settlement && (
        <div
          role="note"
          className="rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200"
        >
          <strong>Settled</strong>
          {loan.closedAt ? ` on ${formatDate(loan.closedAt.toISOString().slice(0, 10))}` : ""}.{" "}
          {loan.closeReason} The schedule below is kept as history.
        </div>
      )}

      {loan.settlementOf && (
        <p className="rounded-lg border border-teal-300 bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          Settlement of{" "}
          <Link
            href={`/cash-loans/${loan.settlementOf.oldLoan.id}`}
            className="font-semibold underline"
          >
            {loan.settlementOf.oldLoan.code}
          </Link>
          . No money was given for this loan.
        </p>
      )}

      {writtenOff && loan.writeOff && (
        <div
          role="note"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <strong>Written off</strong> on{" "}
          {formatDate(loan.writeOff.writtenOffOn.toISOString().slice(0, 10))} by{" "}
          {loan.writeOff.authorisedBy.name}:{" "}
          {formatPaise(decimalToPaise(loan.writeOff.totalWrittenOff))} (principal{" "}
          {formatPaise(decimalToPaise(loan.writeOff.outstandingPrincipal))}, interest{" "}
          {formatPaise(decimalToPaise(loan.writeOff.outstandingInterest))}
          {decimalToPaise(loan.writeOff.outstandingPenalty) > 0 &&
            `, penalty ${formatPaise(decimalToPaise(loan.writeOff.outstandingPenalty))}`}
          ). Reason: {loan.writeOff.reason}
          {loan.writeOff.notes ? `. Notes: ${loan.writeOff.notes}` : ""}
        </div>
      )}

      <div className="flex flex-wrap items-start gap-3">
        {isOpen && (
          <>
            <Link
              href={`/payments/new?loanId=${loan.id}`}
              className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            >
              Record payment
            </Link>
            {isAppliance && (
              <Link
                href={`/cash-loans/${loan.id}/restructure`}
                className="inline-block rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Restructure
              </Link>
            )}
          </>
        )}
        {isOpen && !isAppliance && !loan.settlementOf && (
          <TopUpPanel
            loanId={loan.id}
            today={today}
            balancePaise={reducing ? balanceNowPaise : summary.outstandingPaise}
            loanRate={rateNow}
            instalmentPaise={decimalToPaise(terms.instalmentAmount)}
            reducing={reducing ? reducingInputFor(loan) : null}
            flat={
              reducing
                ? null
                : {
                    instalments: loan.instalments.map((item) => ({
                      number: item.number,
                      dueDate: item.dueDate.toISOString().slice(0, 10),
                      principalDuePaise: decimalToPaise(item.principalDue),
                      interestDuePaise: decimalToPaise(item.interestDue),
                      locked:
                        item.supersededAt !== null ||
                        decimalToPaise(item.amountReceived) > 0 ||
                        decimalToPaise(item.penalty) > 0 ||
                        loan.carryForwards.some(
                          (move) =>
                            move.fromInstalmentId === item.id || move.toInstalmentId === item.id,
                        ),
                    })),
                    instalmentPaise: decimalToPaise(terms.instalmentAmount),
                    frequency: loan.frequency,
                    day1: loan.payDay1,
                    day2: loan.payDay2,
                  }
            }
          />
        )}
        {isOpen && !isAppliance && (
          <SettlementPanel
            loanId={loan.id}
            today={today}
            owed={settleFigures}
            loanRate={reducing ? rateNow : null}
          />
        )}
        {isOpen && <WriteOffPanel loanId={loan.id} mode="write-off" figures={figuresNow} />}
        {writtenOff && <WriteOffPanel loanId={loan.id} mode="reverse" figures={figuresNow} />}
        {isOpen && (
          <LoanPenaltyTerms
            loanId={loan.id}
            summary={penaltyTermsSummary}
            companyRuleOn={companyPenaltyOn}
            added={penaltyAdded}
            initial={{
              choice:
                !companyPenaltyOn || penaltyAdded
                  ? "custom"
                  : loan.penaltyCustom
                    ? "none"
                    : "company",
              mode: loan.penaltyCustomMode ?? companyRule?.mode ?? "ONE_TIME_PERCENT",
              fixedAmount: customMoney(loan.penaltyCustomFixed),
              percentRate:
                Number(loan.penaltyCustomPercent.toString()) === 0
                  ? ""
                  : String(Number(loan.penaltyCustomPercent.toString())),
              graceDays: String(loan.penaltyCustomGrace),
              maxPerInstalment:
                loan.penaltyCustomMax === null ? "" : customMoney(loan.penaltyCustomMax),
              reason: loan.penaltyCustomReason ?? "",
            }}
          />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={isAppliance ? "Amount financed" : "Loan amount"}
          value={formatPaise(decimalToPaise(loan.principal))}
        />
        <Stat label="Total payable" value={formatPaise(decimalToPaise(loan.totalPayable))} />
        <Stat label="Received so far" value={formatPaise(summary.totalReceivedPaise)} />
        <Stat label="Outstanding" value={formatPaise(summary.outstandingPaise)} />
        <Stat
          label="Overdue"
          value={
            summary.overduePaise > 0
              ? `${formatPaise(summary.overduePaise)} (${summary.daysOverdue} days)`
              : "None"
          }
          tone={summary.overduePaise > 0 ? "text-red-700 dark:text-red-300" : ""}
        />
        <Stat
          label="Next payment due"
          value={
            summary.nextDueDate
              ? `${formatDate(summary.nextDueDate)} · ${formatPaise(summary.nextDuePaise)}`
              : "-"
          }
        />
        <Stat label="Instalments paid" value={`${livePaid} of ${liveIndexes.length}`} />
        <Stat
          label="Regular instalment"
          value={formatPaise(decimalToPaise(terms.instalmentAmount))}
        />
      </div>

      {isAppliance && (
        <section
          aria-label="Appliance"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="font-semibold">Appliance</h3>
          <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Category</dt>
              <dd>{loan.applianceCategory ?? "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Appliance</dt>
              <dd>{loan.applianceName ?? "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Serial number</dt>
              <dd>{loan.serialNumber ?? "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Sale / financed value</dt>
              <dd>{loan.salePrice ? formatPaise(decimalToPaise(loan.salePrice)) : "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Down payment</dt>
              <dd>{loan.downPayment ? formatPaise(decimalToPaise(loan.downPayment)) : "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Amount financed</dt>
              <dd>{formatPaise(decimalToPaise(loan.principal))}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Delivery date</dt>
              <dd>
                {loan.deliveryDate
                  ? formatDate(loan.deliveryDate.toISOString().slice(0, 10))
                  : "Not delivered yet"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500 dark:text-slate-400">Delivery notes</dt>
              <dd>{loan.deliveryNotes ?? "-"}</dd>
            </div>
          </dl>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-semibold">{isAppliance ? "Financing terms" : "Loan terms"}</h3>
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-slate-500 dark:text-slate-400">
              {isAppliance ? "Sold on" : "Disbursed on"}
            </dt>
            <dd>{formatDate(loan.disbursementDate.toISOString().slice(0, 10))}</dd>
          </div>
          {!isAppliance && !loan.settlementOf && (
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Disbursement method</dt>
              <dd>
                {methodLabels[loan.disbursementMethod]}
                {loan.disbursementReference ? ` (${loan.disbursementReference})` : ""}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-slate-500 dark:text-slate-400">
              {isAppliance ? "Finance charge" : "Interest"}
            </dt>
            <dd>
              {formatPaise(decimalToPaise(loan.interestAmount))}
              {flatToppedUp
                ? " (including the interest on refinances)"
                : loan.interestType === "PERCENT_OF_LOAN" && loan.interestRate
                  ? ` (${loan.interestRate.toString()}% of the ${isAppliance ? "amount financed" : "loan"})`
                  : " (fixed amount)"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Payment cycle</dt>
            <dd>
              {frequencyLabels[terms.frequency]}
              {terms.frequency === "TWICE_MONTHLY" && terms.payDay1 && terms.payDay2
                ? ` (days ${terms.payDay1} and ${terms.payDay2})`
                : (terms.frequency === "WEEKLY" || terms.frequency === "FORTNIGHTLY") &&
                    terms.payDay1 !== null
                  ? ` (${WEEKDAYS[terms.payDay1]})`
                  : ""}
              {loan.autoMoveUnpaid ? " · unpaid part moves to the next instalment by itself" : ""}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Number of instalments</dt>
            <dd>{loan.numberOfInstalments}</dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Created by</dt>
            <dd>
              {loan.createdBy.name} on {formatDate(loan.createdAt.toISOString().slice(0, 10))}
            </dd>
          </div>
          {loan.closedAt && (
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-slate-500 dark:text-slate-400">Closed</dt>
              <dd>
                {formatDate(loan.closedAt.toISOString().slice(0, 10))}: {loan.closeReason}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {loan.topUps.length > 0 && (
        <section
          aria-label="Refinances"
          className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h3 className="font-semibold">Refinances (money added to this loan)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Started with{" "}
              {formatPaise(
                decimalToPaise(loan.principal) -
                  loan.topUps.reduce((sum, item) => sum + decimalToPaise(item.amount), 0),
              )}
              ; the loan amount above includes these.
            </p>
          </div>
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {loan.topUps.map((top) => (
              <li
                key={top.id}
                className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3"
              >
                <span>
                  <strong>+ {formatPaise(decimalToPaise(top.amount))}</strong> on{" "}
                  {formatDate(top.givenOn.toISOString().slice(0, 10))} · {methodLabels[top.method]}
                  {top.reference ? ` (${top.reference})` : ""}
                  {top.note ? ` · ${top.note}` : ""}
                </span>
                <Link
                  href={`/cash-loans/${loan.id}/top-ups/${top.id}/slip`}
                  className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Slip
                </Link>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {top.interestAmount !== null
                    ? "schedule worked out again from instalment #"
                    : "interest on the bigger balance from instalment #"}
                  {top.fromInstalment}
                  {rateNote(top)}
                  {top.instalmentAmount !== null &&
                    `; instalment changed to ${formatPaise(decimalToPaise(top.instalmentAmount))}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-label="Repayment schedule"
        className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="font-semibold">Repayment schedule</h3>
        </div>
        {/* Phones and tablets: one row per instalment. */}
        <MobileRecordList>
          {loan.instalments.map((item, index) => {
            const line = lines[index];
            const worked = stateOf(line, today);
            const state = shownState(worked, item.number);
            const movedTo = movedOutTo(item, line, loan.carryForwards);
            const stateText = movedTo
              ? `Not paid, moved to #${movedTo}`
              : item.supersededAt && (state === "PAID" || state === "NOT_PAID")
                ? "Replaced"
                : stateLabels[state];
            const unpaidPenalty = decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid);
            const was = wasNote(item, line, loan.carryForwards);
            const closed = closedRows?.get(item.number);
            const notes = [
              ...(was ? [was] : []),
              ...(givenUpNote(item.number) ? [givenUpNote(item.number)] : []),
              ...(decimalToPaise(item.interestWaived) > 0
                ? [`${formatPaise(decimalToPaise(item.interestWaived))} interest waived`]
                : []),
              ...loan.carryForwards
                .filter((move) => move.from.number === item.number)
                .map(
                  (move) =>
                    `${formatPaise(decimalToPaise(move.principal) + decimalToPaise(move.interest) + decimalToPaise(move.penalty))} moved to #${move.to.number} (${move.payment?.receiptNumber ?? "automatic"})`,
                ),
              ...loan.carryForwards
                .filter((move) => move.to.number === item.number)
                .map(
                  (move) =>
                    `incl. ${formatPaise(decimalToPaise(move.principal) + decimalToPaise(move.interest) + decimalToPaise(move.penalty))} from #${move.from.number} (${move.payment?.receiptNumber ?? "automatic"})`,
                ),
            ];
            return (
              <MobileRecord
                key={item.id}
                title={`#${item.number} · ${formatDate(line.dueDate)}`}
                status={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${movedTo ? movedStyle : stateStyles[state]}`}
                  >
                    {stateText}
                  </span>
                }
                amount={movedTo ? "–" : formatPaise(closed?.expectedPaise ?? line.expectedPaise)}
                amountCaption={movedTo ? "Moved on" : "Expected"}
                extra={
                  unpaidPenalty > 0 ? (
                    <div className="mt-4">
                      <WaivePenalty
                        instalmentId={item.id}
                        number={item.number}
                        unpaidPaise={unpaidPenalty}
                      />
                    </div>
                  ) : undefined
                }
                details={[
                  { label: "Instalment", value: `#${item.number}` },
                  { label: "Due date", value: formatDate(line.dueDate) },
                  ...(reducing
                    ? [
                        {
                          label: "Opening principal",
                          value: formatPaise(openings.get(item.number) ?? 0),
                        },
                      ]
                    : []),
                  { label: "Principal", value: formatPaise(decimalToPaise(item.principalDue)) },
                  {
                    label: "Interest",
                    value: formatPaise(closed?.interestPaise ?? decimalToPaise(item.interestDue)),
                  },
                  {
                    label: "Expected",
                    value: formatPaise(closed?.expectedPaise ?? line.expectedPaise),
                  },
                  { label: "Received", value: formatPaise(line.receivedPaise) },
                  ...(hasPenalty
                    ? [{ label: "Penalty", value: formatPaise(line.penaltyPaise) }]
                    : []),
                  { label: "Balance", value: formatPaise(closed ? 0 : balanceOf(line)) },
                  { label: "Status", value: stateText },
                  ...topUpsAt(item.number).map((top) => ({
                    label: "Refinance",
                    value: `${formatPaise(decimalToPaise(top.amount))} added from here (${formatDate(top.givenOn.toISOString().slice(0, 10))})${rateNote(top)}`,
                    wide: true,
                  })),
                  ...notes.map((note, i) => ({
                    label: i === 0 ? "Carried forward" : "",
                    value: note,
                    wide: true,
                  })),
                ]}
              />
            );
          })}
        </MobileRecordList>
        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">#</th>
                <th className="px-5 py-3 font-medium">Due date</th>
                {reducing && (
                  <th className="px-5 py-3 text-right font-medium">Opening principal</th>
                )}
                <th className="px-5 py-3 text-right font-medium">Principal</th>
                <th className="px-5 py-3 text-right font-medium">Interest</th>
                <th className="px-5 py-3 text-right font-medium">Expected</th>
                <th className="px-5 py-3 text-right font-medium">Received</th>
                {hasPenalty && <th className="px-5 py-3 text-right font-medium">Penalty</th>}
                <th className="px-5 py-3 text-right font-medium">Balance</th>
                <th className="px-5 py-3 font-medium">Status</th>
                {hasPenalty && (
                  <th className="px-5 py-3 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loan.instalments.map((item, index) => {
                const line = lines[index];
                const worked = stateOf(line, today);
                const state = shownState(worked, item.number);
                const movedTo = movedOutTo(item, line, loan.carryForwards);
                const closed = closedRows?.get(item.number);
                return (
                  <Fragment key={item.id}>
                    {topUpsAt(item.number).map((top) => (
                      <tr key={top.id} className="bg-emerald-50 dark:bg-emerald-950/30">
                        <td
                          colSpan={columns}
                          className="px-5 py-2 text-xs font-medium text-emerald-900 dark:text-emerald-200"
                        >
                          + {formatPaise(decimalToPaise(top.amount))} added to this loan (refinance,{" "}
                          {formatDate(top.givenOn.toISOString().slice(0, 10))}){rateNote(top)}. From
                          instalment #{item.number}{" "}
                          {top.interestAmount !== null
                            ? "the schedule includes this money."
                            : "interest is worked out on the bigger balance."}
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td className="px-5 py-3">{item.number}</td>
                      <td className="px-5 py-3">
                        {formatDate(line.dueDate)}{" "}
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {weekdayName(line.dueDate).slice(0, 3)}
                        </span>
                      </td>
                      {reducing && (
                        <td className="px-5 py-3 text-right text-slate-600 dark:text-slate-300">
                          {formatPaise(openings.get(item.number) ?? 0)}
                        </td>
                      )}
                      <td className="px-5 py-3 text-right">
                        {movedTo ? emptied : formatPaise(decimalToPaise(item.principalDue))}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {movedTo
                          ? emptied
                          : formatPaise(closed?.interestPaise ?? decimalToPaise(item.interestDue))}
                      </td>
                      <td className="px-5 py-3 text-right font-medium">
                        {movedTo
                          ? emptied
                          : formatPaise(closed?.expectedPaise ?? line.expectedPaise)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {movedTo ? emptied : formatPaise(line.receivedPaise)}
                      </td>
                      {hasPenalty && (
                        <td className="px-5 py-3 text-right">
                          {movedTo ? emptied : formatPaise(line.penaltyPaise)}
                        </td>
                      )}
                      <td className="px-5 py-3 text-right">
                        {movedTo ? emptied : formatPaise(closed ? 0 : balanceOf(line))}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${movedTo ? movedStyle : stateStyles[state]}`}
                        >
                          {movedTo
                            ? `Not paid, moved to #${movedTo}`
                            : item.supersededAt && (state === "PAID" || state === "NOT_PAID")
                              ? "Replaced"
                              : stateLabels[state]}
                        </span>
                        {decimalToPaise(item.interestWaived) > 0 && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {formatPaise(decimalToPaise(item.interestWaived))} interest waived
                          </p>
                        )}
                        {givenUpNote(item.number) && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {givenUpNote(item.number)}
                          </p>
                        )}
                        {wasNote(item, line, loan.carryForwards) && (
                          <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                            {wasNote(item, line, loan.carryForwards)}
                          </p>
                        )}
                        {loan.carryForwards
                          .filter((move) => move.from.number === item.number)
                          .map((move) => (
                            <p
                              key={move.id}
                              className="mt-1 text-xs text-slate-500 dark:text-slate-400"
                            >
                              {formatPaise(
                                decimalToPaise(move.principal) +
                                  decimalToPaise(move.interest) +
                                  decimalToPaise(move.penalty),
                              )}{" "}
                              moved to #{move.to.number} (
                              {move.payment?.receiptNumber ?? "automatic"})
                            </p>
                          ))}
                        {loan.carryForwards
                          .filter((move) => move.to.number === item.number)
                          .map((move) => (
                            <p
                              key={move.id}
                              className="mt-1 text-xs text-slate-500 dark:text-slate-400"
                            >
                              incl.{" "}
                              {formatPaise(
                                decimalToPaise(move.principal) +
                                  decimalToPaise(move.interest) +
                                  decimalToPaise(move.penalty),
                              )}{" "}
                              from #{move.from.number} ({move.payment?.receiptNumber ?? "automatic"}
                              )
                            </p>
                          ))}
                      </td>
                      {hasPenalty && (
                        <td className="px-5 py-3 text-right">
                          {decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid) > 0 && (
                            <WaivePenalty
                              instalmentId={item.id}
                              number={item.number}
                              unpaidPaise={
                                decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid)
                              }
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Received comes from the payments entered.
          {hasPenalty &&
            " Penalty is charged by the company's penalty rule (Settings) and can be waived here."}
        </p>
      </section>

      <section
        aria-label="Payments received"
        className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="font-semibold">Payments received</h3>
        </div>
        {loan.payments.length === 0 ? (
          <MobileEmpty>No payments yet.</MobileEmpty>
        ) : (
          <MobileRecordList>
            {loan.payments.map((payment) => {
              const faded = payment.status === "REVERSED" || payment.status === "BOUNCED";
              return (
                <MobileRecord
                  key={payment.id}
                  dim={faded}
                  title={<span className="font-mono">{payment.receiptNumber}</span>}
                  subtitle={formatDateTime(payment.paidAt, loan.company.timezone)}
                  status={
                    <span className="text-[11px] font-medium">
                      {paymentStatusLabels[payment.status]}
                    </span>
                  }
                  amount={formatPaise(decimalToPaise(payment.amount))}
                  amountClass={faded ? "line-through" : ""}
                  amountCaption={methodLabels[payment.method]}
                  href={`/payments/${payment.id}`}
                  hrefLabel="Open receipt"
                  details={[
                    {
                      label: "Receipt",
                      value: <span className="font-mono">{payment.receiptNumber}</span>,
                    },
                    {
                      label: "Date and time",
                      value: formatDateTime(payment.paidAt, loan.company.timezone),
                    },
                    { label: "Amount", value: formatPaise(decimalToPaise(payment.amount)) },
                    { label: "Method", value: methodLabels[payment.method] },
                    { label: "Collected by", value: payment.collectedBy.name },
                    { label: "Status", value: paymentStatusLabels[payment.status] },
                  ]}
                />
              );
            })}
          </MobileRecordList>
        )}
        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Receipt</th>
                <th className="px-5 py-3 font-medium">Date and time</th>
                <th className="px-5 py-3 text-right font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium">Collected by</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loan.payments.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-6 text-center text-slate-500 dark:text-slate-400"
                  >
                    No payments yet.
                  </td>
                </tr>
              ) : (
                loan.payments.map((payment) => (
                  <tr
                    key={payment.id}
                    className={
                      payment.status === "REVERSED" || payment.status === "BOUNCED"
                        ? "opacity-60"
                        : ""
                    }
                  >
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">
                      <Link
                        href={`/payments/${payment.id}`}
                        className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {payment.receiptNumber}
                      </Link>
                    </td>
                    <td className="px-5 py-3">
                      {formatDateTime(payment.paidAt, loan.company.timezone)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium">
                      {formatPaise(decimalToPaise(payment.amount))}
                    </td>
                    <td className="px-5 py-3">{methodLabels[payment.method]}</td>
                    <td className="px-5 py-3">{payment.collectedBy.name}</td>
                    <td className="px-5 py-3">{paymentStatusLabels[payment.status]}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AttachmentsPanel
        kind="LOAN_DOCUMENT"
        parentId={loan.id}
        title="Supporting documents"
        hint="Agreement, ID copy, cheque copy and other papers for this account. Only you (the Owner) can see them."
        items={loan.attachments.map((item) => ({
          id: item.id,
          label: item.label,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          note: item.note,
          uploadedBy: item.uploadedBy.name,
          whenText: formatDateTime(item.createdAt, loan.company.timezone),
        }))}
        canUpload={loan.status !== "CLOSED"}
        canRemove
      />

      {loan.penaltyEntries.length > 0 && (
        <section
          aria-label="Penalty history"
          className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h3 className="font-semibold">Penalty history</h3>
          </div>
          {loan.penaltyEntries.length === 0 ? (
            <MobileEmpty>No penalty has been charged on this loan.</MobileEmpty>
          ) : (
            <MobileRecordList>
              {loan.penaltyEntries.map((entry) => {
                const what =
                  entry.type === "ACCRUED" ? "Penalty charged" : `Waived: ${entry.reason ?? ""}`;
                return (
                  <MobileRecord
                    key={entry.id}
                    title={what}
                    subtitle={formatDateTime(entry.createdAt, loan.company.timezone)}
                    amount={formatPaise(decimalToPaise(entry.amount))}
                    amountClass={
                      entry.type === "WAIVED" ? "text-emerald-700 dark:text-emerald-300" : ""
                    }
                    amountCaption={`Instalment #${entry.instalment.number}`}
                    details={[
                      {
                        label: "Date and time",
                        value: formatDateTime(entry.createdAt, loan.company.timezone),
                      },
                      { label: "Instalment", value: `#${entry.instalment.number}` },
                      { label: "What happened", value: what, wide: true },
                      { label: "Amount", value: formatPaise(decimalToPaise(entry.amount)) },
                      { label: "By", value: entry.createdBy?.name ?? "System" },
                    ]}
                  />
                );
              })}
            </MobileRecordList>
          )}
          <div className="relative hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Date and time</th>
                  <th className="px-5 py-3 font-medium">Instalment</th>
                  <th className="px-5 py-3 font-medium">What happened</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                  <th className="px-5 py-3 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loan.penaltyEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      No penalty has been charged on this loan.
                    </td>
                  </tr>
                ) : (
                  loan.penaltyEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-5 py-3">
                        {formatDateTime(entry.createdAt, loan.company.timezone)}
                      </td>
                      <td className="px-5 py-3">#{entry.instalment.number}</td>
                      <td className="px-5 py-3">
                        {entry.type === "ACCRUED"
                          ? "Penalty charged"
                          : `Waived: ${entry.reason ?? ""}`}
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-medium ${entry.type === "WAIVED" ? "text-emerald-700 dark:text-emerald-300" : ""}`}
                      >
                        {formatPaise(decimalToPaise(entry.amount))}
                      </td>
                      <td className="px-5 py-3">{entry.createdBy?.name ?? "System"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {loan.additionalLoans.length > 0 && (
        <section
          aria-label="Additional financing"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="font-semibold">Additional financing given on this loan</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {loan.additionalLoans.map((extra) => (
              <li key={extra.id}>
                <Link
                  href={`/${home}/${extra.id}`}
                  className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                >
                  {extra.code}
                </Link>{" "}
                ({formatPaise(decimalToPaise(extra.principal))})
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-label="Restructuring history"
        className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="font-semibold">Restructuring history</h3>
        </div>
        {loan.restructures.length === 0 ? (
          <p className="px-5 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            This loan has not been restructured.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {loan.restructures.map((record) => (
              <li key={record.id} className="space-y-1 px-5 py-4 text-sm">
                <p className="font-medium">
                  {formatDate(record.restructuredOn.toISOString().slice(0, 10))} by{" "}
                  {record.authorisedBy.name}: {record.reason}
                </p>
                {record.fromInstalment !== null &&
                record.instalmentAmount !== null &&
                record.firstDueDate !== null ? (
                  <p className="text-slate-600 dark:text-slate-300">
                    From instalment #{record.fromInstalment}:{" "}
                    {formatPaise(decimalToPaise(record.instalmentAmount))},{" "}
                    {record.frequency ? frequencyLabels[record.frequency].toLowerCase() : ""}, first
                    on {formatDate(record.firstDueDate.toISOString().slice(0, 10))}. Principal then{" "}
                    {formatPaise(decimalToPaise(record.outstandingPrincipal))}; the principal and
                    interest rate were not changed.
                  </p>
                ) : (
                  <p className="text-slate-600 dark:text-slate-300">
                    Owed then: principal {formatPaise(decimalToPaise(record.outstandingPrincipal))},
                    interest {formatPaise(decimalToPaise(record.outstandingInterest))}, penalty{" "}
                    {formatPaise(decimalToPaise(record.outstandingPenalty))}. New schedule:{" "}
                    {record.newInstalments} instalments, new interest{" "}
                    {formatPaise(decimalToPaise(record.newInterest))}
                    {record.carriedInterest ? " (old interest kept)" : " (old interest dropped)"}
                    {decimalToPaise(record.waivedPenalty) > 0
                      ? `, penalty waived ${formatPaise(decimalToPaise(record.waivedPenalty))}`
                      : ""}
                    .
                  </p>
                )}
                {record.notes && (
                  <p className="text-slate-500 dark:text-slate-400">Notes: {record.notes}</p>
                )}
                <details className="text-xs text-slate-500 dark:text-slate-400">
                  <summary className="cursor-pointer">Show the schedule before this change</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                    {record.previousSchedule}
                  </pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-label="Loan history"
        className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="font-semibold">Loan history</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Everything done to the loan itself. Payments and penalties have their own tables.
          </p>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {historyRows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"
            >
              <span>{historyLabels[row.action] ?? row.action}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {row.actor?.name ?? "System"} ·{" "}
                {formatDateTime(row.occurredAt, loan.company.timezone)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <LoanActions loanId={loan.id} notes={loan.notes ?? ""} canClose={canClose} />
    </div>
  );
}
