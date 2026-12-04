import type { NextRequest } from "next/server";
import { loadLoanSlip } from "@/lib/loans/load-slip";
import { pdfResponse } from "@/lib/loans/slip-link";
import { readLinkToken } from "@/lib/payments/receipt-link";
import { slipPdf } from "@/lib/payments/receipt-pdf";

// The loan slip PDF a customer opens from the link sent on WhatsApp. No sign-in: the signed link
// is the permission, and it is for that one slip only.

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const id = readLinkToken("loan-slip-link", token);
  const data = id ? await loadLoanSlip({ id }) : null;
  return pdfResponse(data ? slipPdf(data.slip) : null, `loan-slip-${data?.loanCode ?? ""}.pdf`);
}
