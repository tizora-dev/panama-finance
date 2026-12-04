import { describe, expect, it } from "vitest";
import { decimalToPaise, formatPaise, parseMoneyToPaise, paiseToDecimalString } from "@/lib/money";
import { buildSchedule, computeInterestPaise, generateDueDates, planLoan } from "./schedule";

describe("money", () => {
  it("parses amounts into paise", () => {
    expect(parseMoneyToPaise("1,234.5")).toBe(123450);
    expect(parseMoneyToPaise("10")).toBe(1000);
    expect(parseMoneyToPaise("0.07")).toBe(7);
  });
  it("rejects bad amounts", () => {
    expect(parseMoneyToPaise("")).toBeNull();
    expect(parseMoneyToPaise("-5")).toBeNull();
    expect(parseMoneyToPaise("1.234")).toBeNull();
    expect(parseMoneyToPaise("abc")).toBeNull();
  });
  it("round-trips database decimals", () => {
    expect(paiseToDecimalString(123456)).toBe("1234.56");
    expect(paiseToDecimalString(5)).toBe("0.05");
    expect(decimalToPaise("1000.5")).toBe(100050);
    expect(decimalToPaise("1000")).toBe(100000);
  });
  it("formats rupees", () => {
    expect(formatPaise(123456)).toContain("1,234.56");
  });
});

describe("interest", () => {
  it("uses a fixed amount as typed", () => {
    expect(computeInterestPaise(1_000_000, "FIXED_AMOUNT", "1500.50")).toEqual({
      ok: true,
      value: 150050,
    });
  });
  it("takes a percentage of the loan", () => {
    // 10,000.00 x 12.5% = 1,250.00
    expect(computeInterestPaise(1_000_000, "PERCENT_OF_LOAN", "12.5")).toEqual({
      ok: true,
      value: 125000,
    });
  });
  it("rounds to the nearest paisa", () => {
    // 100.00 x 0.333% = 0.333 rupees = 33.3 paise, which rounds to 33
    expect(computeInterestPaise(10_000, "PERCENT_OF_LOAN", "0.333")).toEqual({
      ok: true,
      value: 33,
    });
  });
  it("rejects nonsense", () => {
    expect(computeInterestPaise(1000, "PERCENT_OF_LOAN", "101").ok).toBe(false);
    expect(computeInterestPaise(1000, "PERCENT_OF_LOAN", "abc").ok).toBe(false);
    expect(computeInterestPaise(1000, "FIXED_AMOUNT", "").ok).toBe(false);
  });
});

describe("due dates", () => {
  it("keeps the same day each month and uses the last day of short months", () => {
    const result = generateDueDates({
      frequency: "MONTHLY",
      count: 4,
      firstDueDate: "2026-01-31",
    });
    expect(result).toEqual({
      ok: true,
      value: ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"],
    });
  });
  it("rolls over the year", () => {
    const result = generateDueDates({ frequency: "MONTHLY", count: 3, firstDueDate: "2026-11-15" });
    expect(result).toEqual({ ok: true, value: ["2026-11-15", "2026-12-15", "2027-01-15"] });
  });
  it("handles leap years", () => {
    const result = generateDueDates({ frequency: "MONTHLY", count: 2, firstDueDate: "2028-01-30" });
    expect(result).toEqual({ ok: true, value: ["2028-01-30", "2028-02-29"] });
  });
  it("makes a weekly schedule on the weekday of the first date, across a month end", () => {
    const result = generateDueDates({ frequency: "WEEKLY", count: 4, firstDueDate: "2026-11-23" });
    expect(result).toEqual({
      ok: true,
      value: ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"],
    });
  });
  it("starts a weekly schedule on the chosen weekday, on or after the start date", () => {
    // 2026-11-24 is a Tuesday; the first Monday on or after it is 2026-11-30.
    const result = generateDueDates({
      frequency: "WEEKLY",
      count: 3,
      firstDueDate: "2026-11-24",
      day1: 1,
    });
    expect(result).toEqual({ ok: true, value: ["2026-11-30", "2026-12-07", "2026-12-14"] });
    // The start date itself counts when it already is that weekday.
    expect(
      generateDueDates({ frequency: "FORTNIGHTLY", count: 2, firstDueDate: "2026-11-30", day1: 1 }),
    ).toEqual({ ok: true, value: ["2026-11-30", "2026-12-14"] });
  });
  it("makes a fortnightly schedule, skipping the Monday in between", () => {
    const result = generateDueDates({
      frequency: "FORTNIGHTLY",
      count: 3,
      firstDueDate: "2026-12-21",
    });
    expect(result).toEqual({ ok: true, value: ["2026-12-21", "2027-01-04", "2027-01-18"] });
  });
  it("makes two dates per month, starting on or after the start date", () => {
    const result = generateDueDates({
      frequency: "TWICE_MONTHLY",
      count: 5,
      firstDueDate: "2026-01-10",
      day1: 1,
      day2: 15,
    });
    expect(result).toEqual({
      ok: true,
      value: ["2026-01-15", "2026-02-01", "2026-02-15", "2026-03-01", "2026-03-15"],
    });
  });
  it("does not repeat a date when both days fall on the last day of a short month", () => {
    const result = generateDueDates({
      frequency: "TWICE_MONTHLY",
      count: 3,
      firstDueDate: "2026-02-01",
      day1: 29,
      day2: 31,
    });
    expect(result).toEqual({ ok: true, value: ["2026-02-28", "2026-03-29", "2026-03-31"] });
  });
  it("rejects days in the wrong order", () => {
    const result = generateDueDates({
      frequency: "TWICE_MONTHLY",
      count: 2,
      firstDueDate: "2026-01-01",
      day1: 15,
      day2: 1,
    });
    expect(result.ok).toBe(false);
  });
  it("accepts a custom list in order and rejects bad ones", () => {
    const base = { frequency: "CUSTOM" as const, count: 0, firstDueDate: "" };
    expect(generateDueDates({ ...base, customDates: ["2026-03-01", "2026-03-20"] })).toEqual({
      ok: true,
      value: ["2026-03-01", "2026-03-20"],
    });
    expect(generateDueDates({ ...base, customDates: ["2026-03-20", "2026-03-01"] }).ok).toBe(false);
    expect(generateDueDates({ ...base, customDates: ["2026-02-30"] }).ok).toBe(false);
    expect(generateDueDates({ ...base, customDates: [] }).ok).toBe(false);
  });
  it("limits the number of instalments", () => {
    const base = { frequency: "MONTHLY" as const, firstDueDate: "2026-01-01" };
    expect(generateDueDates({ ...base, count: 361 }).ok).toBe(false);
    expect(generateDueDates({ ...base, count: 0 }).ok).toBe(false);
  });
});

