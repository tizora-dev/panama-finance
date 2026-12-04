"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadBell, notificationWhere, type BellData } from "@/lib/notifications/visible";

// Reading an alert only records that this user has seen it. Everyone's own "read" is separate.

type Failure = { ok: false; error: string };

/** Unread counts and the newest alerts for the bell. Called by the page header every minute or so. */
export async function fetchBell(): Promise<{ ok: true; bell: Record<string, BellData> } | Failure> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  return { ok: true, bell: await loadBell(session) };
}

const markSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(36)).min(1).max(500),
  read: z.boolean(),
});

/** Marks some alerts read (or unread again) for the signed-in user. Only alerts they may see. */
export async function markNotifications(input: unknown): Promise<{ ok: true } | Failure> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = markSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const allowed: string[] = [];
  for (const company of session.companies) {
    const rows = await db.notification.findMany({
      where: { AND: [await notificationWhere(session, company), { id: { in: parsed.data.ids } }] },
      select: { id: true },
    });
    allowed.push(...rows.map((row) => row.id));
  }
  if (allowed.length === 0) return { ok: true };

  if (parsed.data.read) {
    await db.notificationRead.createMany({
      data: allowed.map((notificationId) => ({ notificationId, userId: session.userId })),
      skipDuplicates: true,
    });
  } else {
    await db.notificationRead.deleteMany({
      where: { userId: session.userId, notificationId: { in: allowed } },
    });
  }
  revalidatePath("/notifications");
  return { ok: true };
}

const allSchema = z.object({ companySlug: z.string().trim().min(1).max(64) });

/** Marks every open alert of one company as read for the signed-in user. */
export async function markAllNotificationsRead(input: unknown): Promise<{ ok: true } | Failure> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = allSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const company = session.companies.find((item) => item.slug === parsed.data.companySlug);
  if (!company) return { ok: false, error: "You do not have access to this company." };

  const rows = await db.notification.findMany({
    where: {
      AND: [
        await notificationWhere(session, company),
        { resolvedAt: null, reads: { none: { userId: session.userId } } },
      ],
    },
    select: { id: true },
  });
  if (rows.length > 0) {
    await db.notificationRead.createMany({
      data: rows.map((row) => ({ notificationId: row.id, userId: session.userId })),
      skipDuplicates: true,
    });
  }
  revalidatePath("/notifications");
  return { ok: true };
}
