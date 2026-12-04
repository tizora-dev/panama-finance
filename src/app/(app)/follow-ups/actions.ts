"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { customerAccessWhere } from "@/lib/access";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";
import { syncNotifications } from "@/lib/notifications/sync";

// A follow-up is "contact this customer again on this date". An Owner may set one for any customer of
// their company, for themselves or for an agent; an Agent only for a customer assigned to them, for
// themselves. The person it is for gets a notification when the date arrives. Nothing is deleted:
// a follow-up is marked Done (with what came of it) or Cancelled.

type Failure = { ok: false; error: string };
export type FollowUpResult = { ok: true } | Failure;

const createSchema = z.object({
  customerId: z.string().trim().min(1).max(36),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the follow-up date."),
  note: z.string().trim().min(3, "Write what to follow up on.").max(500),
  assignedToId: z.string().trim().max(36).optional(),
});

export async function createFollowUp(input: unknown): Promise<FollowUpResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

  const customer = await db.customer.findFirst({
    where: { AND: [{ id: data.customerId }, customerAccessWhere(session)] },
    select: {
      id: true,
      companyId: true,
      name: true,
      code: true,
      company: { select: { timezone: true } },
    },
  });
  if (!customer) return { ok: false, error: "Customer not found." };
  const membership = session.companies.find((item) => item.id === customer.companyId);
  if (!membership) return { ok: false, error: "You do not have access to this company." };

  if (data.dueDate < todayIn(customer.company.timezone)) {
    return { ok: false, error: "The follow-up date cannot be in the past." };
  }

  // An agent can only set one for themselves. An Owner may choose any active member.
  let assignedToId = session.userId;
  if (membership.role === "OWNER" && data.assignedToId && data.assignedToId !== session.userId) {
    const member = await db.companyMembership.findFirst({
      where: { companyId: customer.companyId, userId: data.assignedToId, isActive: true },
      select: { userId: true },
    });
    if (!member) return { ok: false, error: "Choose a person from this company." };
    assignedToId = member.userId;
  }

  const created = await db.$transaction(async (tx) => {
    const followUp = await tx.followUp.create({
      data: {
        companyId: customer.companyId,
        customerId: customer.id,
        assignedToId,
        dueDate: new Date(`${data.dueDate}T00:00:00.000Z`),
        note: data.note,
        createdById: session.userId,
      },
    });
    await tx.auditLog.create({
      data: {
        companyId: customer.companyId,
        actorUserId: session.userId,
        action: "followup.created",
        entityType: "customer",
        entityId: customer.id,
        details: JSON.stringify({
          followUpId: followUp.id,
          customer: customer.code,
          dueDate: data.dueDate,
          assignedToId,
          note: data.note,
        }),
      },
    });
    return followUp;
  });

  await syncNotifications(customer.companyId, { force: true });
  revalidatePath(`/customers/${customer.id}`);
  revalidatePath("/notifications");
  void created;
  return { ok: true };
}

const closeSchema = z.object({
  followUpId: z.string().trim().min(1).max(36),
  outcome: z.string().trim().max(500).optional(),
});

async function closeFollowUp(
  input: unknown,
  status: "DONE" | "CANCELLED",
): Promise<FollowUpResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const followUp = await db.followUp.findFirst({
    where: {
      id: parsed.data.followUpId,
      companyId: { in: session.companies.map((company) => company.id) },
    },
    include: { customer: { select: { id: true, code: true } } },
  });
  if (!followUp) return { ok: false, error: "Follow-up not found." };
  if (followUp.status !== "OPEN") return { ok: false, error: "This follow-up is already closed." };

  const membership = session.companies.find((item) => item.id === followUp.companyId);
  const allowed =
    membership?.role === "OWNER" ||
    followUp.assignedToId === session.userId ||
    followUp.createdById === session.userId;
  if (!allowed) return { ok: false, error: "You cannot change this follow-up." };

  await db.$transaction([
    db.followUp.update({
      where: { id: followUp.id },
      data: {
        status,
        outcome: status === "DONE" ? parsed.data.outcome || null : null,
        completedAt: new Date(),
        completedById: session.userId,
      },
    }),
    db.auditLog.create({
      data: {
        companyId: followUp.companyId,
        actorUserId: session.userId,
        action: status === "DONE" ? "followup.done" : "followup.cancelled",
        entityType: "customer",
        entityId: followUp.customerId,
        details: JSON.stringify({
          followUpId: followUp.id,
          customer: followUp.customer.code,
          outcome: parsed.data.outcome || null,
        }),
      },
    }),
  ]);

  await syncNotifications(followUp.companyId, { force: true });
  revalidatePath(`/customers/${followUp.customerId}`);
  revalidatePath("/notifications");
  return { ok: true };
}

/** Marks a follow-up done, with what came of it. */
export async function completeFollowUp(input: unknown): Promise<FollowUpResult> {
  return closeFollowUp(input, "DONE");
}

/** Cancels a follow-up that is no longer needed. */
export async function cancelFollowUp(input: unknown): Promise<FollowUpResult> {
  return closeFollowUp(input, "CANCELLED");
}
