// Writes a report to a PDF in the colours of the dashboard (deep green). Always A4, upright. A clean
// business look: the logo (no company name) on top, a large title, a "Statement for" box when the report is
// about a customer, headline figure boxes, a dark green header row, pale green stripes, figures lined up
// on the right and a bold totals row.

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { jsPDF } from "jspdf";
import autoTable, { type CellHookData } from "jspdf-autotable";
import { cellText } from "@/lib/reports/format";
import type { ReportDoc } from "@/lib/reports/types";

type Color = [number, number, number];

// The same greens as the app (blue-600 / 700 / 800 / 900 in globals.css are remapped to these).
const GREEN: Color = [13, 122, 79]; // #0d7a4f
const DEEP: Color = [10, 82, 55]; // #0a5237
const DARKEST: Color = [8, 65, 45]; // #08412d
const PALE: Color = [236, 253, 243]; // #ecfdf3
const MINT: Color = [169, 239, 199]; // #a9efc7
const STRIPE: Color = [244, 251, 247];
const LINE: Color = [200, 224, 211];
const TOTAL_FILL: Color = [211, 248, 225]; // #d3f8e1
const INK: Color = [20, 33, 28];
const MUTED: Color = [88, 105, 97];

/** Words in a status column and the colour they are written in. */
const STATUS_COLOURS: Record<string, Color> = {
  Overdue: [185, 28, 28],
  Rejected: [185, 28, 28],
  Reversed: [185, 28, 28],
  "Written off": [146, 64, 14],
  Settled: [15, 118, 110],
  "Part paid": [146, 64, 14],
  "Awaiting confirmation": [146, 64, 14],
  Restructured: [91, 33, 182],
  Active: [15, 118, 110],
  "Due today": [15, 118, 110],
  Completed: [21, 128, 61],
  Paid: [21, 128, 61],
  Received: [21, 128, 61],
  Closed: [88, 105, 97],
  Upcoming: [88, 105, 97],
};

let logoCache: { modified: number; data: string } | null = null;

/** The logo (public/logo.png) as data for the PDF, or null if the file is missing. Re-read when the file changes. */
function logoData(): string | null {
  try {
    const path = join(process.cwd(), "public", "logo.png");
    const modified = statSync(path).mtimeMs;
    if (!logoCache || logoCache.modified !== modified) {
      logoCache = {
        modified,
        data: `data:image/png;base64,${readFileSync(path).toString("base64")}`,
      };
    }
    return logoCache.data;
  } catch {
    return null;
  }
}

/** jsPDF's built-in font covers Latin text only; anything else is replaced so it never prints as garbage. */
const safe = (text: string) => text.replace(/[^\x20-\x7E\n\xA0-\xFF]/g, "?");

