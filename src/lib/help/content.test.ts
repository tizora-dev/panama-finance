import { describe, expect, it } from "vitest";
import { helpSections } from "@/lib/help/content";
import { itemText, searchHelp, visibleFor } from "@/lib/help/search";
import { financedPaise } from "@/lib/loans/appliance";
import { buildSchedule, computeInterestPaise, generateDueDates } from "@/lib/loans/schedule";
import { daysBetween } from "@/lib/loans/summary";
import { allocatePayment } from "@/lib/payments/allocate";
import { penaltyTargetPaise, type PenaltyRuleConfig } from "@/lib/penalties/rule";

describe("help content", () => {
  it("has unique ids and every question has an answer", () => {
    const ids = helpSections.flatMap((section) => [
      section.id,
      ...section.items.map((item) => `${section.id}/${item.id}`),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of helpSections) {
      expect(section.items.length).toBeGreaterThan(0);
      for (const item of section.items) {
        expect(item.q.trim()).not.toBe("");
        expect(item.blocks.length).toBeGreaterThan(0);
      }
    }
  });

  it("an agent does not see Owner-only items", () => {
    const agent = visibleFor(helpSections, "AGENT");
    expect(agent.flatMap((section) => section.items).some((item) => item.ownerOnly)).toBe(false);
    expect(agent.length).toBeGreaterThan(0);
    expect(visibleFor(helpSections, "OWNER").flatMap((s) => s.items).length).toBeGreaterThan(
      agent.flatMap((s) => s.items).length,
    );
  });

  it("search finds by any word, in any order, and is empty for nonsense", () => {
    const hits = searchHelp(helpSections, "grace penalty");
    expect(hits.length).toBeGreaterThan(0);
    expect(searchHelp(helpSections, "zzzqqqxxx")).toEqual([]);
    expect(searchHelp(helpSections, "  ")).toBe(helpSections);
    expect(itemText(helpSections[0].items[0])).toContain("cash loans");
  });
});

// The worked examples on the Help page, checked against the real calculations.
describe("worked examples are true", () => {
  const schedule = (principal: number, percent: string, count: number) => {
    const interest = computeInterestPaise(principal, "PERCENT_OF_LOAN", percent);
    if (!interest.ok) throw new Error(interest.error);
    const dates = generateDueDates({ frequency: "MONTHLY", count, firstDueDate: "2026-11-01" });
    if (!dates.ok) throw new Error(dates.error);
    const rows = buildSchedule(principal, interest.value, dates.value);
    return { interest: interest.value, rows };
  };

  it("$10,000 at 10%, 4 instalments: interest $1,000, instalment $2,750 (principal $2,500 + interest $250)", () => {
    const { interest, rows } = schedule(1_000_000, "10", 4);
    expect(interest).toBe(100_000);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      principalPaise: 250_000,
      interestPaise: 25_000,
      expectedPaise: 275_000,
    });
  });

  it("$100,000 at 10%, 12 instalments: $9,166.66 eleven times and $9,166.74 last", () => {
    const { rows } = schedule(10_000_000, "10", 12);
    expect(rows.slice(0, 11).every((row) => row.expectedPaise === 916_666)).toBe(true);
    expect(rows[11].expectedPaise).toBe(916_674);
    expect(rows.reduce((sum, row) => sum + row.expectedPaise, 0)).toBe(11_000_000);
  });

  it("appliance: $80,000 sale, $20,000 down, 2%, 10 instalments: financed $60,000, charge $1,200, instalment $6,120", () => {
    const financed = financedPaise(8_000_000, 2_000_000);
    expect(financed).toEqual({ ok: true, value: 6_000_000 });
    const { interest, rows } = schedule(6_000_000, "2", 10);
    expect(interest).toBe(120_000);
    expect(rows.every((row) => row.expectedPaise === 612_000)).toBe(true);
  });

  const rule = (over: Partial<PenaltyRuleConfig>): PenaltyRuleConfig => ({
    enabled: true,
    mode: "ONE_TIME_FIXED",
    fixedPaise: 0,
    percentMilli: 0,
    graceDays: 0,
    maxPerInstalmentPaise: null,
    appliesFrom: "2026-01-01",
    ...over,
  });
  const late = { dueDate: "2026-10-01", expectedPaise: 275_000 };
  const target = (config: PenaltyRuleConfig) => penaltyTargetPaise(config, late, "2026-10-11"); // 10 days late

  it("penalty examples on a $2,750 instalment, 10 days late", () => {
    expect(target(rule({ fixedPaise: 5_000 }))).toBe(5_000); // $50
    expect(target(rule({ mode: "ONE_TIME_PERCENT", percentMilli: 2_000 }))).toBe(5_500); // 2% = $55
    expect(target(rule({ mode: "DAILY_FIXED", fixedPaise: 500, graceDays: 3 }))).toBe(3_500); // 7 x $5
    expect(target(rule({ mode: "DAILY_PERCENT", percentMilli: 100, graceDays: 3 }))).toBe(1_925); // 7 x $2.75
    expect(target(rule({ fixedPaise: 5_000, maxPerInstalmentPaise: 3_000 }))).toBe(3_000); // limit $30
  });

  it("payment of $1,000 on penalty $200, interest $250, principal $2,500", () => {
    const result = allocatePayment({
      amountPaise: 100_000,
      instalments: [
        {
          id: "a",
          number: 1,
          penaltyLeftPaise: 20_000,
          interestLeftPaise: 25_000,
          principalLeftPaise: 250_000,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lines[0]).toMatchObject({
        penaltyPaise: 20_000,
        interestPaise: 25_000,
        principalPaise: 55_000,
      });
    }
  });

  it("due 1 October, today 15 October: 14 days overdue", () => {
    expect(daysBetween("2026-10-01", "2026-10-15")).toBe(14);
  });
});
