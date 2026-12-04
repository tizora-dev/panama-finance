"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

// Saved messages are written and removed by the Owner of each company, for that company only.

export type MessageResult = { ok: true } | { ok: false; error: string };

const saveSchema = z.object({
  companySlug: z.string().trim().min(1).max(64),
  /** Empty for a new message. */
  id: z.string().trim().max(36).optional(),
  title: z.string().trim().min(1, "Enter a name for the message.").max(100),
  body: z
    .string()
    .trim()
    .min(1, "Write the message.")
    .max(2000, "A message can be at most 2,000 characters."),
});

async function ownedCompany(slug: string) {
  const session = await getSession();
  if (!session) return null;
  const company = session.companies.find((item) => item.slug === slug && item.role === "OWNER");
  return company ? { company, userId: session.userId } : null;
}

export async function saveMessage(input: unknown): Promise<MessageResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const { companySlug, id, title, body } = parsed.data;
  const access = await ownedCompany(companySlug);
  if (!access) return { ok: false, error: "Only the Owner of this company can save messages." };
  const companyId = access.company.id;

  let messageId = id;
  if (id) {
    const changed = await db.messageTemplate.updateMany({
      where: { id, companyId },
      data: { title, body },
    });
    if (changed.count === 0) return { ok: false, error: "This message no longer exists." };
  } else {
    const row = await db.messageTemplate.create({ data: { companyId, title, body } });
    messageId = row.id;
  }
  await db.auditLog.create({
    data: {
      companyId,
      actorUserId: access.userId,
      action: id ? "message.updated" : "message.created",
      entityType: "MessageTemplate",
      entityId: messageId,
      details: JSON.stringify({ title }),
    },
  });
  revalidatePath("/");
  return { ok: true };
}

export async function deleteMessage(input: unknown): Promise<MessageResult> {
  const parsed = z
    .object({ companySlug: z.string().min(1).max(64), id: z.string().min(1).max(36) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Refresh the page and try again." };
  const access = await ownedCompany(parsed.data.companySlug);
  if (!access) return { ok: false, error: "Only the Owner of this company can delete messages." };
  const companyId = access.company.id;

  const row = await db.messageTemplate.findFirst({ where: { id: parsed.data.id, companyId } });
  if (!row) return { ok: false, error: "This message no longer exists." };
  await db.messageTemplate.deleteMany({ where: { id: row.id, companyId } });
  await db.auditLog.create({
    data: {
      companyId,
      actorUserId: access.userId,
      action: "message.deleted",
      entityType: "MessageTemplate",
      entityId: row.id,
      details: JSON.stringify({ title: row.title }),
    },
  });
  revalidatePath("/");
  return { ok: true };
}
