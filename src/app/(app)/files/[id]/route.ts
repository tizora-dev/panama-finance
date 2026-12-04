import type { NextRequest } from "next/server";
import { paymentAccessWhere } from "@/lib/access";
import { readStoredFile } from "@/lib/attachments/storage";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

// Opens one stored file. Files are not reachable by their address on disk; this is the only door, and it
// checks who is asking every time.
//   Loan document: the Owner of that company.
//   Payment proof: anyone who may open that payment's receipt.

export const dynamic = "force-dynamic";

const refuse = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest, context: RouteContext<"/files/[id]">) {
  const { id } = await context.params;
  const session = await getSession();
  if (!session) return refuse("Please sign in again.", 401);

  const attachment = await db.attachment.findFirst({ where: { id, removedAt: null } });
  if (!attachment) return refuse("File not found.", 404);

  let allowed = false;
  if (attachment.kind === "LOAN_DOCUMENT") {
    allowed = session.companies.some(
      (company) => company.id === attachment.companyId && company.role === "OWNER",
    );
  } else if (attachment.paymentId) {
    const payment = await db.payment.findFirst({
      where: { AND: [{ id: attachment.paymentId }, paymentAccessWhere(session, "receipt")] },
      select: { id: true },
    });
    allowed = payment !== null;
  }
  // The same answer for "not yours" and "not there", so nobody can probe for files.
  if (!allowed) return refuse("File not found.", 404);

  let bytes: Buffer;
  try {
    bytes = await readStoredFile(attachment.storedName);
  } catch {
    return refuse("The file is missing from storage.", 404);
  }

  const download = request.nextUrl.searchParams.get("download") === "1";
  const encoded = encodeURIComponent(attachment.fileName);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${attachment.fileName.replace(/"/g, "")}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
