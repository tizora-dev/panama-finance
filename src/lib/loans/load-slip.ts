// What the loan slip and the refinance slip say. Used by the slip pages and by their PDFs, so both
// always show the same figures.

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { reducingRowsFor } from "@/lib/loans/reducing-sync";
import {
  applianceMessage,
  flatTopUpMessage,
  flatTopUpTerms,
  originalTerms,
  referenceLabel,
  settlementMessage,
  slipMessage,
  slipTerms,
  topUpMessage,
  topUpTerms,
  type FlatTopUpSlipInput,
  type SlipLoan,
  type TopUpSlipInput,
} from "@/lib/loans/slip";
import { formatDate, todayIn } from "@/lib/loans/summary";
import { currentTerms } from "@/lib/loans/terms";
import { decimalToPaise, formatPaise } from "@/lib/money";
import { methodLabels } from "@/lib/payments/methods";
import type { PrintSlip } from "@/lib/payments/receipt-pdf";
import { partyBlocks } from "@/lib/payments/receipt-slip";

export type LoanSlipData = {
  slip: PrintSlip;
  /** The ready words for the customer. */
  message: string;
  mobile: string;
  loanId: string;
  loanCode: string;
};

const customerSelect = {
  name: true,
  code: true,
  mobile: true,
  identification: true,
  address: true,
  landmark: true,
  area: true,
  postalCode: true,
  referenceName: true,
  referenceMobile: true,
  referenceRelation: true,
  referenceIdentification: true,
} as const;

function createdInstalments(details: string | null | undefined): number | null {
  try {
    const count = (JSON.parse(details ?? "{}") as { instalments?: unknown }).instalments;
    return typeof count === "number" && count > 0 ? count : null;
  } catch {
    return null;
  }
}

