import { describe, expect, it } from "vitest";
import {
  balanceOf,
  daysBetween,
  formatDate,
  instalmentProgress,
  stateOf,
  summarise,
  todayIn,
  type InstalmentLine,
  markShort,
} from "./summary";

const line = (
  number: number,
  dueDate: string,
  expectedPaise: number,
  receivedPaise = 0,
  penaltyPaise = 0,
): InstalmentLine => ({ number, dueDate, expectedPaise, receivedPaise, penaltyPaise });

describe("instalment state", () => {
  it("classifies instalments", () => {
    const today = "2026-03-10";
    expect(stateOf(line(1, "2026-03-01", 1000, 1000), today)).toBe("PAID");
    expect(stateOf(line(1, "2026-03-01", 1000, 400), today)).toBe("OVERDUE");
    expect(stateOf(line(1, "2026-03-10", 1000), today)).toBe("DUE_TODAY");
    expect(stateOf(line(1, "2026-04-10", 1000), today)).toBe("UPCOMING");
    expect(stateOf(line(1, "2026-04-10", 1000, 300), today)).toBe("PARTLY_PAID");
  });
  it("includes penalty in the balance and never goes below zero", () => {
    expect(balanceOf(line(1, "2026-03-01", 1000, 0, 50))).toBe(1050);
    expect(balanceOf(line(1, "2026-03-01", 1000, 5000))).toBe(0);
  });
});

describe("summary", () => {
  const lines = [
    line(1, "2026-01-10", 1000, 1000),
    line(2, "2026-02-10", 1000, 300),
    line(3, "2026-03-10", 1000),
    line(4, "2026-04-10", 1000),
  ];

  it("finds overdue amount, days overdue and the next due instalment", () => {
    const summary = summarise(lines, "2026-03-15");
    expect(summary.totalExpectedPaise).toBe(4000);
    expect(summary.totalReceivedPaise).toBe(1300);
    expect(summary.outstandingPaise).toBe(2700 + 0);
    expect(summary.overduePaise).toBe(700 + 1000);
    expect(summary.overdueCount).toBe(2);
    expect(summary.daysOverdue).toBe(daysBetween("2026-02-10", "2026-03-15"));
    expect(summary.nextDueDate).toBe("2026-04-10");
    expect(summary.paidCount).toBe(1);
  });
  it("reports nothing overdue before the first due date", () => {
    const summary = summarise(lines, "2026-01-01");
    expect(summary.overduePaise).toBe(0);
    expect(summary.daysOverdue).toBe(0);
    // The 10 Jan instalment is already paid, so the next unpaid one is 10 Feb (700 left).
    expect(summary.nextDueDate).toBe("2026-02-10");
    expect(summary.nextDuePaise).toBe(700);
  });
});

describe("dates", () => {
  it("counts days between dates across a leap day", () => {
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-03-15", "2026-03-15")).toBe(0);
  });
  it("formats and reads today", () => {
    expect(formatDate("2026-03-05")).toBe("05 Mar 2026");
    expect(todayIn("Asia/Kolkata")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("instalmentProgress", () => {
  const lines = [
    line(1, "2026-01-10", 1000, 1000),
    line(2, "2026-02-10", 1000, 300),
    line(3, "2026-03-10", 1000),
    line(4, "2026-04-10", 1000),
  ];

  it("counts paid and left instalments", () => {
    expect(instalmentProgress(lines, [false, false, false, false])).toMatchObject({
      paid: 1,
      total: 4,
      left: 3,
    });
  });

  it("does not count instalments a restructure replaced", () => {
    // 2 and 3 were replaced (they now carry no amount); the new ones follow.
    const withNew = [
      line(1, "2026-01-10", 1000, 1000),
      line(2, "2026-02-10", 300, 300),
      line(3, "2026-03-10", 0),
      line(4, "2026-05-10", 700),
    ];
    expect(instalmentProgress(withNew, [false, true, true, false])).toMatchObject({
      paid: 1,
      total: 2,
      left: 1,
    });
  });

  it("handles a loan with nothing in it", () => {
    expect(instalmentProgress([], [])).toEqual({
      paid: 0,
      total: 0,
      left: 0,
      partPaidPaise: 0,
      receivedPaise: 0,
      expectedPaise: 0,
    });
  });

  it("shows an advance payment: nothing fully paid yet, but money received", () => {
    // Rs 50,000 loan, 10 instalments of Rs 5,500; the customer paid Rs 1,200 before the first due date.
    const loan = Array.from({ length: 10 }, (_, index) =>
      line(
        index + 1,
        `2026-${String(index + 1).padStart(2, "0")}-10`,
        550_000,
        index === 0 ? 120_000 : 0,
      ),
    );
    const progress = instalmentProgress(loan, Array(10).fill(false));
    expect(progress.paid).toBe(0);
    expect(progress.left).toBe(10);
    expect(progress.partPaidPaise).toBe(120_000);
    expect(progress.receivedPaise).toBe(120_000);
    expect(progress.expectedPaise).toBe(5_500_000);
  });
});

describe("an instalment whose amount moved on", () => {
  const today = "2026-03-05";
  const missed = {
    number: 1,
    dueDate: "2026-02-01",
    expectedPaise: 0,
    receivedPaise: 0,
    penaltyPaise: 0,
  };
  const open = { ...missed, number: 2, dueDate: "2026-03-01", expectedPaise: 30_000 };

  it("is Not paid, never Paid", () => {
    expect(stateOf(missed, today)).toBe("NOT_PAID");
  });

  it("is not counted among the instalments", () => {
    const summary = summarise([missed, open], today);
    expect(summary).toMatchObject({ paidCount: 0, totalCount: 1, outstandingPaise: 30_000 });
    expect(instalmentProgress([missed, open], [false, false])).toMatchObject({
      paid: 0,
      total: 1,
      left: 1,
    });
  });
});

describe("a part-paid instalment that moved on", () => {
  const lines = markShort(
    [
      {
        number: 1,
        dueDate: "2026-01-05",
        expectedPaise: 5000,
        receivedPaise: 5000,
        penaltyPaise: 0,
      },
      { number: 2, dueDate: "2026-02-05", expectedPaise: 20000, receivedPaise: 0, penaltyPaise: 0 },
    ],
    new Set([1]),
  );

  it("is not counted as paid or as left to pay", () => {
    expect(summarise(lines, "2026-02-01").paidCount).toBe(0);
    expect(instalmentProgress(lines, [false, false])).toMatchObject({
      paid: 0,
      total: 2,
      left: 1,
      partPaidPaise: 5000,
    });
  });
});
