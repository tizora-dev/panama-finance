// Who may see which notification. Same idea as lib/access.ts:
//   Owner:  every notification of the company.
//   Agent:  only alerts about customers assigned to them, and only the kinds they may act on
//           (due / overdue / multiple missed need the "Use the Collections list" permission).
//           Maturity and pending-approval alerts are for the Owner.

import type { Prisma } from "@/generated/prisma/client";
import type { AppSession } from "@/lib/auth";
import { db } from "@/lib/db";
import type { NotificationType } from "@/lib/notifications/rules";
import { syncNotifications } from "@/lib/notifications/sync";
import type { NotificationItem } from "@/lib/notifications/types";

const COLLECTION_TYPES: NotificationType[] = ["PAYMENT_DUE", "PAYMENT_OVERDUE", "MULTIPLE_MISSED"];

type SessionCompany = AppSession["companies"][number];

/** Alerts meant for one person only: a payment decision, and a follow-up set for them. */
const PERSONAL_TYPES: NotificationType[] = ["PAYMENT_CONFIRMED", "PAYMENT_REJECTED", "FOLLOW_UP"];

/** The filter for the notifications this user may see in one company. */
export async function notificationWhere(
  session: AppSession,
  company: SessionCompany,
): Promise<Prisma.NotificationWhereInput> {
  // Alerts meant for somebody else are never shown, to anyone. The Owner sees every follow-up.
  const mine: Prisma.NotificationWhereInput = { userId: session.userId };
  if (company.role === "OWNER") {
    return {
      companyId: company.id,
      OR: [{ type: { notIn: ["PAYMENT_CONFIRMED", "PAYMENT_REJECTED"] } }, mine],
    };
  }

  const assigned = await db.customerAssignment.findMany({
    where: { companyId: company.id, agentId: session.userId, endedAt: null },
    select: { customerId: true },
  });
  const customerIds = assigned.map((row) => row.customerId);
  return {
    companyId: company.id,
    OR: [
      ...(company.permissions.useCollections
        ? [{ type: { in: COLLECTION_TYPES }, customerId: { in: customerIds } }]
        : []),
      { type: { in: PERSONAL_TYPES }, ...mine },
    ],
  };
}

export type BellData = { unread: number; latest: NotificationItem[] };

/** Number of unread alerts and the newest few, for each of the user's companies. */
export async function loadBell(session: AppSession): Promise<Record<string, BellData>> {
  const result: Record<string, BellData> = {};
  for (const company of session.companies) {
    await syncNotifications(company.id);
    const where: Prisma.NotificationWhereInput = {
      AND: [
        await notificationWhere(session, company),
        { resolvedAt: null, reads: { none: { userId: session.userId } } },
      ],
    };
    const [unread, latest] = await Promise.all([
      db.notification.count({ where }),
      db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 5 }),
    ]);
    result[company.slug] = {
      unread,
      latest: latest.map((row) => toItem(row, company.slug, false)),
    };
  }
  return result;
}

type Row = Prisma.NotificationGetPayload<object>;

export function toItem(row: Row, companySlug: string, read: boolean): NotificationItem {
  return {
    id: row.id,
    companySlug,
    type: row.type,
    title: row.title,
    body: row.body,
    customerId: row.customerId,
    loanId: row.loanId,
    paymentId: row.paymentId,
    relatedDate: row.relatedDate ? row.relatedDate.toISOString().slice(0, 10) : null,
    resolved: row.resolvedAt !== null,
    read,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The most recent notifications (open and resolved) for every company of the user, newest first. */
export async function loadNotifications(
  session: AppSession,
  perCompanyLimit = 500,
): Promise<NotificationItem[]> {
  const items: NotificationItem[] = [];
  for (const company of session.companies) {
    await syncNotifications(company.id, { force: true });
    const rows = await db.notification.findMany({
      where: await notificationWhere(session, company),
      orderBy: { createdAt: "desc" },
      take: perCompanyLimit,
      include: { reads: { where: { userId: session.userId }, select: { id: true } } },
    });
    for (const row of rows) items.push(toItem(row, company.slug, row.reads.length > 0));
  }
  return items;
}
