import { describe, expect, it } from "vitest";
import { allocatePayment } from "./allocate";
import { applyPayment, carryOverdue, undoMove, type CarryInstalment } from "./carry";

const inst = (
  number: number,
  principal = 500_000,
  interest = 50_000,
  extra: Partial<CarryInstalment> = {},
): CarryInstalment => ({
  id: `i${number}`,
  number,
  principalDuePaise: principal,
  interestDuePaise: interest,
  penaltyPaise: 0,
  principalPaidPaise: 0,
  interestPaidPaise: 0,
  penaltyPaidPaise: 0,
  replaced: false,
  ...extra,
});

const open = (items: CarryInstalment[]) =>
  items.map((item) => ({
    id: item.id,
    number: item.number,
    penaltyLeftPaise: item.penaltyPaise - item.penaltyPaidPaise,
    interestLeftPaise: item.interestDuePaise - item.interestPaidPaise,
    principalLeftPaise: item.principalDuePaise - item.principalPaidPaise,
  }));

const pay = (items: CarryInstalment[], amountPaise: number, carryForward: boolean) => {
  const allocation = allocatePayment({ amountPaise, instalments: open(items) });
  if (!allocation.ok) throw new Error(allocation.error);
  return applyPayment({ instalments: items, lines: allocation.lines, carryForward });
};

const total = (items: CarryInstalment[], pick: (item: CarryInstalment) => number) =>
  items.reduce((sum, item) => sum + pick(item), 0);

describe("applyPayment without carrying", () => {
  it("only records what was paid; the unpaid part stays on the instalment", () => {
    const result = pay([inst(1), inst(2)], 300_000, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const [first, second] = result.value.instalments;
      expect(first.interestPaidPaise).toBe(50_000);
      expect(first.principalPaidPaise).toBe(250_000);
      expect(first.principalDuePaise).toBe(500_000); // unchanged
      expect(second.principalDuePaise).toBe(500_000);
      expect(result.value.moves).toEqual([]);
    }
  });
});

describe("applyPayment with carry forward", () => {
  it("moves the unpaid part of a part-paid instalment onto the next one", () => {
    // Rs 5,500 instalment, Rs 3,000 paid: Rs 500 interest + Rs 2,500 principal; Rs 2,500 is left.
    const result = pay([inst(1), inst(2)], 300_000, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const [first, second] = result.value.instalments;
      // The first instalment is cut down to what was paid, so it is fully paid.
      expect(first.principalDuePaise).toBe(250_000);
      expect(first.principalPaidPaise).toBe(250_000);
      expect(first.interestDuePaise).toBe(50_000);
      // The second carries the extra Rs 2,500 on top of its own Rs 5,500.
      expect(second.principalDuePaise).toBe(750_000);
      expect(second.interestDuePaise).toBe(50_000);
      expect(result.value.moves).toEqual([
        {
          fromId: "i1",
          fromNumber: 1,
          toId: "i2",
          toNumber: 2,
          principalPaise: 250_000,
          interestPaise: 0,
          penaltyPaise: 0,
        },
      ]);
    }
  });

  it("moves the unpaid penalty too", () => {
    const withPenalty = inst(1, 500_000, 50_000, { penaltyPaise: 20_000 });
    // Pays the penalty (200) + interest (500) + Rs 2,300 principal = Rs 3,000.
    const result = pay([withPenalty, inst(2)], 300_000, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const [first, second] = result.value.instalments;
      expect(first.penaltyPaise).toBe(first.penaltyPaidPaise);
      expect(result.value.moves[0].penaltyPaise).toBe(0);
      expect(second.principalDuePaise).toBe(500_000 + 270_000);
    }
    // Penalty left unpaid is carried: pay only Rs 100 against Rs 200 of penalty.
    const second = pay([withPenalty, inst(2)], 10_000, true);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.value.moves[0].penaltyPaise).toBe(10_000);
      expect(second.value.instalments[1].penaltyPaise).toBe(10_000);
      expect(second.value.instalments[0].penaltyPaise).toBe(10_000);
      expect(second.value.instalments[0].penaltyPaidPaise).toBe(10_000);
    }
  });

  it("never changes the loan's totals", () => {
    const before = [inst(1), inst(2), inst(3)];
    const result = pay(before, 123_456, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const after = result.value.instalments;
      expect(total(after, (i) => i.principalDuePaise)).toBe(
        total(before, (i) => i.principalDuePaise),
      );
      expect(total(after, (i) => i.interestDuePaise)).toBe(
        total(before, (i) => i.interestDuePaise),
      );
      expect(total(after, (i) => i.penaltyPaise)).toBe(total(before, (i) => i.penaltyPaise));
    }
  });

  it("does nothing for an instalment that was paid in full", () => {
    const result = pay([inst(1), inst(2)], 550_000, true);
    expect(result.ok && result.value.moves).toEqual([]);
  });

  it("skips replaced instalments when choosing the next one", () => {
    const result = pay([inst(1), inst(2, 0, 0, { replaced: true }), inst(3)], 100_000, true);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.moves[0].toNumber).toBe(3);
  });

  it("refuses when there is no later instalment", () => {
    const result = pay([inst(1)], 100_000, true);
    expect(result.ok).toBe(false);
  });

  it("handles a chain: the next instalment is part-paid too", () => {
    // Rs 6,000 paid: #1 fully (5,500) and Rs 500 of #2. #2's leftover moves to #3.
    const result = pay([inst(1), inst(2), inst(3)], 600_000, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.moves).toHaveLength(1);
      expect(result.value.moves[0].fromNumber).toBe(2);
      expect(result.value.moves[0].toNumber).toBe(3);
    }
  });
});

