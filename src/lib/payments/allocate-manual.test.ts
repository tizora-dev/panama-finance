import { describe, expect, it } from "vitest";
import { allocateManual, type OpenInstalment } from "./allocate";

const item = (
  number: number,
  penalty: number,
  interest: number,
  principal: number,
): OpenInstalment => ({
  id: `i${number}`,
  number,
  penaltyLeftPaise: penalty,
  interestLeftPaise: interest,
  principalLeftPaise: principal,
});

const instalments = [item(1, 20_000, 25_000, 250_000), item(2, 0, 25_000, 250_000)];
const entry = (
  number: number,
  penaltyPaise: number,
  interestPaise: number,
  principalPaise: number,
) => ({
  number,
  penaltyPaise,
  interestPaise,
  principalPaise,
});

describe("allocateManual", () => {
  it("accepts a split that adds up to the payment", () => {
    // $1,000: penalty only on #1, then interest and some principal on #2.
    const result = allocateManual({
      amountPaise: 100_000,
      instalments,
      entries: [entry(1, 20_000, 0, 0), entry(2, 0, 25_000, 55_000)],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines.map((line) => [line.number, line.totalPaise])).toEqual([
        [1, 20_000],
        [2, 80_000],
      ]);
    }
  });

  it("refuses a split that is short or over", () => {
    const short = allocateManual({
      amountPaise: 100_000,
      instalments,
      entries: [entry(1, 20_000, 0, 0)],
    });
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.error).toMatch(/not placed yet/);
    const over = allocateManual({
      amountPaise: 10_000,
      instalments,
      entries: [entry(1, 20_000, 0, 0)],
    });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.error).toMatch(/more than the payment/);
  });

  it("refuses to pay more than is left on a component", () => {
    const result = allocateManual({
      amountPaise: 30_000,
      instalments,
      entries: [entry(1, 30_000, 0, 0)],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/penalty is more than what is left/);
  });

  it("refuses an unknown or listed-twice instalment and bad figures", () => {
    expect(
      allocateManual({ amountPaise: 100, instalments, entries: [entry(9, 0, 100, 0)] }).ok,
    ).toBe(false);
    expect(
      allocateManual({
        amountPaise: 200,
        instalments,
        entries: [entry(1, 0, 100, 0), entry(1, 0, 100, 0)],
      }).ok,
    ).toBe(false);
    expect(
      allocateManual({ amountPaise: 100, instalments, entries: [entry(1, 0, -100, 200)] }).ok,
    ).toBe(false);
    expect(
      allocateManual({ amountPaise: 100, instalments, entries: [entry(1, 0, 50.5, 49.5)] }).ok,
    ).toBe(false);
  });

  it("ignores empty lines and keeps the lines in instalment order", () => {
    const result = allocateManual({
      amountPaise: 50_000,
      instalments,
      entries: [entry(2, 0, 0, 25_000), entry(1, 0, 0, 0), entry(1, 0, 0, 25_000)],
    });
    // Instalment 1 is listed once with a value (the all-zero line does not count as a second listing).
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.lines.map((line) => line.number)).toEqual([1, 2]);
  });

  it("refuses an amount above everything owed", () => {
    const result = allocateManual({ amountPaise: 99_999_999, instalments, entries: [] });
    expect(result.ok).toBe(false);
  });
});
