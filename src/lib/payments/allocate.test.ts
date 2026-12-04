import { describe, expect, it } from "vitest";
import { formatDateTime, localToUtc, nowLocalIn } from "@/lib/time";
import { allocatePayment, type OpenInstalment } from "./allocate";

const inst = (
  number: number,
  principal: number,
  interest: number,
  penalty = 0,
): OpenInstalment => ({
  id: `i${number}`,
  number,
  penaltyLeftPaise: penalty,
  interestLeftPaise: interest,
  principalLeftPaise: principal,
});

describe("allocatePayment", () => {
  const schedule = [inst(1, 5000, 500), inst(2, 5000, 500), inst(3, 5000, 500)];

  it("pays the oldest instalment first: interest before principal", () => {
    const result = allocatePayment({ amountPaise: 3000, instalments: schedule });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines).toEqual([
        {
          instalmentId: "i1",
          number: 1,
          penaltyPaise: 0,
          interestPaise: 500,
          principalPaise: 2500,
          totalPaise: 3000,
        },
      ]);
    }
  });

  it("spills over into the next instalments", () => {
    const result = allocatePayment({ amountPaise: 8000, instalments: schedule });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines.map((l) => [l.number, l.totalPaise])).toEqual([
        [1, 5500],
        [2, 2500],
      ]);
    }
  });

  it("pays penalty before interest and principal", () => {
    const result = allocatePayment({
      amountPaise: 600,
      instalments: [inst(1, 5000, 500, 200)],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines[0]).toMatchObject({
        penaltyPaise: 200,
        interestPaise: 400,
        principalPaise: 0,
      });
    }
  });

  it("can pay a chosen instalment first", () => {
    const result = allocatePayment({ amountPaise: 6000, instalments: schedule, firstNumber: 3 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines.map((l) => [l.number, l.totalPaise])).toEqual([
        [3, 5500],
        [1, 500],
      ]);
    }
  });

  it("skips instalments that are already fully paid", () => {
    const result = allocatePayment({
      amountPaise: 1000,
      instalments: [inst(1, 0, 0), inst(2, 5000, 500)],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.lines.map((l) => l.number)).toEqual([2]);
  });

  it("allocates exactly the amount paid", () => {
    const result = allocatePayment({ amountPaise: 16500, instalments: schedule });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines.reduce((sum, l) => sum + l.totalPaise, 0)).toBe(16500);
    }
  });

  it("refuses zero, negative, fractional and too-large amounts", () => {
    expect(allocatePayment({ amountPaise: 0, instalments: schedule }).ok).toBe(false);
    expect(allocatePayment({ amountPaise: -5, instalments: schedule }).ok).toBe(false);
    expect(allocatePayment({ amountPaise: 10.5, instalments: schedule }).ok).toBe(false);
    expect(allocatePayment({ amountPaise: 16501, instalments: schedule }).ok).toBe(false);
  });

  it("refuses a payment when nothing is outstanding", () => {
    expect(allocatePayment({ amountPaise: 100, instalments: [inst(1, 0, 0)] }).ok).toBe(false);
  });
});

describe("time zones", () => {
  it("turns a Kolkata local time into UTC (UTC+05:30)", () => {
    expect(localToUtc("2026-10-12T16:30", "Asia/Kolkata")?.toISOString()).toBe(
      "2026-10-12T11:00:00.000Z",
    );
  });
  it("handles a zone with daylight saving", () => {
    expect(localToUtc("2026-07-01T12:00", "Europe/London")?.toISOString()).toBe(
      "2026-07-01T11:00:00.000Z",
    );
    expect(localToUtc("2026-01-01T12:00", "Europe/London")?.toISOString()).toBe(
      "2026-01-01T12:00:00.000Z",
    );
  });
  it("rejects impossible dates and times", () => {
    expect(localToUtc("2026-02-30T10:00", "Asia/Kolkata")).toBeNull();
    expect(localToUtc("2026-02-10T25:00", "Asia/Kolkata")).toBeNull();
    expect(localToUtc("not a date", "Asia/Kolkata")).toBeNull();
  });
  it("round-trips through the local format", () => {
    const moment = new Date("2026-10-12T11:00:00.000Z");
    expect(nowLocalIn("Asia/Kolkata", moment)).toBe("2026-10-12T16:30");
    expect(formatDateTime(moment, "Asia/Kolkata")).toContain("12 Oct 2026");
  });
});
