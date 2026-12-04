import { describe, expect, it } from "vitest";
import { latestPaymentDay } from "@/lib/time";

describe("how far ahead a payment may be dated", () => {
  it("is 31 days, across a month and a year end", () => {
    expect(latestPaymentDay("2026-12-05")).toBe("2027-01-05");
    expect(latestPaymentDay("2027-01-31")).toBe("2027-03-03");
  });
});
