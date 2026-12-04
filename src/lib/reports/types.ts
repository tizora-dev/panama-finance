// What a report looks like once it has been worked out. The same document is shown on screen and written
// to Excel and PDF, so the three always agree.

export type ColumnKind = "text" | "money" | "int" | "date";

export type ReportColumn = { key: string; label: string; kind: ColumnKind };

/** Money is whole paise (cents), dates are YYYY-MM-DD, everything else is text or a whole number. */
export type CellValue = string | number | null;

export type ReportTable = {
  title?: string;
  columns: ReportColumn[];
  rows: Record<string, CellValue>[];
  /** A last row of totals, by column key. */
  totals?: Record<string, CellValue>;
};

export type ReportDoc = {
  title: string;
  companyName: string;
  /** "15 Oct 2026" */
  generatedOn: string;
  /** For example "From 01 Oct 2026 to 15 Oct 2026". */
  filters: string[];
  /** Who the report is about (a customer statement), shown in a box under the title. */
  party?: { heading: string; name: string; lines: string[] };
  /** Added to the file name, for example the customer name. */
  fileTag?: string;
  /** Headline figures above the tables. */
  summary: { label: string; value: string }[];
  tables: ReportTable[];
  /** True when the rows were cut off at the safety limit. */
  truncated?: boolean;
};

export type ReportId =
  "receivables" | "collections" | "loans" | "appliance" | "customers" | "payments" | "statement";

export type CollectionGroup = "day" | "week" | "month" | "agent" | "area" | "method" | "kind";

export type ReportParams = {
  report: ReportId;
  /** Company short name. Not needed for a statement (the customer decides). */
  company: string;
  from?: string;
  to?: string;
  groupBy?: CollectionGroup;
  kind?: "CASH" | "APPLIANCE";
  agentId?: string;
  area?: string;
  method?: "CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE";
  status?: string;
  customerId?: string;
  /** With the statement: only this loan of the customer. */
  loanId?: string;
  overdueOnly?: boolean;
};

export type ReportDefinition = {
  id: ReportId;
  group: "Financial" | "Collection" | "Loan" | "Appliance" | "Customer";
  label: string;
  description: string;
  /** Which filters apply to it. */
  filters: (
    | "dates"
    | "groupBy"
    | "kind"
    | "agent"
    | "area"
    | "method"
    | "status"
    | "customer"
    | "overdueOnly"
  )[];
};

/** The reports of the proposal (section 11), each with the filters that make sense for it. */
export const reportDefinitions: ReportDefinition[] = [
  {
    id: "receivables",
    group: "Financial",
    label: "Receivables summary",
    description:
      "Total receivables with principal, interest and penalty outstanding, and total collections, for cash loans and appliance accounts.",
    filters: [],
  },
  {
    id: "collections",
    group: "Collection",
    label: "Collections",
    description:
      "Money received, by day, week, month, agent, town / area, payment method or account type. Also the instalment collections of appliance accounts.",
    filters: ["dates", "groupBy", "kind", "agent", "area", "method"],
  },
  {
    id: "loans",
    group: "Loan",
    label: "Loans and appliance accounts",
    description:
      "Disbursements and every account with its amounts, filtered by status: active, completed, overdue, restructured, closed or written off.",
    filters: ["dates", "status", "kind"],
  },
  {
    id: "appliance",
    group: "Appliance",
    label: "Appliance sales and balances",
    description:
      "Appliances financed: what was sold, sale price, down payment, and the balance still outstanding.",
    filters: ["dates", "status"],
  },
  {
    id: "customers",
    group: "Customer",
    label: "Customer outstanding and overdue",
    description:
      "Every customer with outstanding, overdue amount and days overdue. Tick 'Overdue customers only' for the overdue list.",
    filters: ["area", "overdueOnly"],
  },
  {
    id: "payments",
    group: "Customer",
    label: "Payment history",
    description: "Every payment entered, with receipt, method, reference, collector and status.",
    filters: ["dates", "customer", "method", "agent", "status"],
  },
  {
    id: "statement",
    group: "Customer",
    label: "Customer statement",
    description:
      "One customer: their accounts, payments and unpaid instalments. For printing or sending to the customer.",
    filters: ["customer", "dates"],
  },
];

export const collectionGroupLabels: Record<CollectionGroup, string> = {
  day: "Day (daily)",
  week: "Week (weekly)",
  month: "Month (monthly)",
  agent: "Collection agent",
  area: "Town / area",
  method: "Payment method",
  kind: "Account type",
};
