import { describe, expect, it } from "vitest";
import { groupCollections, weekStart, type CollectionInput } from "@/lib/reports/collections";

const item = (paidOn: string, amountPaise: number, extra: Partial<CollectionInput> = {}) => ({
  paidOn,
  amountPaise,
  agentName: "Isant Sompura",
  area: "Surat",
  method: "CASH" as const,
  kind: "CASH" as const,
  ...extra,
});

describe("weekStart", () => {
  it("is the Monday of the week", () => {
    expect(weekStart("2026-10-14")).toBe("2026-10-12"); // Wednesday
    expect(weekStart("2026-10-12")).toBe("2026-10-12"); // Monday
    expect(weekStart("2026-10-18")).toBe("2026-10-12"); // Sunday
    expect(weekStart("2026-10-19")).toBe("2026-10-19");
  });
});

describe("groupCollections", () => {
  const data = [
    item("2026-10-14", 1000),
    item("2026-10-14", 500, { agentName: "Owner", method: "ONLINE", area: "Vadodara" }),
    item("2026-10-20", 2000, { kind: "APPLIANCE" }),
    item("2026-11-02", 300),
  ];

  it("groups by day and adds up", () => {
    const rows = groupCollections(data, "day");
    expect(rows.map((row) => [row.sortKey, row.receipts, row.amountPaise])).toEqual([
      ["2026-10-14", 2, 1500],
      ["2026-10-20", 1, 2000],
      ["2026-11-02", 1, 300],
    ]);
  });

  it("groups by week with a Monday to Sunday label", () => {
    const rows = groupCollections(data, "week");
    expect(rows).toHaveLength(3);
    expect(rows[0].group).toBe("12 Oct 2026 to 18 Oct 2026");
    expect(rows[0].amountPaise).toBe(1500);
  });

  it("groups by month", () => {
    const rows = groupCollections(data, "month");
    expect(rows.map((row) => [row.group, row.amountPaise])).toEqual([
      ["Oct 2026", 3500],
      ["Nov 2026", 300],
    ]);
  });

  it("groups by agent, area, method and account type", () => {
    expect(groupCollections(data, "agent").map((row) => row.group)).toEqual([
      "Isant Sompura",
      "Owner",
    ]);
    expect(groupCollections(data, "area").map((row) => row.group)).toEqual(["Surat", "Vadodara"]);
    expect(groupCollections(data, "method").map((row) => row.group)).toEqual([
      "Cash",
      "Online payment",
    ]);
    expect(groupCollections(data, "kind").map((row) => [row.group, row.amountPaise])).toEqual([
      ["Cash loans", 1800],
      ["Appliance financing", 2000],
    ]);
  });

  it("the groups always add up to the total", () => {
    const total = data.reduce((sum, row) => sum + row.amountPaise, 0);
    for (const by of ["day", "week", "month", "agent", "area", "method", "kind"] as const) {
      expect(groupCollections(data, by).reduce((sum, row) => sum + row.amountPaise, 0)).toBe(total);
    }
  });
});
