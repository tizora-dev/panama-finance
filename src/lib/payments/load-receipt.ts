// Loads what a payment slip needs, for the receipt page and both PDF links.

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { loadShortInstalments } from "@/lib/loans/reducing-sync";
import { markShort, summarise, todayIn, withoutDues } from "@/lib/loans/summary";
import { decimalToPaise } from "@/lib/money";
import { receiptPdf } from "@/lib/payments/receipt-pdf";
import { buildReceiptSlip } from "@/lib/payments/receipt-slip";
import { formatDateTime } from "@/lib/time";

/** The slip of the one payment matching `where` (the caller decides who may see it), or null. */
export async function loadReceiptSlip(where: Prisma.PaymentWhereInput) {
  const payment = await db.payment.findFirst({
    where,
    include: {
      company: { select: { name: true, timezone: true } },
      customer: {
        select: {
          name: true,
          code: true,
          mobile: true,
          identification: true,
          address: true,
          area: true,
          landmark: true,
          postalCode: true,
          referenceName: true,
          referenceMobile: true,
          referenceRelation: true,
          referenceIdentification: true,
        },
      },
      loan: {
        select: {
          code: true,
          status: true,
          instalments: {
            select: {
              number: true,
              dueDate: true,
              expectedAmount: true,
              amountReceived: true,
              penalty: true,
            },
          },
        },
      },
    },
  });
  if (!payment) return null;

  const zone = payment.company.timezone;
  const today = todayIn(zone);
  // Where the loan stands today (not on the day of this payment).
  const short = await loadShortInstalments([payment.cashLoanId], today);
  const worked = summarise(
    markShort(
      payment.loan.instalments.map((item) => ({
        number: item.number,
        dueDate: item.dueDate.toISOString().slice(0, 10),
        expectedPaise: decimalToPaise(item.expectedAmount),
        receivedPaise: decimalToPaise(item.amountReceived),
        penaltyPaise: decimalToPaise(item.penalty),
      })),
      short.get(payment.cashLoanId),
    ),
    today,
  );
  const slip = buildReceiptSlip({
    status: payment.status,
    isOpening: payment.isOpening,
    receiptNumber: payment.receiptNumber,
    paidAtText: formatDateTime(payment.paidAt, zone),
    loanCode: payment.loan.code,
    companyName: payment.company.name,
    customer: payment.customer,
    amountPaise: decimalToPaise(payment.amount),
    position: payment.loan.status === "SETTLED" ? withoutDues(worked) : worked,
  });
  return {
    slip,
    mobile: payment.customer.mobile,
    status: payment.status,
    isOpening: payment.isOpening,
    receiptNumber: payment.receiptNumber,
  };
}

/** The PDF as a response, with headers that keep it out of caches and search engines. */
export function receiptPdfResponse(
  receipt: NonNullable<Awaited<ReturnType<typeof loadReceiptSlip>>>,
): Response {
  const name = `receipt-${receipt.receiptNumber.replace(/[^A-Za-z0-9-]/g, "")}.pdf`;
  return new Response(new Uint8Array(receiptPdf(receipt.slip)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}
