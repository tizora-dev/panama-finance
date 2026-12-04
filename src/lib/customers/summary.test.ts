import { describe, expect, it } from "vitest";
import type { InstalmentLine } from "@/lib/loans/summary";
import { isOpenStatus, summariseCustomer } from "./summary";

const line = (
  number: number,
  dueDate: string,
  expectedPaise: number,
  receivedPaise = 0,
): InstalmentLine => ({ number, dueDate, expectedPaise, receivedPaise, penaltyPaise: 0 });

describe("customer summary", () => {
  const today = "2026-03-15";

  it("adds up open accounts", () => {
    const summary = summariseCustomer(
      [
        {
          status: "ACTIVE",
          lines: [line(1, "2026-02-10", 1000), line(2, "2026-04-10", 1000)],
        },
        {
          status: "ACTIVE",
          lines: [line(1, "2026-03-01", 500, 200), line(2, "2026-03-20", 500)],
        },
      ],
      today,
    );
    expect(summary.outstandingPaise).toBe(1000 + 1000 + 300 + 500);
    expect(summary.overduePaise).toBe(1000 + 300);
    expect(summary.activeAccounts).toBe(2);
    // The oldest overdue instalment is 10 Feb: 33 days before 15 Mar.
    expect(summary.daysOverdue).toBe(33);
    // The earliest next due date across both loans.
    expect(summary.nextDueDate).toBe("2026-03-20");
    expect(summary.nextDuePaise).toBe(500);
  });

  it("adds the next amounts when two loans fall due on the same day", () => {
    const summary = summariseCustomer(
      [
        { status: "ACTIVE", lines: [line(1, "2026-03-20", 400)] },
        { status: "ACTIVE", lines: [line(1, "2026-03-20", 600)] },
      ],
      today,
    );
    expect(summary.nextDueDate).toBe("2026-03-20");
    expect(summary.nextDuePaise).toBe(1000);
  });

  it("ignores accounts that are no longer being collected", () => {
    const summary = summariseCustomer(
      [
        { status: "CLOSED", lines: [line(1, "2026-02-10", 1000)] },
        { status: "WRITTEN_OFF", lines: [line(1, "2026-02-10", 1000)] },
        { status: "COMPLETED", lines: [line(1, "2026-02-10", 1000, 1000)] },
      ],
      today,
    );
    expect(summary).toEqual({
      outstandingPaise: 0,
      overduePaise: 0,
      daysOverdue: 0,
      nextDueDate: null,
      nextDuePaise: 0,
      activeAccounts: 0,
    });
  });

  it("knows which statuses are open", () => {
    expect(isOpenStatus("ACTIVE")).toBe(true);
    expect(isOpenStatus("OVERDUE")).toBe(true);
    expect(isOpenStatus("RESTRUCTURED")).toBe(true);
    expect(isOpenStatus("CLOSED")).toBe(false);
  });
});