export async function loadLoanSlip(where: Prisma.CashLoanWhereInput): Promise<LoanSlipData | null> {
  const loan = await db.cashLoan.findFirst({
    where,
    include: {
      company: { select: { name: true } },
      settlementOf: { include: { oldLoan: { select: { code: true } } } },
      topUps: { select: { amount: true, interestAmount: true } },
      customer: { select: customerSelect },
    },
  });
  if (!loan) return null;

  // Money added later has its own top-up slip; this one shows the loan as it was first given.
  const created =
    loan.topUps.length > 0
      ? await db.auditLog.findFirst({
          where: {
            companyId: loan.companyId,
            entityType: "cash_loan",
            entityId: loan.id,
            action: "loan.created",
          },
          select: { details: true },
        })
      : null;
  const firstCount = createdInstalments(created?.details);
  // Interest waived later on a flat loan does not change what the loan was when it was given.
  const waived =
    loan.interestMethod === "FLAT"
      ? await db.loanInstalment.aggregate({
          where: { loanId: loan.id, companyId: loan.companyId },
          _sum: { interestWaived: true },
        })
      : null;
  const waivedPaise = decimalToPaise(waived?._sum.interestWaived ?? 0);

  const current: SlipLoan = {
    principalPaise: decimalToPaise(loan.principal),
    interestMethod: loan.interestMethod,
    interestType: loan.interestType,
    interestRate: loan.interestRate === null ? null : loan.interestRate.toString(),
    interestPaise: decimalToPaise(loan.interestAmount) + waivedPaise,
    totalPayablePaise: decimalToPaise(loan.totalPayable) + waivedPaise,
    numberOfInstalments: loan.numberOfInstalments,
    instalmentPaise: decimalToPaise(loan.instalmentAmount),
    frequency: loan.frequency,
    firstDueDate: loan.firstDueDate.toISOString().slice(0, 10),
  };
  const terms = originalTerms(
    current,
    loan.topUps.map((item) => ({
      amountPaise: decimalToPaise(item.amount),
      interestPaise: item.interestAmount === null ? 0 : decimalToPaise(item.interestAmount),
    })),
    firstCount,
  );
  const lines = slipTerms(terms);
  const customer = loan.customer;
  // A settlement slip says what was owed and what was agreed; no money is given with it.
  const settled = loan.settlementOf;
  const owedPaise = settled
    ? decimalToPaise(settled.outstandingPrincipal) +
      decimalToPaise(settled.outstandingInterest) +
      decimalToPaise(settled.outstandingPenalty)
    : 0;
  const message = settled
    ? settlementMessage({
        customerName: customer.name,
        oldCode: settled.oldLoan.code,
        owedPaise,
        loan: terms,
      })
    : slipMessage({
        customerName: customer.name,
        loan: terms,
        reference: loan.disbursementReference,
        method: loan.disbursementMethod,
      });
  const rows: PrintSlip["rows"] = [];
  if (settled) {
    rows.push(
      { label: "Settlement of", value: settled.oldLoan.code },
      { label: "Total that was due", value: formatPaise(owedPaise) },
    );
  } else {
    rows.push({ label: "Given by", value: methodLabels[loan.disbursementMethod] });
  }
  if (loan.disbursementReference) {
    rows.push({
      label: referenceLabel(loan.disbursementMethod),
      value: loan.disbursementReference,
    });
  }
  rows.push(
    { label: "Interest", value: lines.interest },
    { label: "Payment", value: lines.payment },
    { label: "First payment", value: lines.firstPayment },
  );

  if (loan.kind === "APPLIANCE") {
    const product = [loan.applianceCategory, loan.applianceName].filter(Boolean).join(" - ") || "-";
    const money = (value: typeof loan.salePrice) =>
      value === null ? "-" : formatPaise(decimalToPaise(value));
    return {
      slip: {
        title: "APPLIANCE SLIP",
        warning: null,
        heading: [
          { label: "Account No.", value: loan.code },
          { label: "Date", value: formatDate(loan.disbursementDate.toISOString().slice(0, 10)) },
        ],
        partyTitle: "CUSTOMER",
        ...partyBlocks(customer),
        amountLabel: "AMOUNT FINANCED",
        amount: formatPaise(terms.principalPaise),
        rows: [
          { label: "Product", value: product },
          { label: "Serial number", value: loan.serialNumber || "-" },
          { label: "Sale price", value: money(loan.salePrice) },
          { label: "Down payment", value: money(loan.downPayment) },
          { label: "Finance charge", value: formatPaise(terms.interestPaise) },
          { label: "Payment", value: lines.payment },
          { label: "First payment", value: lines.firstPayment },
          {
            label: "Delivery date",
            value: loan.deliveryDate
              ? formatDate(loan.deliveryDate.toISOString().slice(0, 10))
              : "-",
          },
        ],
        companyName: loan.company.name,
      },
      message: applianceMessage({
        customerName: customer.name,
        product: loan.applianceName || "appliance",
        financedPaise: terms.principalPaise,
        loan: terms,
      }),
      mobile: customer.mobile,
      loanId: loan.id,
      loanCode: loan.code,
    };
  }

  return {
    slip: {
      title: settled ? "SETTLEMENT SLIP" : "LOAN SLIP",
      warning: null,
      heading: [
        { label: "Loan No.", value: loan.code },
        { label: "Date", value: formatDate(loan.disbursementDate.toISOString().slice(0, 10)) },
      ],
      partyTitle: "CUSTOMER",
      ...partyBlocks(customer),
      amountLabel: settled ? "AGREED AMOUNT" : "LOAN AMOUNT",
      amount: formatPaise(terms.principalPaise),
      rows,
      note:
        loan.topUps.length > 0
          ? "This slip shows the loan as it was first given. Money added later has its own refinance slip."
          : undefined,
      companyName: loan.company.name,
    },
    message,
    mobile: customer.mobile,
    loanId: loan.id,
    loanCode: loan.code,
  };
}

