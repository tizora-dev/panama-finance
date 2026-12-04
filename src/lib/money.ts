// Money is handled as whole paise (integers) so that adding and splitting amounts never drifts.
// 1 rupee = 100 paise. Values from the database arrive as decimal strings such as "1000.50".

export const MAX_MONEY_PAISE = 99_999_999_999_99; // 99,999,999,999.99

/** "12,345.5" -> 1234550. Returns null for anything that is not a plain amount with at most 2 decimals. */
export function parseMoneyToPaise(input: string): number | null {
  const text = input.replace(/[,\s]/g, "");
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** 1234550 -> "12345.50" (the form the database column accepts). */
export function paiseToDecimalString(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Database decimal ("1000.5", "1000", Prisma Decimal) -> paise. */
export function decimalToPaise(value: { toString(): string } | string): number {
  const text = value.toString();
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  return negative ? -paise : paise;
}

/** Shows cents as dollars, for example 123456 -> "$1,234.56". */
export function formatPaise(paise: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
