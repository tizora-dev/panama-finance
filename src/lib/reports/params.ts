import { z } from "zod";
import type { ReportParams } from "@/lib/reports/types";

// What the address of a report can hold. Everything is checked here, and the server decides what the
// person may see regardless of what is written in the address.

const blank = (value: unknown) => (value === "" || value === null ? undefined : value);
const text = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const iso = z.preprocess(
  blank,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
);

const schema = z.object({
  report: z.enum([
    "receivables",
    "collections",
    "loans",
    "appliance",
    "customers",
    "payments",
    "statement",
  ]),
  company: z.preprocess(blank, z.string().trim().max(64).default("")),
  from: iso,
  to: iso,
  groupBy: z.preprocess(
    blank,
    z.enum(["day", "week", "month", "agent", "area", "method", "kind"]).optional(),
  ),
  kind: z.preprocess(blank, z.enum(["CASH", "APPLIANCE"]).optional()),
  agentId: text(36),
  area: text(100),
  method: z.preprocess(blank, z.enum(["CASH", "BANK_TRANSFER", "ONLINE", "CHEQUE"]).optional()),
  status: text(20),
  customerId: text(36),
  /** A statement of one loan of the customer only. */
  loanId: text(36),
  overdueOnly: z.preprocess((value) => value === "1" || value === "true", z.boolean()),
});

/** The report asked for, or null when the address does not name a valid report. */
export function parseReportParams(
  input: URLSearchParams | Record<string, string | string[] | undefined>,
): ReportParams | null {
  const flat: Record<string, unknown> = {};
  if (input instanceof URLSearchParams) {
    for (const [key, value] of input.entries()) flat[key] = value;
  } else {
    for (const [key, value] of Object.entries(input)) {
      flat[key] = Array.isArray(value) ? value[0] : value;
    }
  }
  const parsed = schema.safeParse(flat);
  if (!parsed.success) return null;
  return parsed.data as ReportParams;
}

/** The address query for a report (only what is set), used by the screen and the download buttons. */
export function reportQuery(params: ReportParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || value === false) continue;
    query.set(key, value === true ? "1" : String(value));
  }
  return query.toString();
}
