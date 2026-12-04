import { describe, expect, it } from "vitest";
import { describeAudit, groupOf, prefixesOf } from "@/lib/audit/describe";

describe("describeAudit", () => {
  it("a payment received reads like a sentence", () => {
    const row = describeAudit(
      "payment.created",
      JSON.stringify({
        receiptNumber: "R-1001",
        loan: "CL-1001",
        amount: "2800.00",
        method: "CASH",
        reference: null,
      }),
      "SUCCESS",
    );
    expect(row.title).toBe("Payment received");
    expect(row.summary).toBe("R-1001: $2,800.00 on CL-1001 by cash.");
  });

  it("an online payment shows the reference", () => {
    const row = describeAudit(
      "payment.entered_pending",
      JSON.stringify({
        receiptNumber: "R-1002",
        loan: "CL-1001",
        amount: "2752.00",
        method: "ONLINE",
        reference: "UTR-1",
      }),
      "SUCCESS",
    );
    expect(row.summary).toBe("R-1002: $2,752.00 on CL-1001 by online (ref UTR-1).");
  });

  it("a waiver carries the reason", () => {
    const row = describeAudit(
      "penalty.waived",
      JSON.stringify({
        loan: "AF-1001",
        instalment: 1,
        amount: "100.00",
        reason: "regular customer",
      }),
      "SUCCESS",
    );
    expect(row.summary).toBe("AF-1001 instalment 1: $100.00 waived. Reason: regular customer.");
  });

  it("a customer change names the fields", () => {
    const row = describeAudit(
      "customer.updated",
      JSON.stringify({ code: "C-1001", changes: { mobile: ["a", "b"], postalCode: "changed" } }),
      "SUCCESS",
    );
    expect(row.summary).toBe("C-1001: changed mobile, PIN / ZIP code.");
  });

  it("sign-ins", () => {
    expect(
      describeAudit(
        "auth.login",
        JSON.stringify({ username: "owner123", loginAs: "OWNER" }),
        "SUCCESS",
      ).summary,
    ).toBe("owner123 signed in as Owner.");
    expect(
      describeAudit("auth.login_failed", JSON.stringify({ username: "x" }), "FAILURE").summary,
    ).toBe("Wrong username or password for x.");
  });

  it("an appliance account", () => {
    const row = describeAudit(
      "loan.created",
      JSON.stringify({
        code: "AF-1001",
        kind: "APPLIANCE",
        principal: "40000.00",
        instalments: 6,
        appliance: { name: "Samsung TV", category: "Television" },
      }),
      "SUCCESS",
    );
    expect(row.summary).toBe(
      "AF-1001: Samsung TV (Television), financed $40,000.00 in 6 instalments.",
    );
  });

  it("unknown actions and broken details do not break it", () => {
    expect(describeAudit("something.new", "not json", "SUCCESS")).toEqual({
      title: "something.new",
      summary: "",
    });
    expect(describeAudit("payment.confirmed", null, "SUCCESS").title).toBe("Payment confirmed");
  });
});

describe("groups", () => {
  it("every action belongs to a group and its group's prefixes find it", () => {
    for (const action of [
      "auth.login",
      "customer.created",
      "loan.closed",
      "payment.reversed",
      "penalty.waived",
      "followup.done",
      "agent.created",
      "company.updated",
      "penalty.rule_changed",
      "notifications.settings_changed",
    ]) {
      const group = groupOf(action);
      expect(group).not.toBeNull();
      expect(prefixesOf(group!).some((prefix) => action.startsWith(prefix))).toBe(true);
    }
  });

  it("the penalty rule is under settings, not penalties", () => {
    expect(groupOf("penalty.rule_changed")).toBe("settings");
    expect(groupOf("penalty.waived")).toBe("penalties");
  });
});
