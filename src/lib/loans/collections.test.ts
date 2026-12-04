import { describe, expect, it } from "vitest";
import { addDays, collectionItem, groupByDueDate } from "./collections";
import type { InstalmentLine } from "./summary";

const line = (
  number: number,
  dueDate: string,
  expectedPaise: number,
  receivedPaise = 0,
): InstalmentLine => ({ number, dueDate, expectedPaise, receivedPaise, penaltyPaise: 0 });

const today = "2026-03-15";

describe("addDays", () => {
  it("crosses month and year ends", () => {
    expect(addDays("2026-03-30", 3)).toBe("2026-04-02");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("collectionItem", () => {
  it("flags an overdue loan and asks for overdue plus today's amount", () => {
    const item = collectionItem(
      [line(1, "2026-02-10", 1000, 300), line(2, "2026-03-15", 1000), line(3, "2026-04-15", 1000)],
      today,
    );
    expect(item).toEqual({
      bucket: "OVERDUE",
      overduePaise: 700,
      dueTodayPaise: 1000,
      collectNowPaise: 1700,
      daysOverdue: 33,
      nextDueDate: "2026-04-15",
      nextDuePaise: 1000,
    });
  });

  it("flags a loan that is due today", () => {
    const item = collectionItem([line(1, "2026-03-15", 500), line(2, "2026-04-15", 500)], today);
    expect(item?.bucket).toBe("DUE_TODAY");
    expect(item?.collectNowPaise).toBe(500);
    expect(item?.daysOverdue).toBe(0);
  });

  it("lists a loan falling due within the next 7 days as upcoming", () => {
    const item = collectionItem([line(1, "2026-03-22", 500)], today);
    expect(item?.bucket).toBe("UPCOMING");
    expect(item?.collectNowPaise).toBe(0);
    expect(item?.nextDueDate).toBe("2026-03-22");
  });

  it("leaves out loans with nothing to chase", () => {
    expect(collectionItem([line(1, "2026-03-23", 500)], today)).toBeNull();
    expect(collectionItem([line(1, "2026-02-10", 500, 500)], today)).toBeNull();
    expect(collectionItem([], today)).toBeNull();
  });
});

describe("groupByDueDate", () => {
  it("counts the collections and adds the money for each day, earliest day first", () => {
    const days = groupByDueDate([
      { dueDate: "2026-10-20", amountPaise: 300_000, name: "C" },
      { dueDate: "2026-10-15", amountPaise: 550_000, name: "A" },
      { dueDate: "2026-10-15", amountPaise: 250_000, name: "B" },
    ]);
    expect(days.map((day) => [day.date, day.count, day.totalPaise])).toEqual([
      ["2026-10-15", 2, 800_000],
      ["2026-10-20", 1, 300_000],
    ]);
    expect(days[0].entries.map((entry) => entry.name)).toEqual(["A", "B"]);
  });

  it("returns nothing when there is nothing to collect", () => {
    expect(groupByDueDate([])).toEqual([]);
  });
});
