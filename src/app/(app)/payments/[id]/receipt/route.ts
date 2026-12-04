import type { NextRequest } from "next/server";
import { paymentAccessWhere } from "@/lib/access";
import { getSession } from "@/lib/auth";
import { loadReceiptSlip, receiptPdfResponse } from "@/lib/payments/load-receipt";

// The payment slip as a PDF. The same people may open it as may open the receipt page.

export const dynamic = "force-dynamic";

function problem(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return problem("Please sign in again.", 401);

  const { id } = await context.params;
  const receipt = await loadReceiptSlip({
    AND: [{ id }, paymentAccessWhere(session, "receipt")],
  });
  return receipt ? receiptPdfResponse(receipt) : problem("Receipt not found.", 404);
}
