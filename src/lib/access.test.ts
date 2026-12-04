import { describe, expect, it } from "vitest";
import { customerAccessWhere, customerAccessWhereIn, paymentAccessWhere } from "./access";

const session = {
  userId: "u1",
  companies: [
    { id: "a", role: "OWNER" as const },
    { id: "b", role: "AGENT" as const },
  ],
};

describe("customer access", () => {
  it("lets an Owner see every customer of the company", () => {
    expect(customerAccessWhereIn(session, "a")).toEqual({ companyId: "a" });
  });

  it("limits an Agent to customers assigned to them", () => {
    expect(customerAccessWhereIn(session, "b")).toEqual({
      companyId: "b",
      assignments: { some: { agentId: "u1", endedAt: null } },
    });
  });

  it("combines all of a user's companies", () => {
    expect(customerAccessWhere(session)).toEqual({
      OR: [
        { companyId: "a" },
        { companyId: "b", assignments: { some: { agentId: "u1", endedAt: null } } },
      ],
    });
  });

  it("matches nothing for a company the user does not belong to", () => {
    expect(customerAccessWhereIn(session, "zzz")).toEqual({ id: { in: [] } });
    expect(customerAccessWhere({ userId: "u1", companies: [] })).toEqual({ id: { in: [] } });
  });
});

describe("payment access", () => {
  const perms = (viewPayments: boolean, enterPayments: boolean) => ({
    viewPayments,
    enterPayments,
  });
  const base = (a: ReturnType<typeof perms>) => ({
    userId: "u1",
    companies: [{ id: "a", role: "AGENT" as const, permissions: a }],
  });

  it("shows the history only to those who may see it", () => {
    expect(paymentAccessWhere(base(perms(true, true)), "history")).toMatchObject({
      AND: [{ OR: [{ companyId: "a" }] }, expect.anything()],
    });
    expect(paymentAccessWhere(base(perms(false, true)), "history")).toEqual({ id: { in: [] } });
  });

  it("lets an enter-only agent open just the receipts they entered", () => {
    expect(paymentAccessWhere(base(perms(false, true)), "receipt")).toMatchObject({
      AND: [{ OR: [{ companyId: "a", enteredById: "u1" }] }, expect.anything()],
    });
  });

  it("gives nothing to someone with neither permission", () => {
    expect(paymentAccessWhere(base(perms(false, false)), "receipt")).toEqual({ id: { in: [] } });
  });
});