const finalY = (pdf: jsPDF) =>
  (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

export function toPdf(doc: ReportDoc): ArrayBuffer {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth(); // 210
  const pageHeight = pdf.internal.pageSize.getHeight(); // 297
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  // Wide tables get smaller type so they still fit across an upright A4 page.
  const widest = Math.max(...doc.tables.map((table) => table.columns.length), 1);
  const bodySize = widest >= 12 ? 6.6 : widest >= 10 ? 7.2 : widest >= 8 ? 8 : 9;
  const padding = widest >= 10 ? 1.5 : widest >= 8 ? 2 : 2.5;

  // ---- top band: logo and date ----------------------------------------------------
  let y = 15;
  const logo = logoData();
  if (logo) {
    pdf.addImage(logo, "PNG", margin, y - 10, 16, 16);
  } else {
    pdf.setFillColor(...GREEN);
    pdf.roundedRect(margin, y - 7, 10, 10, 2.2, 2.2, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.setTextColor(255, 255, 255);
    pdf.text("$", margin + 5, y - 0.1, { align: "center" });
  }

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...MUTED);
  pdf.text(`Generated on ${doc.generatedOn}`, pageWidth - margin, y + 2.4, { align: "right" });

  y += 6;
  pdf.setDrawColor(...GREEN);
  pdf.setLineWidth(0.8);
  pdf.line(margin, y, pageWidth - margin, y);
  y += 10;

  // ---- title ---------------------------------------------------------------------------------
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(19);
  pdf.setTextColor(...DARKEST);
  const titleLines = pdf.splitTextToSize(safe(doc.title), contentWidth) as string[];
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 8;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.setTextColor(...MUTED);
  for (const line of doc.filters) {
    const wrapped = pdf.splitTextToSize(safe(line), contentWidth) as string[];
    pdf.text(wrapped, margin, y);
    y += wrapped.length * 4.6;
  }
  y += 3;

  // ---- who it is about -----------------------------------------------------------------------
  if (doc.party) {
    const lines = doc.party.lines.flatMap(
      (line) => pdf.splitTextToSize(safe(line), contentWidth - 12) as string[],
    );
    const boxHeight = 14 + lines.length * 4.7;
    pdf.setFillColor(...PALE);
    pdf.setDrawColor(...MINT);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(margin, y, contentWidth, boxHeight, 1.8, 1.8, "FD");
    pdf.setFillColor(...GREEN);
    pdf.rect(margin, y, 1.8, boxHeight, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.setTextColor(...GREEN);
    pdf.text(safe(doc.party.heading.toUpperCase()), margin + 6, y + 5.2);
    pdf.setFontSize(14);
    pdf.setTextColor(...DARKEST);
    pdf.text(safe(doc.party.name), margin + 6, y + 11.4, { maxWidth: contentWidth - 12 });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9.3);
    pdf.setTextColor(...INK);
    lines.forEach((line, index) => pdf.text(line, margin + 6, y + 17.2 + index * 4.7));
    y += boxHeight + 6;
  }

  // ---- headline figures ----------------------------------------------------------------------
  if (doc.summary.length > 0) {
    const perRow = Math.min(doc.summary.length, 3);
    const gap = 3;
    const cardWidth = (contentWidth - gap * (perRow - 1)) / perRow;
    const cardHeight = 16;
    doc.summary.forEach((item, index) => {
      const column = index % perRow;
      const row = Math.floor(index / perRow);
      const x = margin + column * (cardWidth + gap);
      const top = y + row * (cardHeight + gap);
      pdf.setFillColor(...PALE);
      pdf.setDrawColor(...MINT);
      pdf.setLineWidth(0.25);
      pdf.roundedRect(x, top, cardWidth, cardHeight, 1.6, 1.6, "FD");
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.3);
      pdf.setTextColor(...MUTED);
      pdf.text(safe(item.label), x + 3.5, top + 5.6, { maxWidth: cardWidth - 7 });
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.setTextColor(...DARKEST);
      pdf.text(safe(item.value), x + 3.5, top + 12.4, { maxWidth: cardWidth - 7 });
    });
    const rows = Math.ceil(doc.summary.length / perRow);
    y += rows * cardHeight + (rows - 1) * gap + 9;
  }

  // ---- tables --------------------------------------------------------------------------------
  for (const table of doc.tables) {
    if (table.title) {
      if (y > pageHeight - 45) {
        pdf.addPage();
        y = 22;
      }
      pdf.setFillColor(...GREEN);
      pdf.rect(margin, y - 4.2, 1.6, 5.2, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11.5);
      pdf.setTextColor(...DARKEST);
      pdf.text(safe(table.title), margin + 4, y);
      y += 3.5;
    }

    const right = table.columns.map((column) => column.kind === "money" || column.kind === "int");
    const align = (index: number) => (right[index] ? ("right" as const) : ("left" as const));
    // Figures and dates are kept on one line; the text columns share what is left and wrap.
    const columnStyles: Record<number, { halign?: "right" | "left"; cellWidth?: "wrap" }> = {};
    table.columns.forEach((column, index) => {
      if (column.kind === "money" || column.kind === "int") {
        columnStyles[index] = { halign: "right", cellWidth: "wrap" };
      } else if (column.kind === "date") {
        columnStyles[index] = { cellWidth: "wrap" };
      }
    });
    const statusColumns = new Set(
      table.columns
        .map((column, index) => (column.key === "status" || column.key === "state" ? index : -1))
        .filter((index) => index >= 0),
    );

    autoTable(pdf, {
      startY: y,
      head: [
        table.columns.map((column, index) => ({
          content: safe(column.label),
          styles: { halign: align(index) },
        })),
      ],
      body:
        table.rows.length === 0
          ? [
              [
                {
                  content: "Nothing to show.",
                  colSpan: table.columns.length,
                  styles: {
                    halign: "center" as const,
                    textColor: MUTED,
                    fontStyle: "italic" as const,
                  },
                },
              ],
            ]
          : table.rows.map((row) =>
              table.columns.map((column) => safe(cellText(column, row[column.key]))),
            ),
      foot: table.totals
        ? [
            table.columns.map((column, index) => ({
              content: safe(cellText(column, table.totals?.[column.key])),
              styles: { halign: align(index) },
            })),
          ]
        : undefined,
      showFoot: "lastPage",
      theme: "grid",
      margin: { left: margin, right: margin, top: 18, bottom: 16 },
      styles: {
        font: "helvetica",
        fontSize: bodySize,
        cellPadding: { top: padding, bottom: padding, left: padding, right: padding },
        lineColor: LINE,
        lineWidth: 0.15,
        textColor: INK,
        valign: "middle",
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: DEEP,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: bodySize,
        lineColor: DEEP,
      },
      alternateRowStyles: { fillColor: STRIPE },
      footStyles: {
        fillColor: TOTAL_FILL,
        textColor: DARKEST,
        fontStyle: "bold",
        fontSize: bodySize,
      },
      columnStyles,
      rowPageBreak: "avoid",
      didParseCell: (data: CellHookData) => {
        if (data.section !== "body" || !statusColumns.has(data.column.index)) return;
        const raw = Array.isArray(data.cell.text)
          ? data.cell.text.join(" ")
          : String(data.cell.text);
        const colour = STATUS_COLOURS[raw.trim()];
        if (colour) {
          data.cell.styles.textColor = colour;
          data.cell.styles.fontStyle = "bold";
        }
      },
    });
    y = finalY(pdf) + 10;
  }

  if (doc.truncated) {
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(9);
    pdf.setTextColor(146, 64, 14);
    pdf.text("Only the first rows are shown. Narrow the filters to see everything.", margin, y);
  }

  // ---- footer on every page ------------------------------------------------------------------
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor(...MINT);
    pdf.setLineWidth(0.3);
    pdf.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.3);
    pdf.setTextColor(...MUTED);
    pdf.text(safe(doc.title), margin, pageHeight - 6.5, {
      maxWidth: contentWidth - 30,
    });
    pdf.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 6.5, { align: "right" });
  }
  return pdf.output("arraybuffer");
}
