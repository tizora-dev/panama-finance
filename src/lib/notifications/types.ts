// Labels, colours and links for notifications. Safe to import in the browser.

import type { NotificationType } from "@/lib/notifications/rules";

export const notificationTypeLabels: Record<NotificationType, string> = {
  PAYMENT_DUE: "Payment due",
  PAYMENT_OVERDUE: "Payment overdue",
  MULTIPLE_MISSED: "Multiple missed",
  LOAN_MATURITY: "Loan maturity",
  PENDING_APPROVAL: "Pending approval",
  FOLLOW_UP: "Follow-up",
  PAYMENT_CONFIRMED: "Payment confirmed",
  PAYMENT_REJECTED: "Payment rejected",
};

export const notificationTypeStyles: Record<NotificationType, string> = {
  PAYMENT_DUE: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  PAYMENT_OVERDUE: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  MULTIPLE_MISSED: "bg-red-200 text-red-900 dark:bg-red-900/60 dark:text-red-200",
  LOAN_MATURITY: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  PENDING_APPROVAL: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  FOLLOW_UP: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
  PAYMENT_CONFIRMED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  PAYMENT_REJECTED: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
};

export const notificationTypes = Object.keys(notificationTypeLabels) as NotificationType[];

/** What a notification as shown in a list or the bell. */
export type NotificationItem = {
  id: string;
  companySlug: string;
  type: NotificationType;
  title: string;
  body: string;
  customerId: string | null;
  loanId: string | null;
  paymentId: string | null;
  /** YYYY-MM-DD or null */
  relatedDate: string | null;
  resolved: boolean;
  read: boolean;
  /** ISO time the alert was first raised. */
  createdAt: string;
};

/**
 * Where "Open" goes. The Owner opens the loan or the receipt; an Agent (who has no loan pages) opens
 * the customer.
 */
export function notificationHref(item: NotificationItem, role: "OWNER" | "AGENT"): string | null {
  if (item.paymentId) return `/payments/${item.paymentId}`;
  if (role === "OWNER" && item.loanId) return `/cash-loans/${item.loanId}`;
  if (item.customerId) return `/customers/${item.customerId}`;
  return null;
}