export async function loadRefinanceSlip(
  where: Prisma.CashLoanWhereInput,
  topUpId: string,
): Promise<LoanSlipData | null> {
  const loan = await db.cashLoan.findFirst({
    where,
    include: {
      instalments: { orderBy: { number: "asc" } },
      topUps: { orderBy: [{ givenOn: "asc" }, { createdAt: "asc" }] },
      restructures: true,
      company: { select: { name: true, timezone: true } },
      customer: { select: customerSelect },
    },
  });
  if (!loan) return null;
  const position = loan.topUps.findIndex((item) => item.id === topUpId);
  if (position < 0) return null;
  const top = loan.topUps[position];

  // The unpaid principal where this top-up starts, without it (and anything given after it), and with it.
  const today = todayIn(loan.company.timezone);
  const openingAt = (list: typeof loan.topUps, instalments = loan.instalments) =>
    reducingRowsFor({ ...loan, instalments, topUps: list }, today)?.find(
      (row) => row.number === top.fromInstalment,
    )?.openingPaise ?? 0;
  const topPaise = decimalToPaise(top.amount);
  const flat = loan.interestMethod === "FLAT";
  const upToThis = loan.topUps.slice(0, position + 1);
  let reducingAfter = flat ? 0 : openingAt(upToThis);
  // Paid off early, the later figures no longer show the balance when this money was given: work it
  // out without the payments made from the instalment before it.
  if (!flat && reducingAfter < topPaise) {
    reducingAfter = openingAt(
      upToThis,
      loan.instalments.map((item) =>
        item.number < top.fromInstalment - 1
          ? item
          : {
              ...item,
              principalPaid: "0" as unknown as typeof item.principalPaid,
              interestPaid: "0" as unknown as typeof item.interestPaid,
            },
      ),
    );
  }
  const firstDue = loan.instalments.find((item) => item.number === top.fromInstalment)?.dueDate;

  const input: TopUpSlipInput = {
    amountPaise: topPaise,
    balanceBeforePaise: reducingAfter - topPaise,
    balanceAfterPaise: reducingAfter,
    loanRate: loan.interestRate === null ? null : loan.interestRate.toString(),
    topUpRate: top.rate === null ? null : top.rate.toString(),
    applies: top.rateApplies,
    frequency: currentTerms(loan).frequency,
    // The instalment as it was after this top-up, not after a later one.
    instalmentPaise: decimalToPaise(
      currentTerms({ ...loan, topUps: loan.topUps.slice(0, position + 1) }).instalmentAmount,
    ),
    firstDueDate: (firstDue ?? loan.firstDueDate).toISOString().slice(0, 10),
  };
  // A flat loan kept these figures when the money was added.
  const flatInput: FlatTopUpSlipInput = {
    amountPaise: topPaise,
    interestPaise: top.interestAmount === null ? 0 : decimalToPaise(top.interestAmount),
    rate: top.rate === null ? null : top.rate.toString(),
    balanceBeforePaise: top.balanceBefore === null ? 0 : decimalToPaise(top.balanceBefore),
    frequency: input.frequency,
    instalmentPaise: input.instalmentPaise,
    instalmentsLeft: top.instalmentsLeft ?? 0,
    firstDueDate: input.firstDueDate,
  };
  const flatTerms = flatTopUpTerms(flatInput);
  const lines = flat ? flatTerms : topUpTerms(input);
  const afterPaise = flat ? flatTerms.balanceAfterPaise : input.balanceAfterPaise;
  const beforePaise = flat ? flatInput.balanceBeforePaise : input.balanceBeforePaise;
  const customer = loan.customer;
  const shared = {
    customerName: customer.name,
    loanCode: loan.code,
    method: top.method,
    reference: top.reference,
  };
  const message = flat
    ? flatTopUpMessage({ ...shared, top: flatInput })
    : topUpMessage({ ...shared, top: input });

  const rows: PrintSlip["rows"] = [{ label: "Given by", value: methodLabels[top.method] }];
  if (top.reference) rows.push({ label: referenceLabel(top.method), value: top.reference });
  rows.push({ label: flat ? "To pay before" : "Balance before", value: formatPaise(beforePaise) });
  if (flat) rows.push({ label: "Interest added", value: formatPaise(flatInput.interestPaise) });
  rows.push(
    { label: flat ? "To pay now" : "New balance", value: formatPaise(afterPaise), strong: true },
    { label: "Interest", value: lines.interest },
    { label: "Payment", value: lines.payment },
    { label: "Next payment", value: lines.firstPayment },
  );

  return {
    slip: {
      title: "REFINANCE SLIP",
      warning: null,
      heading: [
        { label: "Loan No.", value: loan.code },
        { label: "Date", value: formatDate(top.givenOn.toISOString().slice(0, 10)) },
      ],
      partyTitle: "CUSTOMER",
      ...partyBlocks(customer),
      amountLabel: "AMOUNT ADDED",
      amount: formatPaise(topPaise),
      rows,
      companyName: loan.company.name,
    },
    message,
    mobile: customer.mobile,
    loanId: loan.id,
    loanCode: loan.code,
  };
}
