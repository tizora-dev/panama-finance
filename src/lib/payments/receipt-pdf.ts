// The payment, loan and refinance slips as a PDF: one A5 page that looks the same from a computer and from a phone, with
// nothing from the browser (menus, add-ons, screen recorders) on it.

import { jsPDF } from "jspdf";
import type { ReceiptSlip } from "@/lib/payments/receipt-slip";

/** The built-in font covers Latin text only; special spaces and dashes are made plain, the rest "?". */
const safe = (text: string) =>
  text
    .replace(/\s/g, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, "?");

export type PrintSlip = Pick<
  ReceiptSlip,
  "warning" | "heading" | "customer" | "reference" | "amount" | "rows" | "companyName"
> & {
  title: string;
  /** Heading over the customer block. */
  partyTitle: string;
  /** Words inside the box that holds the main amount. */
  amountLabel: string;
  note?: string;
};

export function receiptPdf(slip: ReceiptSlip): ArrayBuffer {
  return slipPdf({
    ...slip,
    title: "PAYMENT RECEIPT",
    partyTitle: "RECEIVED FROM",
    amountLabel: "AMOUNT RECEIVED",
  });
}

export function slipPdf(slip: PrintSlip): ArrayBuffer {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
  const width = pdf.internal.pageSize.getWidth(); // 148
  const height = pdf.internal.pageSize.getHeight(); // 210
  const left = 12;
  const right = width - left;
  const middle = width / 2;

  const font = (size: number, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
  };
  const grey = () => pdf.setTextColor(90, 90, 90);
  const ink = () => pdf.setTextColor(15, 23, 42);
  const line = (y: number, from = left, to = right, weight = 0.3) => {
    pdf.setLineWidth(weight);
    pdf.line(from, y, to, y);
  };
  const wrap = (text: string, max: number) => pdf.splitTextToSize(safe(text), max) as string[];

  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.5);
  pdf.rect(6, 6, width - 12, height - 12);

  // ---- heading: title on the left, number, date and loan on the right --------------------------
  ink();
  font(16, true);
  pdf.text(safe(slip.title), left, 18);
  let y = 14;
  for (const item of slip.heading) {
    font(9.5, true);
    pdf.text(safe(item.value), right, y, { align: "right" });
    const valueWidth = pdf.getTextWidth(safe(item.value));
    font(8.5);
    grey();
    pdf.text(safe(item.label), right - valueWidth - 2, y, { align: "right" });
    ink();
    y += 5;
  }
  line(y, left, right, 0.8);
  y += 6;

  if (slip.warning) {
    font(10, true);
    const text = wrap(slip.warning, right - left - 6);
    const boxHeight = text.length * 4.6 + 4;
    pdf.setLineWidth(0.6);
    pdf.rect(left, y - 2, right - left, boxHeight);
    pdf.text(text, middle, y + 3.2, { align: "center" });
    y += boxHeight + 4;
  }

  // ---- who paid, and who referred them ---------------------------------------------------------
  const columnWidth = (right - left) / 2 - 4;
  const column = (x: number, heading: string, title: string, lines: string[]) => {
    let top = y;
    font(8, true);
    pdf.text(heading, x, top);
    line(top + 2, x, x + columnWidth);
    top += 8;
    font(10.5, true);
    const name = wrap(title, columnWidth);
    pdf.text(name, x, top);
    top += name.length * 4.6 + 0.6;
    font(8.8);
    grey();
    for (const entry of lines) {
      const text = wrap(entry, columnWidth);
      pdf.text(text, x, top);
      top += text.length * 4.1;
    }
    ink();
    return top;
  };
  const customerEnd = column(
    left,
    slip.partyTitle,
    `${slip.customer.name} (${slip.customer.code})`,
    slip.customer.lines,
  );
  const referenceEnd = column(middle + 4, "REFERENCE", slip.reference.title, slip.reference.lines);
  y = Math.max(customerEnd, referenceEnd) + 5;

  // ---- the amount ------------------------------------------------------------------------------
  pdf.setLineWidth(0.7);
  pdf.rect(left, y, right - left, 16);
  font(9, true);
  pdf.text(safe(slip.amountLabel), left + 5, y + 9.6);
  font(21, true);
  pdf.text(safe(slip.amount), right - 5, y + 11, { align: "right" });
  y += 23;

  // A slip with many lines sets them a little closer, so it stays on one page.
  const step = slip.rows.length > 6 ? 5.8 : 6.6;
  for (const row of slip.rows) {
    font(9.5, row.strong);
    if (!row.strong) grey();
    pdf.text(safe(row.label), left, y);
    ink();
    // A long value (for example the payment plan) runs onto more lines.
    const value = wrap(row.value, (right - left) * 0.64);
    pdf.text(value, right, y, { align: "right" });
    const extra = (value.length - 1) * 4.2;
    pdf.setDrawColor(200, 200, 200);
    line(y + extra + 2.2, left, right, 0.2);
    pdf.setDrawColor(30, 41, 59);
    y += extra + step;
  }
  if (slip.note) {
    font(8);
    grey();
    const text = wrap(slip.note, right - left);
    pdf.text(text, left, y + 1);
    ink();
    y += text.length * 3.6 + 2;
  }

  // ---- signatures, near the foot of the page ---------------------------------------------------
  const sign = Math.max(y + 18, height - 24);
  line(sign, left, left + 52);
  line(sign, right - 52, right);
  font(8);
  pdf.text("CUSTOMER SIGNATURE", left + 26, sign + 4.5, { align: "center" });
  pdf.text("AUTHORISED SIGNATORY", right - 26, sign + 4.5, { align: "center" });
  pdf.text(safe(slip.companyName), right - 26, sign + 8.5, { align: "center", maxWidth: 52 });

  return pdf.output("arraybuffer");
}
