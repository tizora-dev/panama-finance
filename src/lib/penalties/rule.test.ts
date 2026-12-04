import { describe, expect, it } from "vitest";
import { describeRule, penaltyTargetPaise, type PenaltyRuleConfig } from "./rule";

const base: PenaltyRuleConfig = {
  enabled: true,
  mode: "ONE_TIME_FIXED",
  fixedPaise: 20_000, // Rs 200
  percentMilli: 2_000, // 2%
  graceDays: 0,
  maxPerInstalmentPaise: null,
  appliesFrom: "2026-01-01",
};
const instalment = { dueDate: "2026-03-01", expectedPaise: 550_000 }; // Rs 5,500

describe("penaltyTargetPaise", () => {
  it("charges nothing when the rule is off", () => {
    expect(penaltyTargetPaise({ ...base, enabled: false }, instalment, "2026-04-01")).toBe(0);
  });

  it("charges nothing on or before the due date", () => {
    expect(penaltyTargetPaise(base, instalment, "2026-02-20")).toBe(0);
    expect(penaltyTargetPaise(base, instalment, "2026-03-01")).toBe(0);
  });

  it("one fixed amount once the instalment is a day late", () => {
    expect(penaltyTargetPaise(base, instalment, "2026-03-02")).toBe(20_000);
    expect(penaltyTargetPaise(base, instalment, "2026-06-01")).toBe(20_000);
  });

  it("one percentage charge of the instalment amount", () => {
    // 2% of 5,500 = 110
    expect(
      penaltyTargetPaise({ ...base, mode: "ONE_TIME_PERCENT" }, instalment, "2026-03-05"),
    ).toBe(11_000);
  });

  it("a fixed amount for each day late", () => {
    expect(
      penaltyTargetPaise(
        { ...base, mode: "DAILY_FIXED", fixedPaise: 5_000 },
        instalment,
        "2026-03-11",
      ),
    ).toBe(50_000);
  });

  it("a percentage for each day late", () => {
    // 0.5% of 5,500 = 27.50 a day, 4 days = 110
    expect(
      penaltyTargetPaise(
        { ...base, mode: "DAILY_PERCENT", percentMilli: 500 },
        instalment,
        "2026-03-05",
      ),
    ).toBe(11_000);
  });

  it("waits for the grace days", () => {
    const rule = { ...base, graceDays: 3 };
    expect(penaltyTargetPaise(rule, instalment, "2026-03-04")).toBe(0); // 3 days late = still grace
    expect(penaltyTargetPaise(rule, instalment, "2026-03-05")).toBe(20_000); // 4th day
  });

  it("counts daily penalties only for the days after the grace period", () => {
    const rule: PenaltyRuleConfig = {
      ...base,
      mode: "DAILY_FIXED",
      fixedPaise: 1_000,
      graceDays: 2,
    };
    expect(penaltyTargetPaise(rule, instalment, "2026-03-06")).toBe(3_000); // 5 days late - 2
  });

  it("never goes over the cap", () => {
    const rule: PenaltyRuleConfig = {
      ...base,
      mode: "DAILY_FIXED",
      fixedPaise: 10_000,
      maxPerInstalmentPaise: 25_000,
    };
    expect(penaltyTargetPaise(rule, instalment, "2026-03-02")).toBe(10_000);
    expect(penaltyTargetPaise(rule, instalment, "2026-03-30")).toBe(25_000);
  });

  it("does not charge instalments due before the rule applies", () => {
    const rule = { ...base, appliesFrom: "2026-03-10" };
    expect(penaltyTargetPaise(rule, instalment, "2026-04-01")).toBe(0);
    expect(penaltyTargetPaise(rule, { ...instalment, dueDate: "2026-03-10" }, "2026-04-01")).toBe(
      20_000,
    );
  });

  it("gives the same answer when run twice", () => {
    const rule: PenaltyRuleConfig = { ...base, mode: "DAILY_PERCENT", percentMilli: 750 };
    expect(penaltyTargetPaise(rule, instalment, "2026-03-20")).toBe(
      penaltyTargetPaise(rule, instalment, "2026-03-20"),
    );
  });
});

describe("describeRule", () => {
  it("explains a rule in plain words", () => {
    expect(describeRule(base)).toContain("$200.00 once");
    expect(describeRule({ ...base, enabled: false })).toBe("Penalties are switched off.");
    expect(
      describeRule({
        ...base,
        mode: "DAILY_PERCENT",
        graceDays: 2,
        maxPerInstalmentPaise: 100_000,
      }),
    ).toContain("at most $1000.00");
  });
});
