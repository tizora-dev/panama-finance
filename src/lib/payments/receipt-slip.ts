// The slip given to the customer for a payment: who paid, how much, where the loan stands and two
// signatures. No logo and no loan terms. The receipt page and the PDF are both made from this, so
// they always say the same thing.

import { formatDate, type LoanSummary } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

export type SlipRow = { label: string; value: string; strong?: boolean };

export type ReceiptSlip = {
  /** Set when the money does not (or not yet) count, so the slip cannot pass as a receipt. */
  warning: string | null;
  /** Receipt number, date and loan number. */
  heading: SlipRow[];
  customer: { name: string; code: string; lines: string[] };
  reference: { title: string; lines: string[] };
  amount: string;
  /** Where the loan stands today. */
  rows: SlipRow[];
  companyName: string;
};

const warnings = {
  CONFIRMED: null,
  PENDING: "AWAITING CONFIRMATION: this is not a valid receipt yet.",
  BOUNCED: "REJECTED: this is not a valid receipt.",
  REVERSED: "REVERSED: this receipt is no longer valid.",
} as const;

const present = (values: (string | false | null | undefined)[]) =>
  values.filter((value): value is string => Boolean(value));

export type PartyDetails = {
  name: string;
  code: string;
  mobile: string;
  identification: string | null;
  address: string | null;
  area: string;
  landmark: string | null;
  postalCode: string | null;
  referenceName: string | null;
  referenceMobile: string | null;
  referenceRelation: string | null;
  referenceIdentification: string | null;
};

/**
 * The customer and reference blocks of every slip. Each detail has its line; "-" means it was not
 * filled in.
 */
export function partyBlocks(customer: PartyDetails) {
  return {
    customer: {
      name: customer.name,
      code: customer.code,
      lines: present([
        `Address: ${customer.address || "-"}`,
        customer.landmark,
        [customer.area, customer.postalCode].filter(Boolean).join(" - "),
        `Mobile: ${customer.mobile}`,
        `Cédula number: ${customer.identification || "-"}`,
      ]),
    },
    reference: {
      title: `Referred by: ${customer.referenceName || "-"}`,
      lines: [
        `Relation: ${customer.referenceRelation || "-"}`,
        `Mobile: ${customer.referenceMobile || "-"}`,
        `Cédula number: ${customer.referenceIdentification || "-"}`,
      ],
    },
  };
}

export function buildReceiptSlip(input: {
  status: keyof typeof warnings;
  isOpening: boolean;
  receiptNumber: string;
  paidAtText: string;
  loanCode: string;
  companyName: string;
  customer: PartyDetails;
  amountPaise: number;
  position: Pick<
    LoanSummary,
    | "totalReceivedPaise"
    | "outstandingPaise"
    | "overduePaise"
    | "nextDueDate"
    | "nextDuePaise"
    | "paidCount"
    | "totalCount"
  >;
}): ReceiptSlip {
  const { customer, position } = input;

  const rows: SlipRow[] = [
    { label: "Total received on this loan", value: formatPaise(position.totalReceivedPaise) },
    {
      label: "Balance outstanding today",
      value: formatPaise(position.outstandingPaise),
      strong: true,
    },
  ];
  if (position.overduePaise > 0) {
    rows.push({ label: "Of which overdue", value: formatPaise(position.overduePaise) });
  }
  rows.push(
    {
      label: "Next instalment due",
      value: position.nextDueDate
        ? `${formatDate(position.nextDueDate)} (${formatPaise(position.nextDuePaise)})`
        : "None",
    },
    { label: "Instalments paid", value: `${position.paidCount} of ${position.totalCount}` },
  );

  return {
    warning: input.isOpening ? "Opening entry: not a receipt." : warnings[input.status],
    heading: [
      { label: "Receipt No.", value: input.receiptNumber },
      { label: "Date", value: input.paidAtText },
      { label: "Loan No.", value: input.loanCode },
    ],
    ...partyBlocks(customer),
    amount: formatPaise(input.amountPaise),
    rows,
    companyName: input.companyName,
  };
}

/** The receipt as a short message, for WhatsApp (which cannot be given the PDF by a link). */
export function receiptMessage(slip: ReceiptSlip): string {
  const lines = [`${slip.companyName} - Payment receipt`];
  if (slip.warning) lines.push(slip.warning);
  lines.push(
    ...slip.heading.map((row) => `${row.label}: ${row.value}`),
    `Customer: ${slip.customer.name}`,
    `Amount received: ${slip.amount}`,
    ...slip.rows.map((row) => `${row.label}: ${row.value}`),
    "Thank you.",
  );
  return lines.join("\n");
}
