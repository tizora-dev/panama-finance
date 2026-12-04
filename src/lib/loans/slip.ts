// The short "loan slip" given to a customer when a loan is created and the money is handed over: the
// terms in a few lines (no instalment table), and the same words as a message to send. Pure functions.

import { formatDate } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

export type SlipLoan = {
  principalPaise: number;
  interestMethod: "FLAT" | "REDUCING";
  interestType: "FIXED_AMOUNT" | "PERCENT_OF_LOAN";
  /** The percentage typed for the loan, such as "10" or "10.000". */
  interestRate: string | null;
  interestPaise: number;
  totalPayablePaise: number;
  numberOfInstalments: number;
  instalmentPaise: number;
  frequency: "MONTHLY" | "TWICE_MONTHLY" | "WEEKLY" | "FORTNIGHTLY" | "CUSTOM";
  /** YYYY-MM-DD */
  firstDueDate: string;
};

/**
 * The loan as it was first given: money added later by top-ups is taken out again, so the original
 * slip keeps saying what the customer signed for. `firstCount` is the number of instalments saved
 * when the loan was created (null when unknown: it is then worked out from the instalment amount).
 */
export function originalTerms(
  loan: SlipLoan,
  topUps: { amountPaise: number; interestPaise: number }[],
  firstCount: number | null,
): SlipLoan {
  if (topUps.length === 0) return loan;
  const principalPaise =
    loan.principalPaise - topUps.reduce((sum, item) => sum + item.amountPaise, 0);
  if (loan.interestMethod === "REDUCING") return { ...loan, principalPaise };
  const added = topUps.reduce((sum, item) => sum + item.amountPaise + item.interestPaise, 0);
  const interestPaise =
    loan.interestPaise - topUps.reduce((sum, item) => sum + item.interestPaise, 0);
  const totalPayablePaise = loan.totalPayablePaise - added;
  return {
    ...loan,
    principalPaise,
    interestPaise,
    totalPayablePaise,
    numberOfInstalments: firstCount ?? Math.ceil(totalPayablePaise / loan.instalmentPaise),
  };
}

const periodWords = {
  WEEKLY: "week",
  FORTNIGHTLY: "2 weeks",
  MONTHLY: "month",
  TWICE_MONTHLY: "half month",
  CUSTOM: "instalment",
} as const;

/** "week", "2 weeks", "month" ... for "per ..." and "every ...". */
export function periodWord(frequency: SlipLoan["frequency"]): string {
  return periodWords[frequency];
}

/** "10" for "10.000", "12.5" for "12.500". */
export function cleanRate(rate: string | null): string {
  if (!rate) return "";
  return String(Number(rate));
}

export type SlipTerms = {
  /** One line about the interest. */
  interest: string;
  /** One line about what the customer pays. */
  payment: string;
  /** A line about the first payment date. */
  firstPayment: string;
};

export function slipTerms(loan: SlipLoan): SlipTerms {
  const period = periodWord(loan.frequency);
  const rate = cleanRate(loan.interestRate);
  let interest: string;
  let payment: string;
  if (loan.interestMethod === "REDUCING") {
    interest = `${rate}% per ${period}, on the unpaid balance`;
    payment = `${formatPaise(loan.instalmentPaise)} every ${period} (minimum). You can pay more; extra lowers the interest.`;
  } else {
    interest =
      loan.interestType === "PERCENT_OF_LOAN" && rate
        ? `${rate}% of the loan (${formatPaise(loan.interestPaise)} in total)`
        : `${formatPaise(loan.interestPaise)} in total`;
    payment = `${loan.numberOfInstalments} x ${formatPaise(loan.instalmentPaise)}, every ${period} (total ${formatPaise(loan.totalPayablePaise)})`;
  }
  return { interest, payment, firstPayment: formatDate(loan.firstDueDate) };
}

/** "Cheque no." for a cheque, "Transfer no." for a bank or online transfer. */
export function referenceLabel(method: string | undefined): string {
  return method === "CHEQUE" ? "Cheque no." : "Transfer no.";
}

/** A ready message to send to the customer when the money has been given. */
export function slipMessage(input: {
  customerName: string;
  loan: SlipLoan;
  /** Transfer or cheque reference, if there is one. */
  reference: string | null;
  /** How the money was given (CASH, CHEQUE, BANK_TRANSFER, ONLINE). */
  method?: string;
}): string {
  const terms = slipTerms(input.loan);
  const lines = [
    `Hello ${input.customerName}, your loan of ${formatPaise(input.loan.principalPaise)} is ready.`,
    input.reference ? `${referenceLabel(input.method)}: ${input.reference}` : null,
    "",
    `Interest: ${terms.interest}`,
    `Payment: ${terms.payment}`,
    `First payment: ${terms.firstPayment}`,
    "",
    "Thank you.",
  ];
  return lines.filter((line) => line !== null).join("\n");
}

/** The ready message for an appliance bought on instalments. */
export function applianceMessage(input: {
  customerName: string;
  product: string;
  financedPaise: number;
  loan: SlipLoan;
}): string {
  const terms = slipTerms(input.loan);
  return [
    `Hello ${input.customerName}, your ${input.product} is on instalments.`,
    "",
    `Amount financed: ${formatPaise(input.financedPaise)}`,
    `Finance charge: ${formatPaise(input.loan.interestPaise)}`,
    `Payment: ${terms.payment}`,
    `First payment: ${terms.firstPayment}`,
    "",
    "Thank you.",
  ].join("\n");
}

