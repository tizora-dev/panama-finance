import { describe, expect, it } from "vitest";
import { planFlatTopUp, type FlatInstalment, type FlatTopUpInput } from "@/lib/loans/flat-top-up";

// 1000 at 10% over 10 monthly instalments of 110; the first four are paid.
const instalments: FlatInstalment[] = Array.from({ length: 10 }, (_, index) => ({
  number: index + 1,
  dueDate: `2026-${String(index + 1).padStart(2, "0")}-05`,
  principalDuePaise: 10000,
  interestDuePaise: 1000,
  locked: index < 4,
}));

const base: FlatTopUpInput = {
  instalments,
  amountPaise: 50000,
  interestPaise: 5000,
  instalmentPaise: 11000,
  frequency: "MONTHLY",
  day1: 5,
  day2: null,
  today: "2026-04-10",
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("planFlatTopUp", () => {
  it("keeps the instalment and adds instalments", () => {
    const result = planFlatTopUp(base);
    if (!result.ok) throw new Error(result.error);
    const { rows, fromNumber, addedCount } = result.value;
    expect(fromNumber).toBe(5);
    expect(addedCount).toBe(5);
    expect(rows).toHaveLength(11);
    expect(rows.every((row) => row.expectedPaise === 11000)).toBe(true);
    expect(sum(rows.map((row) => row.principalPaise))).toBe(110000);
    expect(sum(rows.map((row) => row.interestPaise))).toBe(11000);
    expect(rows[6]).toMatchObject({ number: 11, dueDate: "2026-11-05", isNew: true });
    expect(rows[10]).toMatchObject({ number: 15, dueDate: "2027-03-05" });
  });

  it("shares out at a changed instalment, but cannot drop planned instalments", () => {
    const raised = planFlatTopUp({ ...base, instalmentPaise: 15000, instalmentChanged: true });
    if (!raised.ok) throw new Error(raised.error);
    expect(raised.value.rows[0].expectedPaise).toBe(15000);
    expect(sum(raised.value.rows.map((row) => row.expectedPaise))).toBe(121000);

    const tooBig = planFlatTopUp({ ...base, instalmentPaise: 50000, instalmentChanged: true });
    expect(tooBig.ok).toBe(false);
  });

  it("puts what is left over on a smaller last instalment", () => {
    const result = planFlatTopUp({ ...base, interestPaise: 8000 });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.rows).toHaveLength(12);
    expect(result.value.rows[11].expectedPaise).toBe(3000);
    expect(sum(result.value.rows.map((row) => row.interestPaise))).toBe(14000);
  });

  it("does not change instalments that are locked or already due", () => {
    const result = planFlatTopUp({
      ...base,
      today: "2026-06-05",
      instalments: instalments.map((item) =>
        item.number === 8 ? { ...item, locked: true } : item,
      ),
    });
    if (!result.ok) throw new Error(result.error);
    const changed = result.value.rows.filter((row) => !row.isNew).map((row) => row.number);
    expect(changed).toEqual([7, 9, 10]);
  });

  it("starts new instalments after today when the loan has run past its last date", () => {
    const result = planFlatTopUp({ ...base, today: "2027-02-20" });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.rows[0]).toMatchObject({ number: 11, dueDate: "2027-03-05" });
    expect(result.value.rows).toHaveLength(5);
  });

  it("keeps the day of a monthly loan after a short month", () => {
    const result = planFlatTopUp({
      ...base,
      day1: 31,
      today: "2026-01-01",
      instalments: [
        { ...instalments[0], number: 1, dueDate: "2026-01-31", locked: false },
        { ...instalments[0], number: 2, dueDate: "2026-02-28", locked: false },
      ],
      amountPaise: 20000,
      interestPaise: 2000,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.rows.map((row) => row.dueDate)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("follows a weekly loan week by week", () => {
    const result = planFlatTopUp({
      ...base,
      frequency: "WEEKLY",
      day1: 1,
      today: "2026-11-01",
      instalments: [{ ...instalments[0], number: 1, dueDate: "2026-11-02", locked: false }],
      amountPaise: 10000,
      interestPaise: 1000,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.rows.map((row) => row.dueDate)).toEqual(["2026-11-02", "2026-11-09"]);
  });

  it("does not make an instalment out of rounding paise", () => {
    const result = planFlatTopUp({
      ...base,
      today: "2026-01-01",
      instalmentPaise: 36666,
      instalments: [
        { ...instalments[0], number: 1, principalDuePaise: 33333, interestDuePaise: 3333 },
        { ...instalments[0], number: 2, principalDuePaise: 33333, interestDuePaise: 3333 },
        { ...instalments[0], number: 3, principalDuePaise: 33334, interestDuePaise: 3334 },
      ].map((item, index) => ({
        ...item,
        dueDate: `2026-0${index + 2}-05`,
        locked: false,
      })),
      amountPaise: 33333,
      interestPaise: 3333,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.rows).toHaveLength(4);
    expect(sum(result.value.rows.map((row) => row.expectedPaise))).toBe(146666);
  });

  it("refuses to add dates to a custom schedule and a zero amount", () => {
    expect(planFlatTopUp({ ...base, frequency: "CUSTOM" }).ok).toBe(false);
    expect(planFlatTopUp({ ...base, amountPaise: 0 }).ok).toBe(false);
  });
});
