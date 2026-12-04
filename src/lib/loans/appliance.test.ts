import { describe, expect, it } from "vitest";
import { financedPaise } from "@/lib/loans/appliance";

describe("financedPaise", () => {
  it("is the sale price less the down payment", () => {
    expect(financedPaise(5_000_000, 1_000_000)).toEqual({ ok: true, value: 4_000_000 });
  });

  it("allows no down payment", () => {
    expect(financedPaise(5_000_000, 0)).toEqual({ ok: true, value: 5_000_000 });
  });

  it("refuses a missing or zero sale price", () => {
    expect(financedPaise(0, 0).ok).toBe(false);
    expect(financedPaise(-1, 0).ok).toBe(false);
  });

  it("refuses a negative down payment", () => {
    expect(financedPaise(5_000_000, -1).ok).toBe(false);
  });

  it("refuses a down payment that leaves nothing to finance", () => {
    expect(financedPaise(5_000_000, 5_000_000).ok).toBe(false);
    expect(financedPaise(5_000_000, 6_000_000).ok).toBe(false);
  });
});
