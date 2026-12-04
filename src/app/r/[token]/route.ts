import type { NextRequest } from "next/server";
import { loadReceiptSlip, receiptPdfResponse } from "@/lib/payments/load-receipt";
import { readReceiptToken } from "@/lib/payments/receipt-link";

// The receipt PDF a customer opens from the link sent on WhatsApp. No sign-in: the signed link is
// the permission, and it is for that one receipt only.

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const id = readReceiptToken(token);
  const receipt = id ? await loadReceiptSlip({ id }) : null;
  if (!receipt) {
    return new Response("This link is not valid or has expired. Please ask for a new receipt.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return receiptPdfResponse(receipt);
}
