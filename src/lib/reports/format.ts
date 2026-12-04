import { formatDate } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";
import type { CellValue, ReportColumn } from "@/lib/reports/types";

/** A cell as text, for the screen and the PDF. */
export function cellText(column: ReportColumn, value: CellValue | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  switch (column.kind) {
    case "money":
      return typeof value === "number" ? formatPaise(value) : String(value);
    case "date":
      // A total row can put a word such as "Total" in a date column.
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? formatDate(value)
        : String(value);
    case "int":
      return typeof value === "number" ? value.toLocaleString("en-US") : String(value);
    default:
      return String(value);
  }
}

/** A safe file name such as "collections-2026-10-15". */
export function reportFileName(title: string, generatedOn: string, tag?: string): string {
  const slug = `${title} ${tag ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const day = generatedOn.replace(/\s+/g, "-").toLowerCase();
  return `${slug || "report"}-${day}`;
}
