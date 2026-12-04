import { describe, expect, it } from "vitest";
import {
  slipMessage,
  slipTerms,
  flatTopUpMessage,
  topUpMessage,
  topUpTerms,
  type SlipLoan,
  type TopUpSlipInput,
  originalTerms,
} from "./slip";

const base: SlipLoan = {
  principalPaise: 30000,
  interestMethod: "REDUCING",
  interestType: "PERCENT_OF_LOAN",
  interestRate: "10.000",
  interestPaise: 21842,
  totalPayablePaise: 51842,
  numberOfInstalments: 11,
  instalmentPaise: 5000,
  frequency: "FORTNIGHTLY",
  firstDueDate: "2026-12-08",
};

describe("slipTerms", () => {
  it("reducing: rate per period on the unpaid balance, minimum payment", () => {
    const terms = slipTerms(base);
    expect(terms.interest).toBe("10% per 2 weeks, on the unpaid balance");
    expect(terms.payment).toContain("$50.00 every 2 weeks (minimum)");
  });

  it("flat: total interest and the number of instalments", () => {
    const terms = slipTerms({
      ...base,
      interestMethod: "FLAT",
      interestPaise: 3000,
      totalPayablePaise: 33000,
      numberOfInstalments: 6,
      instalmentPaise: 5500,
      frequency: "MONTHLY",
    });
    expect(terms.interest).toBe("10% of the loan ($30.00 in total)");
    expect(terms.payment).toBe("6 x $55.00, every month (total $330.00)");
  });
});

describe("slipMessage", () => {
  it("names the customer, the amount, the interest and the first payment", () => {
    const text = slipMessage({
      customerName: "Stephanie",
      loan: base,
      reference: "#813754225",
      method: "BANK_TRANSFER",
    });
    expect(text).toContain("Hello Stephanie, your loan of $300.00 is ready.");
    expect(text).toContain("Transfer no.: #813754225");
    expect(text).toContain("First payment: 08 Dec 2026");
  });

  it("leaves the reference line out when there is none", () => {
    const text = slipMessage({ customerName: "A", loan: base, reference: null });
    expect(text).not.toContain("no.:");
  });
});

describe("top-up slip", () => {
  const top: TopUpSlipInput = {
    amountPaise: 50000,
    balanceBeforePaise: 90000,
    balanceAfterPaise: 140000,
    loanRate: "10.000",
    topUpRate: null,
    applies: "NEW_ONLY",
    frequency: "MONTHLY",
    instalmentPaise: 20000,
    firstDueDate: "2027-01-01",
  };

  it("says which rate applies to what", () => {
    expect(topUpTerms(top).interest).toBe("10% per month, on the unpaid balance");
    expect(topUpTerms({ ...top, topUpRate: "12.000" }).interest).toBe(
      "10% per month on the old balance, 12% per month on the new money",
    );
    expect(topUpTerms({ ...top, topUpRate: "12", applies: "WHOLE" }).interest).toBe(
      "12% per month, on the whole unpaid balance",
    );
  });

  it("the message names the new money, the new balance and the reference", () => {
    const text = topUpMessage({
      customerName: "Stephanie",
      loanCode: "CL-08",
      top,
      method: "CHEQUE",
      reference: "000123",
    });
    expect(text).toContain("$500.00 has been added to your loan CL-08.");
    expect(text).toContain("Cheque no.: 000123");
    expect(text).toContain("New balance: $1,400.00 (before $900.00 + $500.00)");
    expect(text).toContain("Next payment: 01 Jan 2027");
  });
});

describe("flat top-up slip", () => {
  it("shows the interest added and what is left to pay", () => {
    const text = flatTopUpMessage({
      customerName: "Ravi",
      loanCode: "CL-01",
      reference: null,
      top: {
        amountPaise: 50000,
        interestPaise: 5000,
        rate: "10",
        balanceBeforePaise: 66000,
        frequency: "MONTHLY",
        instalmentPaise: 11000,
        instalmentsLeft: 11,
        firstDueDate: "2026-12-05",
      },
    });
    expect(text).toContain("10% of the new money ($50.00)");
    expect(text).toContain("Balance to pay: $1,210.00");
    expect(text).toContain("11 instalments left");
  });
});

describe("originalTerms", () => {
  const now: SlipLoan = {
    principalPaise: 150_000,
    interestMethod: "FLAT",
    interestType: "PERCENT_OF_LOAN",
    interestRate: "10",
    interestPaise: 15_000,
    totalPayablePaise: 165_000,
    numberOfInstalments: 15,
    instalmentPaise: 11_000,
    frequency: "MONTHLY",
    firstDueDate: "2026-09-05",
  };
  const topUps = [{ amountPaise: 50_000, interestPaise: 5_000 }];

  it("takes the top-ups out of a flat loan", () => {
    expect(originalTerms(now, topUps, 10)).toMatchObject({
      principalPaise: 100_000,
      interestPaise: 10_000,
      totalPayablePaise: 110_000,
      numberOfInstalments: 10,
    });
    expect(originalTerms(now, topUps, null).numberOfInstalments).toBe(10);
  });

  it("changes only the amount of a reducing loan, and nothing without top-ups", () => {
    const reducing = originalTerms({ ...now, interestMethod: "REDUCING" }, topUps, null);
    expect(reducing).toMatchObject({ principalPaise: 100_000, numberOfInstalments: 15 });
    expect(originalTerms(now, [], 10)).toBe(now);
  });
});
