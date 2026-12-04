"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

// Removing a file only hides it (it is kept, with who removed it and when). Owner only.

type Result = { ok: true } | { ok: false; error: string };

const schema = z.object({ attachmentId: z.string().trim().min(1).max(36) });

export async function removeAttachment(input: unknown): Promise<Result> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const owned = session.companies.filter((c) => c.role === "OWNER").map((c) => c.id);
  const attachment = await db.attachment.findFirst({
    where: { id: parsed.data.attachmentId, companyId: { in: owned }, removedAt: null },
    include: {
      loan: { select: { id: true, code: true } },
      payment: { select: { id: true, receiptNumber: true, loan: { select: { code: true } } } },
    },
  });
  if (!attachment) return { ok: false, error: "File not found." };

  await db.$transaction([
    db.attachment.update({
      where: { id: attachment.id },
      data: { removedAt: new Date(), removedById: session.userId },
    }),
    db.auditLog.create({
      data: {
        companyId: attachment.companyId,
        actorUserId: session.userId,
        action:
          attachment.kind === "LOAN_DOCUMENT" ? "loan.document_removed" : "payment.proof_removed",
        entityType: attachment.kind === "LOAN_DOCUMENT" ? "cash_loan" : "payment",
        entityId: attachment.loan?.id ?? attachment.payment?.id ?? null,
        details: JSON.stringify({
          code: attachment.loan?.code,
          receiptNumber: attachment.payment?.receiptNumber,
          loan: attachment.payment?.loan.code,
          label: attachment.label,
          fileName: attachment.fileName,
        }),
      },
    }),
  ]);

  revalidatePath(attachment.loan ? `/cash-loans/${attachment.loan.id}` : "/payments");
  if (attachment.payment) revalidatePath(`/payments/${attachment.payment.id}`);
  return { ok: true };
}
