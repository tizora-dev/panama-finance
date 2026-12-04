// Writes a report to an Excel file.
//   * A report with one table: one sheet, a heading block (title, company and date, filters, headline figures),
//     then the table with a frozen header and filters.
//   * A statement (several tables): a "Summary" tab with the customer and the headline figures, then one tab
//     for each table (Accounts, Payments received, Unpaid instalments), each a clean table.
// Every table has a green header row, stripes, borders, columns sized to their content, money as real numbers
// ($ format), dates as real dates and a bold totals row. Prints on A4.

import ExcelJS from "exceljs";
import type { CellValue, ReportColumn, ReportDoc, ReportTable } from "@/lib/reports/types";

const MONEY = '"$"#,##0.00';

const DEEP = "FF0A5237";
const DARKEST = "FF08412D";
const STRIPE = "FFF4FBF7";
const TOTAL = "FFD3F8E1";
const LINE = "FFC8E0D3";
const MUTED = "FF586961";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type Sheet = ExcelJS.Worksheet;

const border = (color = LINE): Partial<ExcelJS.Borders> => ({
  top: { style: "thin", color: { argb: color } },
  bottom: { style: "thin", color: { argb: color } },
  left: { style: "thin", color: { argb: color } },
  right: { style: "thin", color: { argb: color } },
});

