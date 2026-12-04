// Server-side pagination of the list pages. The search, the filters, the company and the page number
// are kept in the address (?company=..&q=..&page=2); the server reads them and sends one page only.
// Pure functions, used on both sides.

export const LIST_PAGE_SIZE = 10;

export type RawParams = Record<string, string | string[] | undefined>;

/** One value from the address, trimmed and kept short. */
export function readParam(raw: RawParams, key: string, max = 100): string {
  const value = raw[key];
  return String((Array.isArray(value) ? value[0] : value) ?? "")
    .trim()
    .slice(0, max);
}

/** The value if it is one of the allowed ones, otherwise "". */
export function oneOf<T extends string>(value: string, allowed: readonly T[]): T | "" {
  return (allowed as readonly string[]).includes(value) ? (value as T) : "";
}

/** The page that really exists: 1 or more, and never past the last one. */
export function clampPage(asked: string | number, total: number): number {
  const last = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const page = Math.floor(Number(asked)) || 1;
  return Math.min(Math.max(1, page), last);
}

/** The rows of one page of a list that is already in memory on the server. */
export function sliceOfPage<T>(rows: T[], page: number): T[] {
  return rows.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE);
}

/** The query string for the address; empty values and page 1 are left out. */
export function listQuery(params: Record<string, string>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === "" || (key === "page" && value === "1")) continue;
    query.set(key, value);
  }
  return query.toString();
}
