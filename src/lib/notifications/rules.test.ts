import { describe, expect, it } from "vitest";
import { buildCandidates, type LoanForAlerts } from "@/lib/notifications/rules";

const today = "2026-10-14";

const line = (number: number, dueDate: string, received = 0) => ({
  number,
  dueDate,
  expectedPaise: 275_000,
  receivedPaise: received,
  penaltyPaise: 0,
});

const loan = (instalments: LoanForAlerts["instalments"]): LoanForAlerts => ({
  id: "L1",
  code: "CL-1001",
  customerId: "C1",
  customerName: "Vivek Hirapara",
  customerCode: "C-1001",
  instalments,
});

const keys = (loans: LoanForAlerts[], pendingPayments = [] as never[]) =>
  buildCandidates({ today, loans, pendingPayments }).map((item) => item.key);

describe("payment due", () => {
  it("alerts for an unpaid instalment due today or within 3 days", () => {
    expect(keys([loan([line(1, "2026-10-14"), line(2, "2026-10-17")])])).toEqual([
      "DUE:L1:1",
      "DUE:L1:2",
      "MATURITY:L1",
    ]);
  });

  it("ignores later, paid and past-due instalments", () => {
    const result = keys([loan([line(1, "2026-10-18"), line(2, "2026-10-15", 275_000)])]);
    expect(result).not.toContain("DUE:L1:1");
    expect(result).not.toContain("DUE:L1:2");
  });

  it("says 'due today' for today", () => {
    const [first] = buildCandidates({
      today,
      loans: [loan([line(1, "2026-10-14"), line(2, "2027-01-14")])],
      pendingPayments: [],
    });
    expect(first.title).toBe("Payment due today");
    expect(first.body).toContain("due today");
  });
});

describe("overdue and multiple missed", () => {
  it("one missed instalment is overdue only", () => {
    const result = keys([loan([line(1, "2026-09-15"), line(2, "2027-01-15")])]);
    expect(result).toEqual(["OVERDUE:L1"]);
  });

  it("two or more missed instalments also raise 'multiple missed'", () => {
    const result = keys([
      loan([line(1, "2026-08-15"), line(2, "2026-09-15"), line(3, "2027-01-15")]),
    ]);
    expect(result).toEqual(["OVERDUE:L1", "MISSED:L1"]);
  });

  it("mentions the amount and how late the oldest one is", () => {
    const [first] = buildCandidates({
      today,
      loans: [loan([line(1, "2026-09-15"), line(2, "2027-01-15")])],
      pendingPayments: [],
    });
    expect(first.body).toContain("29 days late");
    expect(first.relatedDate).toBe("2026-09-15");
  });

  it("a fully paid instalment does not count", () => {
    expect(keys([loan([line(1, "2026-09-15", 275_000), line(2, "2027-01-15")])])).toEqual([]);
  });
});

describe("loan maturity", () => {
  it("alerts when the last instalment is within 7 days and money is owed", () => {
    expect(keys([loan([line(1, "2026-09-15", 275_000), line(2, "2026-10-20")])])).toEqual([
      "MATURITY:L1",
    ]);
  });

  it("does not alert when the loan is already fully paid or the end is far", () => {
    expect(keys([loan([line(1, "2026-10-20", 275_000)])])).toEqual([]);
    expect(keys([loan([line(1, "2026-12-20")])])).toEqual([]);
  });
});

describe("pending approval", () => {
  it("one alert per payment waiting for confirmation", () => {
    const result = buildCandidates({
      today,
      loans: [],
      pendingPayments: [
        {
          id: "P1",
          receiptNumber: "R-1001",
          amountPaise: 275_200,
          method: "ONLINE",
          reference: "UTR-1",
          customerId: "C1",
          customerName: "Vivek Hirapara",
          loanCode: "CL-1001",
          enteredByName: "Isant Sompura",
        },
      ],
    });
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe("PENDING:P1");
    expect(result[0].type).toBe("PENDING_APPROVAL");
    expect(result[0].body).toContain("Isant Sompura");
    expect(result[0].body).toContain("UTR-1");
  });
});

describe("settings", () => {
  const settings = {
    dueDaysAhead: 0,
    missedThreshold: 3,
    maturityDaysAhead: 1,
    dueEnabled: true,
    overdueEnabled: true,
    missedEnabled: true,
    maturityEnabled: true,
    pendingEnabled: true,
    followUpEnabled: true,
    decisionEnabled: true,
  };
  const twoMissed = loan([line(1, "2026-08-15"), line(2, "2026-09-15"), line(3, "2027-01-15")]);

  it("uses the thresholds the Owner chose", () => {
    const keysFor = (s: typeof settings) =>
      buildCandidates({ today, loans: [twoMissed], pendingPayments: [], settings: s }).map(
        (item) => item.key,
      );
    expect(keysFor(settings)).toEqual(["OVERDUE:L1"]);
    expect(keysFor({ ...settings, missedThreshold: 2 })).toEqual(["OVERDUE:L1", "MISSED:L1"]);
  });

  it("raises nothing for a kind that is switched off", () => {
    const off = { ...settings, overdueEnabled: false, missedEnabled: false };
    expect(
      buildCandidates({ today, loans: [twoMissed], pendingPayments: [], settings: off }),
    ).toEqual([]);
  });
});

describe("follow-ups", () => {
  const followUp = (dueDate: string) => ({
    id: "F1",
    customerId: "C1",
    customerName: "Vivek Hirapara",
    customerCode: "C-1001",
    dueDate,
    note: "call again",
    assignedToId: "U1",
    assignedToName: "Isant Sompura",
  });

  it("alerts the assigned person once the date has come", () => {
    const [first] = buildCandidates({
      today,
      loans: [],
      pendingPayments: [],
      followUps: [followUp("2026-10-14")],
    });
    expect(first.type).toBe("FOLLOW_UP");
    expect(first.userId).toBe("U1");
    expect(first.title).toBe("Follow-up due today");
  });

  it("says overdue when the date has passed, and waits for a future date", () => {
    const late = buildCandidates({
      today,
      loans: [],
      pendingPayments: [],
      followUps: [followUp("2026-10-10")],
    });
    expect(late[0].title).toBe("Follow-up overdue");
    expect(
      buildCandidates({
        today,
        loans: [],
        pendingPayments: [],
        followUps: [followUp("2026-10-15")],
      }),
    ).toEqual([]);
  });
});

describe("payment decisions", () => {
  const decided = (confirmed: boolean) => ({
    id: "P1",
    receiptNumber: "R-1001",
    amountPaise: 275_200,
    customerId: "C1",
    customerName: "Vivek Hirapara",
    loanCode: "CL-1001",
    enteredById: "AGENT1",
    decidedByName: "Owner",
    confirmed,
    note: confirmed ? null : "cheque bounced",
  });

  it("tells the agent who entered the payment, only them", () => {
    const [confirmedAlert] = buildCandidates({
      today,
      loans: [],
      pendingPayments: [],
      decidedPayments: [decided(true)],
    });
    expect(confirmedAlert.type).toBe("PAYMENT_CONFIRMED");
    expect(confirmedAlert.userId).toBe("AGENT1");

    const [rejectedAlert] = buildCandidates({
      today,
      loans: [],
      pendingPayments: [],
      decidedPayments: [decided(false)],
    });
    expect(rejectedAlert.type).toBe("PAYMENT_REJECTED");
    expect(rejectedAlert.body).toContain("cheque bounced");
  });
});