describe("undoMove", () => {
  it("puts the amount back", () => {
    const carried = pay([inst(1), inst(2)], 300_000, true);
    expect(carried.ok).toBe(true);
    if (!carried.ok) return;
    const [first, second] = carried.value.instalments;
    // Take the payment's allocation back off the first instalment, as a reversal does.
    const reversedFirst = { ...first, principalPaidPaise: 0, interestPaidPaise: 0 };
    const result = undoMove(reversedFirst, second, carried.value.moves[0]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.from.principalDuePaise).toBe(500_000);
      expect(result.value.to.principalDuePaise).toBe(500_000);
    }
  });

  it("refuses if the next instalment has been paid since", () => {
    const carried = pay([inst(1), inst(2)], 300_000, true);
    if (!carried.ok) throw new Error("setup");
    const [first, second] = carried.value.instalments;
    const paidSecond = { ...second, principalPaidPaise: 700_000 };
    expect(undoMove(first, paidSecond, carried.value.moves[0]).ok).toBe(false);
  });
});

describe("carryOverdue", () => {
  const dated = (number: number, dueDate: string, extra: Partial<CarryInstalment> = {}) => ({
    ...inst(number, 10_000, 500, extra),
    dueDate,
  });
  const part = { principalPaidPaise: 1_000, interestPaidPaise: 500 };

  it("closes a part-paid instalment once its due date has passed and adds the rest to the next", () => {
    const result = carryOverdue({
      instalments: [dated(1, "2026-11-05", part), dated(2, "2026-12-05"), dated(3, "2027-01-05")],
      today: "2026-11-06",
    });
    expect(result.moves).toHaveLength(1);
    const [one, two, three] = result.instalments;
    // 105.00 due, 15.00 paid: instalment 1 shrinks to 15.00 and instalment 2 grows by 90.00.
    expect(one.principalDuePaise + one.interestDuePaise).toBe(1_500);
    expect(two.principalDuePaise + two.interestDuePaise).toBe(10_500 + 9_000);
    expect(three.principalDuePaise + three.interestDuePaise).toBe(10_500);
    expect(total(result.instalments, (i) => i.principalDuePaise + i.interestDuePaise)).toBe(31_500);
  });
  it("moves an instalment nothing was paid on only when the next one falls due", () => {
    const list = [dated(1, "2026-11-05"), dated(2, "2026-12-05")];
    expect(carryOverdue({ instalments: list, today: "2026-12-04" }).moves).toHaveLength(0);
    const result = carryOverdue({ instalments: list, today: "2026-12-05" });
    expect(result.moves).toHaveLength(1);
    expect(result.instalments[0].principalDuePaise + result.instalments[0].interestDuePaise).toBe(
      0,
    );
    expect(result.instalments[1].principalDuePaise + result.instalments[1].interestDuePaise).toBe(
      21_000,
    );
  });
  it("does nothing on or before the due date, or on the last instalment", () => {
    const base = [dated(1, "2026-11-05", part), dated(2, "2026-12-05")];
    expect(carryOverdue({ instalments: base, today: "2026-11-05" }).moves).toHaveLength(0);
    expect(
      carryOverdue({ instalments: [dated(1, "2026-11-05", part)], today: "2026-11-09" }).moves,
    ).toHaveLength(0);
  });
  it("leaves an instalment that still owes a penalty, and does not run twice", () => {
    const withPenalty = dated(1, "2026-11-05", { ...part, penaltyPaise: 300 });
    expect(
      carryOverdue({ instalments: [withPenalty, dated(2, "2026-12-05")], today: "2026-11-09" })
        .moves,
    ).toHaveLength(0);
    const once = carryOverdue({
      instalments: [dated(1, "2026-11-05", part), dated(2, "2026-12-05")],
      today: "2026-11-09",
    });
    expect(carryOverdue({ instalments: once.instalments, today: "2026-11-09" }).moves).toHaveLength(
      0,
    );
  });
});