describe("schedule", () => {
  it("splits evenly and puts leftover paise on the last instalment", () => {
    const rows = buildSchedule(100_000, 10_000, ["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(rows.map((r) => r.principalPaise)).toEqual([33333, 33333, 33334]);
    expect(rows.map((r) => r.interestPaise)).toEqual([3333, 3333, 3334]);
    expect(rows.reduce((sum, r) => sum + r.expectedPaise, 0)).toBe(110_000);
  });
  it("plans a whole loan", () => {
    const plan = planLoan({
      principalPaise: 1_000_000,
      interestType: "PERCENT_OF_LOAN",
      interestValue: "10",
      disbursementDate: "2026-01-01",
      frequency: "MONTHLY",
      count: 10,
      firstDueDate: "2026-02-01",
    });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.value.interestPaise).toBe(100_000);
      expect(plan.value.totalPayablePaise).toBe(1_100_000);
      expect(plan.value.instalmentPaise).toBe(110_000);
      expect(plan.value.rows).toHaveLength(10);
    }
  });
  it("sets instalments by amount: equal instalments and a smaller last one", () => {
    // 500.00 at 10% = 550.00 to repay; 100.00 each is five of 100.00 and a last of 50.00.
    const plan = planLoan({
      principalPaise: 50_000,
      interestType: "PERCENT_OF_LOAN",
      interestValue: "10",
      disbursementDate: "2026-01-01",
      frequency: "MONTHLY",
      count: 99,
      instalmentAmount: "100",
      firstDueDate: "2026-02-01",
    });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      const rows = plan.value.rows;
      expect(rows.map((r) => r.expectedPaise)).toEqual([
        10_000, 10_000, 10_000, 10_000, 10_000, 5_000,
      ]);
      expect(rows.reduce((sum, r) => sum + r.principalPaise, 0)).toBe(50_000);
      expect(rows.reduce((sum, r) => sum + r.interestPaise, 0)).toBe(5_000);
      expect(rows.every((r) => r.principalPaise >= 0 && r.interestPaise >= 0)).toBe(true);
      expect(plan.value.instalmentPaise).toBe(10_000);
    }
  });
  it("refuses an instalment amount that is empty, too big or needs too many instalments", () => {
    const base = {
      principalPaise: 50_000,
      interestType: "FIXED_AMOUNT" as const,
      interestValue: "0",
      disbursementDate: "2026-01-01",
      frequency: "MONTHLY" as const,
      count: 1,
      firstDueDate: "2026-02-01",
    };
    expect(planLoan({ ...base, instalmentAmount: "" }).ok).toBe(false);
    expect(planLoan({ ...base, instalmentAmount: "501" }).ok).toBe(false);
    expect(planLoan({ ...base, instalmentAmount: "1" }).ok).toBe(false); // 500 instalments
  });
  it("refuses a first due date before disbursement", () => {
    const plan = planLoan({
      principalPaise: 1_000_000,
      interestType: "FIXED_AMOUNT",
      interestValue: "0",
      disbursementDate: "2026-03-01",
      frequency: "MONTHLY",
      count: 3,
      firstDueDate: "2026-02-01",
    });
    expect(plan.ok).toBe(false);
  });
});