/** A safe sheet name (Excel allows 31 letters and no : \ / ? * [ ]). */
function sheetName(text: string, used: Set<string>): string {
  const base =
    text
      .replace(/[:\\/?*[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 28) || "Sheet";
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 26)} ${n}`;
  used.add(name.toLowerCase());
  return name;
}

function setup(sheet: Sheet) {
  sheet.views = [{ showGridLines: false }];
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  };
}

/** The heading block: title, company and date, who it is about, the filters. Returns the next free row. */
function heading(sheet: Sheet, doc: ReportDoc, withSummary: boolean): number {
  let row = 1;
  const put = (text: string, font: Partial<ExcelJS.Font> = {}) => {
    const cell = sheet.getCell(row, 1);
    cell.value = text;
    cell.font = font;
    row += 1;
  };
  put(doc.title, { bold: true, size: 16, color: { argb: DARKEST } });
  put(`Generated on ${doc.generatedOn}`, { color: { argb: MUTED } });
  if (doc.party) {
    row += 1;
    put(`${doc.party.heading}: ${doc.party.name}`, {
      bold: true,
      size: 13,
      color: { argb: DARKEST },
    });
    for (const line of doc.party.lines) put(line);
  }
  for (const line of doc.filters) put(line, { color: { argb: MUTED } });
  if (withSummary && doc.summary.length > 0) {
    row += 1;
    for (const item of doc.summary) {
      sheet.getCell(row, 1).value = item.label;
      sheet.getCell(row, 1).font = { bold: true };
      sheet.getCell(row, 2).value = item.value;
      sheet.getCell(row, 2).alignment = { horizontal: "left" };
      row += 1;
    }
  }
  return row;
}

function widthOf(column: ReportColumn, table: ReportTable): number {
  let longest = column.label.length;
  const consider = (value: CellValue | undefined) => {
    if (value === null || value === undefined || value === "") return;
    const text =
      column.kind === "money" && typeof value === "number"
        ? `$${(value / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`
        : column.kind === "date"
          ? "00 Mmm 0000"
          : String(value)
              .split("\n")
              .reduce((a, b) => (b.length > a.length ? b : a), "");
    longest = Math.max(longest, text.length);
  };
  for (const row of table.rows) consider(row[column.key]);
  consider(table.totals?.[column.key]);
  return Math.min(46, Math.max(10, longest + 3));
}

/** Writes one table starting at `top` and returns the row after it. */
function writeTable(sheet: Sheet, table: ReportTable, top: number, withFilter: boolean): number {
  const count = table.columns.length;
  let row = top;

  // header
  table.columns.forEach((column, index) => {
    const cell = sheet.getCell(row, index + 1);
    cell.value = column.label;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DEEP } };
    cell.border = border(DEEP);
    cell.alignment = {
      horizontal: column.kind === "money" || column.kind === "int" ? "right" : "left",
      vertical: "middle",
      wrapText: true,
    };
  });
  sheet.getRow(row).height = 22;
  const headerRow = row;
  row += 1;

  const writeRow = (values: Record<string, CellValue>, kind: "body" | "total", index: number) => {
    table.columns.forEach((column, columnIndex) => {
      const raw = values[column.key];
      const cell = sheet.getCell(row, columnIndex + 1);
      cell.border = border();
      cell.alignment = {
        vertical: "top",
        wrapText: true,
        horizontal: column.kind === "money" || column.kind === "int" ? "right" : "left",
      };
      if (kind === "total") {
        cell.font = { bold: true, color: { argb: DARKEST } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL } };
      } else if (index % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: STRIPE } };
      }
      if (raw === null || raw === undefined || raw === "") return;
      if (column.kind === "money" && typeof raw === "number") {
        cell.value = raw / 100;
        cell.numFmt = MONEY;
      } else if (column.kind === "int" && typeof raw === "number") {
        cell.value = raw;
        cell.numFmt = "#,##0";
      } else if (column.kind === "date" && typeof raw === "string" && ISO_DATE.test(raw)) {
        cell.value = new Date(`${raw}T00:00:00.000Z`);
        cell.numFmt = "dd mmm yyyy";
        cell.alignment = { vertical: "top", horizontal: "left" };
      } else {
        cell.value = String(raw);
      }
    });
    row += 1;
  };

  table.rows.forEach((values, index) => writeRow(values, "body", index));
  if (table.rows.length === 0) {
    sheet.getCell(row, 1).value = "Nothing to show.";
    sheet.getCell(row, 1).font = { italic: true, color: { argb: MUTED } };
    row += 1;
  }
  const lastBody = row - 1;
  if (table.totals) writeRow(table.totals, "total", 0);

  // widths, frozen header, filter over the data rows
  table.columns.forEach((column, index) => {
    const current = sheet.getColumn(index + 1).width ?? 0;
    sheet.getColumn(index + 1).width = Math.max(current, widthOf(column, table));
  });
  if (withFilter && table.rows.length > 0) {
    sheet.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: lastBody, column: count },
    };
  }
  return row;
}

export async function toXlsx(doc: ReportDoc): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Finance Collection System";
  workbook.created = new Date();
  const used = new Set<string>();

  if (doc.tables.length === 1) {
    const sheet = workbook.addWorksheet(sheetName(doc.title, used));
    setup(sheet);
    const next = heading(sheet, doc, true);
    const top = next + 1;
    // The headline figures sit in the first two columns; keep them readable.
    sheet.getColumn(1).width = 24;
    const end = writeTable(sheet, doc.tables[0], top, true);
    sheet.views = [{ showGridLines: false, state: "frozen", ySplit: top }];
    if (doc.truncated) {
      sheet.getCell(end + 1, 1).value =
        "Only the first rows are shown. Narrow the filters to see everything.";
      sheet.getCell(end + 1, 1).font = { color: { argb: "FFB45309" } };
    }
  } else {
    const summary = workbook.addWorksheet(sheetName("Summary", used));
    setup(summary);
    const next = heading(summary, doc, true);
    summary.getColumn(1).width = 28;
    summary.getColumn(2).width = 28;
    summary.getCell(next + 1, 1).value =
      "The tabs at the bottom hold the details: " +
      doc.tables.map((table) => table.title ?? "Table").join(", ") +
      ".";
    summary.getCell(next + 1, 1).font = { italic: true, color: { argb: MUTED } };

    for (const table of doc.tables) {
      const sheet = workbook.addWorksheet(sheetName(table.title ?? "Table", used));
      setup(sheet);
      writeTable(sheet, table, 1, true);
      sheet.views = [{ showGridLines: false, state: "frozen", ySplit: 1 }];
    }
    if (doc.truncated) {
      summary.getCell(next + 3, 1).value =
        "Only the first rows are shown. Narrow the filters to see everything.";
      summary.getCell(next + 3, 1).font = { color: { argb: "FFB45309" } };
    }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
