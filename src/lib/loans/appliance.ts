// Appliance financing: an appliance sold on instalments. The customer pays a down payment, and the rest
// (the "financed amount") plus the finance charge is repaid on a schedule, exactly like a loan.

import type { Result } from "@/lib/loans/schedule";
import { MAX_MONEY_PAISE } from "@/lib/money";

/** Suggestions for the category box. Any text is accepted. */
export const applianceCategories = [
  "Television",
  "Refrigerator",
  "Washing machine",
  "Air conditioner",
  "Mobile phone",
  "Laptop / computer",
  "Furniture",
  "Kitchen appliance",
  "Other",
];

/**
 * The amount financed (what the schedule is built on): the sale price less the down payment.
 * The sale price must be above zero, the down payment cannot be negative, and something must be left to finance.
 */
export function financedPaise(salePaise: number, downPaise: number): Result<number> {
  if (!Number.isInteger(salePaise) || salePaise <= 0) {
    return { ok: false, error: "Enter the sale price of the appliance." };
  }
  if (salePaise > MAX_MONEY_PAISE) return { ok: false, error: "The sale price is too large." };
  if (!Number.isInteger(downPaise) || downPaise < 0) {
    return { ok: false, error: "The down payment cannot be negative." };
  }
  if (downPaise >= salePaise) {
    return { ok: false, error: "The down payment must be less than the sale price." };
  }
  return { ok: true, value: salePaise - downPaise };
}
