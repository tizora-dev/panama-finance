/**
 * Human-friendly codes (C-01, CL-01, AF-01, R-01). Each company counts from 01 on its own, with at
 * least two digits; after 99 the number simply keeps growing (C-100, C-101 ...).
 */

/** The number part of a code such as "CL-07" (0 when it does not look like `prefix-number`). */
export function codeNumber(prefix: string, code: string): number {
  if (!code.startsWith(`${prefix}-`)) return 0;
  const value = Number(code.slice(prefix.length + 1));
  return Number.isInteger(value) && value > 0 ? value : 0;
}

/** Builds a code from a prefix and a number, with at least two digits. */
export function formatCode(prefix: string, number: number): string {
  return `${prefix}-${String(number).padStart(2, "0")}`;
}

/** The next code after the highest one in `existing`: 01 when there is none yet. */
export function nextCode(prefix: string, existing: string[]): string {
  const highest = existing.reduce((max, code) => Math.max(max, codeNumber(prefix, code)), 0);
  return formatCode(prefix, highest + 1);
}
