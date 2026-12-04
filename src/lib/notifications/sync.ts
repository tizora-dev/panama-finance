// Brings a company's notifications up to date with its loans and payments.
//
// Safe to run any number of times and from several places at once: alerts are matched by their key,
// a new one is created only if its key is missing, and one whose cause has gone is marked resolved.
// Never throws: a failure here must not stop the page that asked for it from loading.

import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";
import type { PaymentMethod } from "@/lib/payments/methods";
import {
  buildCandidates,
  DECISION_DAYS,
  defaultNotificationSettings,
  type Candidate,
  type NotificationSettings,
} from "@/lib/notifications/rules";

/** Pages ask for an update often; do the work at most this often per company. */
const SYNC_EVERY_MS = 5 * 60 * 1000;

/** Types worked out by this sync. */
const MANAGED = [
  "PAYMENT_DUE",
  "PAYMENT_OVERDUE",
  "MULTIPLE_MISSED",
  "LOAN_MATURITY",
  "PENDING_APPROVAL",
  "FOLLOW_UP",
  "PAYMENT_CONFIRMED",
  "PAYMENT_REJECTED",
] as const;

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function syncNotifications(
  companyId: string,
  options: { force?: boolean } = {},
): Promise<void> {
  try {
    const company = await db.company.findUnique({
      where: { id: companyId },
      select: { timezone: true, notificationsSyncedAt: true },
    });
    if (!company) return;

    const now = new Date();
    if (!options.force) {
      // Only one request wins the right to do the work.
      const claimed = await db.company.updateMany({
        where: {
          id: companyId,
          OR: [
            { notificationsSyncedAt: null },
            { notificationsSyncedAt: { lt: new Date(now.getTime() - SYNC_EVERY_MS) } },
          ],
        },
        data: { notificationsSyncedAt: now },
      });
      if (claimed.count === 0) return;
    } else {
      await db.company.update({ where: { id: companyId }, data: { notificationsSyncedAt: now } });
    }

    const today = todayIn(company.timezone);
    const settings = await loadNotificationSettings(companyId);
    const decidedSince = new Date(now.getTime() - DECISION_DAYS * 24 * 60 * 60 * 1000);
    const [loans, pending, followUps, decided] = await Promise.all([
      db.cashLoan.findMany({
        where: { companyId, status: { in: ["ACTIVE", "OVERDUE"] } },
        select: {
          id: true,
          code: true,
          customer: { select: { id: true, name: true, code: true } },
          instalments: {
            where: { supersededAt: null },
            select: {
              number: true,
              dueDate: true,
              expectedAmount: true,
              amountReceived: true,
              penalty: true,
            },
          },
        },
      }),
      db.payment.findMany({
        where: { companyId, status: "PENDING" },
        select: {
          id: true,
          receiptNumber: true,
          amount: true,
          method: true,
          reference: true,
          customer: { select: { id: true, name: true } },
          loan: { select: { code: true } },
          enteredBy: { select: { name: true } },
        },
      }),
      db.followUp.findMany({
        where: { companyId, status: "OPEN" },
        select: {
          id: true,
          dueDate: true,
          note: true,
          assignedToId: true,
          assignedTo: { select: { name: true } },
          customer: { select: { id: true, name: true, code: true } },
        },
      }),
      db.payment.findMany({
        where: {
          companyId,
          status: { in: ["CONFIRMED", "BOUNCED"] },
          decidedAt: { gte: decidedSince },
        },
        select: {
          id: true,
          receiptNumber: true,
          amount: true,
          status: true,
          decisionNote: true,
          enteredById: true,
          decidedById: true,
          customer: { select: { id: true, name: true } },
          loan: { select: { code: true } },
          decidedBy: { select: { name: true } },
        },
      }),
    ]);

    const candidates = buildCandidates({
      settings,
      today,
      loans: loans.map((loan) => ({
        id: loan.id,
        code: loan.code,
        customerId: loan.customer.id,
        customerName: loan.customer.name,
        customerCode: loan.customer.code,
        instalments: loan.instalments.map((item) => ({
          number: item.number,
          dueDate: item.dueDate.toISOString().slice(0, 10),
          expectedPaise: decimalToPaise(item.expectedAmount),
          receivedPaise: decimalToPaise(item.amountReceived),
          penaltyPaise: decimalToPaise(item.penalty),
        })),
      })),
      pendingPayments: pending.map((payment) => ({
        id: payment.id,
        receiptNumber: payment.receiptNumber,
        amountPaise: decimalToPaise(payment.amount),
        method: payment.method as PaymentMethod,
        reference: payment.reference,
        customerId: payment.customer.id,
        customerName: payment.customer.name,
        loanCode: payment.loan.code,
        enteredByName: payment.enteredBy.name,
      })),
      followUps: followUps.map((item) => ({
        id: item.id,
        customerId: item.customer.id,
        customerName: item.customer.name,
        customerCode: item.customer.code,
        dueDate: item.dueDate.toISOString().slice(0, 10),
        note: item.note,
        assignedToId: item.assignedToId,
        assignedToName: item.assignedTo.name,
      })),
      // Only a decision made by somebody other than the person who entered the payment is news.
      decidedPayments: decided
        .filter((payment) => payment.decidedById && payment.decidedById !== payment.enteredById)
        .map((payment) => ({
          id: payment.id,
          receiptNumber: payment.receiptNumber,
          amountPaise: decimalToPaise(payment.amount),
          customerId: payment.customer.id,
          customerName: payment.customer.name,
          loanCode: payment.loan.code,
          enteredById: payment.enteredById,
          decidedByName: payment.decidedBy?.name ?? "the Owner",
          confirmed: payment.status === "CONFIRMED",
          note: payment.decisionNote,
        })),
    });

    const existing = await db.notification.findMany({
      where: { companyId, type: { in: [...MANAGED] } },
      select: { id: true, key: true, title: true, body: true, resolvedAt: true },
    });
    const byKey = new Map(existing.map((row) => [row.key, row]));
    const wanted = new Map<string, Candidate>(candidates.map((item) => [item.key, item]));

    const create = candidates.filter((item) => !byKey.has(item.key));
    if (create.length > 0) {
      await db.notification.createMany({
        data: create.map((item) => ({
          companyId,
          type: item.type,
          key: item.key,
          title: item.title,
          body: item.body,
          customerId: item.customerId,
          loanId: item.loanId,
          paymentId: item.paymentId,
          userId: item.userId,
          relatedDate: item.relatedDate ? toDate(item.relatedDate) : null,
        })),
        skipDuplicates: true,
      });
    }

    for (const item of candidates) {
      const row = byKey.get(item.key);
      if (!row) continue;
      const reopen = row.resolvedAt !== null;
      if (!reopen && row.title === item.title && row.body === item.body) continue;
      await db.notification.update({
        where: { id: row.id },
        data: {
          title: item.title,
          body: item.body,
          relatedDate: item.relatedDate ? toDate(item.relatedDate) : null,
          resolvedAt: null,
        },
      });
      // Something that comes back is new again for everybody.
      if (reopen) await db.notificationRead.deleteMany({ where: { notificationId: row.id } });
    }

    const gone = existing.filter((row) => row.resolvedAt === null && !wanted.has(row.key));
    if (gone.length > 0) {
      await db.notification.updateMany({
        where: { id: { in: gone.map((row) => row.id) } },
        data: { resolvedAt: now },
      });
    }
  } catch (error) {
    console.error("Notification update failed:", error instanceof Error ? error.message : error);
  }
}

/** Updates every company in the list (each at most once every few minutes). */
export async function syncNotificationsFor(companyIds: string[]): Promise<void> {
  for (const companyId of companyIds) await syncNotifications(companyId);
}

/** The company's notification settings, or the defaults when the Owner has not saved any. */
export async function loadNotificationSettings(companyId: string): Promise<NotificationSettings> {
  const row = await db.notificationSetting.findUnique({ where: { companyId } });
  if (!row) return defaultNotificationSettings;
  return {
    dueDaysAhead: row.dueDaysAhead,
    missedThreshold: row.missedThreshold,
    maturityDaysAhead: row.maturityDaysAhead,
    dueEnabled: row.dueEnabled,
    overdueEnabled: row.overdueEnabled,
    missedEnabled: row.missedEnabled,
    maturityEnabled: row.maturityEnabled,
    pendingEnabled: row.pendingEnabled,
    followUpEnabled: row.followUpEnabled,
    decisionEnabled: row.decisionEnabled,
  };
}
