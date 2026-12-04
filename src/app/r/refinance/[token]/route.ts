import type { NextRequest } from "next/server";
import { loadRefinanceSlip } from "@/lib/loans/load-slip";
import { pdfResponse } from "@/lib/loans/slip-link";
import { readLinkToken } from "@/lib/payments/receipt-link";
import { slipPdf } from "@/lib/payments/receipt-pdf";

// The refinance slip PDF a customer opens from the link sent on WhatsApp. No sign-in: the signed link
// is the permission, and it is for that one slip only.

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const id = readLinkToken("refinance-slip-link", token);
  const data = id ? await loadRefinanceSlip({ topUps: { some: { id } } }, id) : null;
  return pdfResponse(
    data ? slipPdf(data.slip) : null,
    `refinance-slip-${data?.loanCode ?? ""}.pdf`,
  );
}
