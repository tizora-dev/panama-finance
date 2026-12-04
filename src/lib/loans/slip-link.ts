import { headers } from "next/headers";
import { linkToken, RECEIPT_LINK_DAYS, type LinkKind } from "@/lib/payments/receipt-link";
import type { slipPdf } from "@/lib/payments/receipt-pdf";

/** The address of a slip PDF: a short path for the Owner, and the message with the full link added. */
export async function slipLink(input: {
  kind: Exclude<LinkKind, "receipt-link">;
  id: string;
  message: string;
  name: string;
}) {
  const request = await headers();
  const site =
    process.env.APP_URL?.replace(/\/+$/, "") ||
    `${request.get("x-forwarded-proto") ?? "http"}://${request.get("host")}`;
  const folder = input.kind === "loan-slip-link" ? "loan" : "refinance";
  const path = `/r/${folder}/${linkToken(input.kind, input.id)}`;
  return {
    path,
    message: `${input.message}

${input.name} PDF (link works for ${RECEIPT_LINK_DAYS} days):
${site}${path}`,
  };
}

/** The PDF as a response, with headers that keep it out of caches and search engines. */
export function pdfResponse(pdf: ReturnType<typeof slipPdf> | null, name: string): Response {
  if (!pdf) {
    return new Response("This link is not valid or has expired. Please ask for a new slip.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name.replace(/[^A-Za-z0-9.-]/g, "")}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}
