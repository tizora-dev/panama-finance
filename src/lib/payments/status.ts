export type PaymentStatus = "PENDING" | "CONFIRMED" | "REVERSED" | "BOUNCED";

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  PENDING: "Awaiting confirmation",
  CONFIRMED: "Confirmed",
  REVERSED: "Reversed",
  BOUNCED: "Rejected",
};

export const paymentStatusStyles: Record<PaymentStatus, string> = {
  PENDING: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  CONFIRMED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  REVERSED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  BOUNCED: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

/** Only a confirmed payment has changed a loan; the others carry no money. */
export const isMoneyIn = (status: PaymentStatus) => status === "CONFIRMED";
