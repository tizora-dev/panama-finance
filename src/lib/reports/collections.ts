// Groups the money received into the rows of the Collections report. Pure maths, no database.

import { addDays } from "@/lib/loans/collections";
import { formatDate } from "@/lib/loans/summary";
import { methodLabels, type PaymentMethod } from "@/lib/payments/methods";
import type { CollectionGroup } from "@/lib/reports/types";

export type CollectionInput = {
  /** The day it was received, in the company's calendar (YYYY-MM-DD). */
  paidOn: string;
  amountPaise: number;
  agentName: string;
  area: string;
  method: PaymentMethod;
  kind: "CASH" | "APPLIANCE";
};

export type CollectionRow = {
  group: string;
  sortKey: string;
  receipts: number;
  amountPaise: number;
};

/** Monday of the week the date falls in. */
export function weekStart(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

function keyOf(item: CollectionInput, by: CollectionGroup): { label: string; sortKey: string } {
  switch (by) {
    case "day":
      return { label: formatDate(item.paidOn), sortKey: item.paidOn };
    case "week": {
      const start = weekStart(item.paidOn);
      return { label: `${formatDate(start)} to ${formatDate(addDays(start, 6))}`, sortKey: start };
    }
    case "month": {
      const month = item.paidOn.slice(0, 7);
      return { label: formatDate(`${month}-01`).slice(3), sortKey: month };
    }
    case "agent":
      return { label: item.agentName, sortKey: item.agentName.toLowerCase() };
    case "area":
      return { label: item.area, sortKey: item.area.toLowerCase() };
    case "method":
      return { label: methodLabels[item.method], sortKey: methodLabels[item.method] };
    case "kind":
      return item.kind === "APPLIANCE"
        ? { label: "Appliance financing", sortKey: "2" }
        : { label: "Cash loans", sortKey: "1" };
  }
}

/** One row per group, in time order for day / week / month and alphabetical otherwise. */
export function groupCollections(items: CollectionInput[], by: CollectionGroup): CollectionRow[] {
  const map = new Map<string, CollectionRow>();
  for (const item of items) {
    const { label, sortKey } = keyOf(item, by);
    const row = map.get(sortKey) ?? { group: label, sortKey, receipts: 0, amountPaise: 0 };
    row.receipts += 1;
    row.amountPaise += item.amountPaise;
    map.set(sortKey, row);
  }
  return [...map.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
}