// ---- top-up slip --------------------------------------------------------------------------------

export type TopUpSlipInput = {
  amountPaise: number;
  /** The unpaid principal just before the top-up, and just after it. */
  balanceBeforePaise: number;
  balanceAfterPaise: number;
  /** The loan's own rate and the rate typed for this top-up (null: same as the loan). */
  loanRate: string | null;
  topUpRate: string | null;
  applies: "NEW_ONLY" | "WHOLE";
  frequency: SlipLoan["frequency"];
  instalmentPaise: number;
  /** YYYY-MM-DD: the first instalment that counts the new money. */
  firstDueDate: string;
};

export function topUpTerms(input: TopUpSlipInput): SlipTerms {
  const period = periodWord(input.frequency);
  const loanRate = cleanRate(input.loanRate);
  const newRate = cleanRate(input.topUpRate);
  let interest: string;
  if (!newRate) {
    interest = `${loanRate}% per ${period}, on the unpaid balance`;
  } else if (input.applies === "WHOLE") {
    interest = `${newRate}% per ${period}, on the whole unpaid balance`;
  } else {
    interest = `${loanRate}% per ${period} on the old balance, ${newRate}% per ${period} on the new money`;
  }
  return {
    interest,
    payment: `${formatPaise(input.instalmentPaise)} every ${period} (minimum). You can pay more; extra lowers the interest.`,
    firstPayment: formatDate(input.firstDueDate),
  };
}

/** A ready message to send to the customer when more money has been added to the loan. */
export function topUpMessage(input: {
  customerName: string;
  loanCode: string;
  top: TopUpSlipInput;
  method?: string;
  reference: string | null;
}): string {
  const terms = topUpTerms(input.top);
  const lines = [
    `Hello ${input.customerName}, ${formatPaise(input.top.amountPaise)} has been added to your loan ${input.loanCode}.`,
    input.reference ? `${referenceLabel(input.method)}: ${input.reference}` : null,
    "",
    `New balance: ${formatPaise(input.top.balanceAfterPaise)} (before ${formatPaise(input.top.balanceBeforePaise)} + ${formatPaise(input.top.amountPaise)})`,
    `Interest: ${terms.interest}`,
    `Payment: ${terms.payment}`,
    `Next payment: ${terms.firstPayment}`,
    "",
    "Thank you.",
  ];
  return lines.filter((line) => line !== null).join("\n");
}

// ---- top-up slip, flat-interest loan ------------------------------------------------------------

export type FlatTopUpSlipInput = {
  amountPaise: number;
  /** The interest on the new money, and the percentage typed for it (null: given as an amount). */
  interestPaise: number;
  rate: string | null;
  /** All that was still to be paid just before the top-up. */
  balanceBeforePaise: number;
  frequency: SlipLoan["frequency"];
  instalmentPaise: number;
  instalmentsLeft: number;
  /** YYYY-MM-DD: the first instalment that counts the new money. */
  firstDueDate: string;
};

export function flatTopUpTerms(
  input: FlatTopUpSlipInput,
): SlipTerms & { balanceAfterPaise: number } {
  const period = periodWord(input.frequency);
  const rate = cleanRate(input.rate);
  return {
    balanceAfterPaise: input.balanceBeforePaise + input.amountPaise + input.interestPaise,
    interest: rate
      ? `${rate}% of the new money (${formatPaise(input.interestPaise)})`
      : `${formatPaise(input.interestPaise)} on the new money`,
    payment: `${formatPaise(input.instalmentPaise)} every ${period}, ${input.instalmentsLeft} instalments left; the last may be smaller`,
    firstPayment: formatDate(input.firstDueDate),
  };
}

/** The message for a top-up on a flat-interest loan. */
export function flatTopUpMessage(input: {
  customerName: string;
  loanCode: string;
  top: FlatTopUpSlipInput;
  method?: string;
  reference: string | null;
}): string {
  const terms = flatTopUpTerms(input.top);
  const lines = [
    `Hello ${input.customerName}, ${formatPaise(input.top.amountPaise)} has been added to your loan ${input.loanCode}.`,
    input.reference ? `${referenceLabel(input.method)}: ${input.reference}` : null,
    "",
    `Interest: ${terms.interest}`,
    `Balance to pay: ${formatPaise(terms.balanceAfterPaise)} (before ${formatPaise(input.top.balanceBeforePaise)} + ${formatPaise(input.top.amountPaise)} + interest ${formatPaise(input.top.interestPaise)})`,
    `Payment: ${terms.payment}`,
    `Next payment: ${terms.firstPayment}`,
    "",
    "Thank you.",
  ];
  return lines.filter((line) => line !== null).join("\n");
}

export type SettlementSlipInput = {
  customerName: string;
  /** The loan that was settled. */
  oldCode: string;
  owedPaise: number;
  /** The new loan made from the agreed figure. */
  loan: SlipLoan;
};

/** The message sent to the customer after a settlement. */
export function settlementMessage(input: SettlementSlipInput): string {
  const terms = slipTerms(input.loan);
  return [
    `Hello ${input.customerName}, we have agreed to settle your loan ${input.oldCode}.`,
    "",
    `Total that was due: ${formatPaise(input.owedPaise)}`,
    `Agreed amount: ${formatPaise(input.loan.principalPaise)}`,
    `Interest: ${terms.interest}`,
    `Payment: ${terms.payment}`,
    `First payment: ${terms.firstPayment}`,
    "",
    "Thank you.",
  ].join("\n");
}
