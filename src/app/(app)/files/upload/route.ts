import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { paymentAccessWhere } from "@/lib/access";
import {
  cleanFileName,
  detectFileType,
  MAX_FILE_BYTES,
  MAX_FILES_PER_LOAN,
  MAX_FILES_PER_PAYMENT,
  PAYMENT_PROOF_LABEL,
} from "@/lib/attachments/rules";
import { saveFile } from "@/lib/attachments/storage";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

// Adds a file to a loan (a document) or to a payment (its proof). What decides whether it is allowed is
// the signed-in user and the file itself (its real type and size), never what the browser says.
//   Loan document: the Owner of the loan's company.
//   Payment proof: the Owner, or the Agent who entered that payment.

export const dynamic = "force-dynamic";

const refuse = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return refuse("Please sign in again.", 401);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("The upload could not be read. Try a smaller file.");
  }
  const kind = form.get("kind");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return refuse("Choose a file.");
  if (file.size > MAX_FILE_BYTES) {
    return refuse(`The file is too big. The most is ${MAX_FILE_BYTES / (1024 * 1024)} MB.`, 413);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectFileType(bytes);
  if (!type) return refuse("Only PDF, JPG, PNG or WEBP files are allowed.");

  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 300);
  const fileName = cleanFileName(file.name);

  if (kind === "LOAN_DOCUMENT") {
    const owned = session.companies.filter((c) => c.role === "OWNER").map((c) => c.id);
    const loan = await db.cashLoan.findFirst({
      where: { id: String(form.get("loanId") ?? ""), companyId: { in: owned } },
      select: { id: true, code: true, companyId: true },
    });
    if (!loan) return refuse("Loan not found.", 404);
    const existing = await db.attachment.count({ where: { loanId: loan.id, removedAt: null } });
    if (existing >= MAX_FILES_PER_LOAN) {
      return refuse(`A loan can hold at most ${MAX_FILES_PER_LOAN} files.`);
    }
    // A listed kind, or a type the Owner typed (for example "Passport"); at most 60 characters.
    const label =
      String(form.get("label") ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60) || "Other";

    const storedName = `${loan.companyId}/${randomUUID()}.${type.extension}`;
    await saveFile(storedName, bytes);
    const created = await db.attachment.create({
      data: {
        companyId: loan.companyId,
        kind: "LOAN_DOCUMENT",
        loanId: loan.id,
        label,
        fileName,
        storedName,
        mimeType: type.mime,
        sizeBytes: bytes.length,
        note: note || null,
        uploadedById: session.userId,
      },
    });
    await db.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.document_added",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({ code: loan.code, label, fileName }),
      },
    });
    return Response.json({ ok: true, id: created.id });
  }

  if (kind === "PAYMENT_PROOF") {
    const payment = await db.payment.findFirst({
      where: {
        AND: [{ id: String(form.get("paymentId") ?? "") }, paymentAccessWhere(session, "receipt")],
      },
      select: {
        id: true,
        companyId: true,
        receiptNumber: true,
        enteredById: true,
        loan: { select: { code: true } },
      },
    });
    if (!payment) return refuse("Payment not found.", 404);
    const member = session.companies.find((c) => c.id === payment.companyId);
    const allowed =
      member?.role === "OWNER" ||
      (member?.permissions.enterPayments === true && payment.enteredById === session.userId);
    if (!allowed) return refuse("You cannot add proof to this payment.", 403);
    const existing = await db.attachment.count({
      where: { paymentId: payment.id, removedAt: null },
    });
    if (existing >= MAX_FILES_PER_PAYMENT) {
      return refuse(`A payment can hold at most ${MAX_FILES_PER_PAYMENT} proofs.`);
    }

    const storedName = `${payment.companyId}/${randomUUID()}.${type.extension}`;
    await saveFile(storedName, bytes);
    const created = await db.attachment.create({
      data: {
        companyId: payment.companyId,
        kind: "PAYMENT_PROOF",
        paymentId: payment.id,
        label: PAYMENT_PROOF_LABEL,
        fileName,
        storedName,
        mimeType: type.mime,
        sizeBytes: bytes.length,
        note: note || null,
        uploadedById: session.userId,
      },
    });
    await db.auditLog.create({
      data: {
        companyId: payment.companyId,
        actorUserId: session.userId,
        action: "payment.proof_added",
        entityType: "payment",
        entityId: payment.id,
        details: JSON.stringify({
          receiptNumber: payment.receiptNumber,
          loan: payment.loan.code,
          fileName,
        }),
      },
    });
    return Response.json({ ok: true, id: created.id });
  }

  return refuse("Unknown upload.");
}
