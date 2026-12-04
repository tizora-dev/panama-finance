import { beforeAll, describe, expect, it } from "vitest";
import {
  linkToken,
  readLinkToken,
  readReceiptToken,
  receiptToken,
  RECEIPT_LINK_DAYS,
} from "@/lib/payments/receipt-link";

const id = "d6586ed4-6588-4ecd-833b-6f286afd36e1";
const day = 24 * 60 * 60 * 1000;

beforeAll(() => {
  process.env.SESSION_SECRET = "test-only-secret-0123456789-0123456789";
});

describe("receipt link", () => {
  it("opens the receipt it was made for, until it runs out", () => {
    const token = receiptToken(id, 0);
    expect(readReceiptToken(token, day)).toBe(id);
    expect(readReceiptToken(token, (RECEIPT_LINK_DAYS + 1) * day)).toBeNull();
  });

  it("refuses a changed or made-up link", () => {
    const [, expires, signature] = receiptToken(id, 0).split(".");
    expect(readReceiptToken(`another-payment.${expires}.${signature}`, 0)).toBeNull();
    expect(readReceiptToken(`${id}.${Number(expires) + 999999}.${signature}`, 0)).toBeNull();
    expect(readReceiptToken(`${id}.${expires}.x`, 0)).toBeNull();
    expect(readReceiptToken("nonsense", 0)).toBeNull();
  });
});

describe("slip links", () => {
  it("opens only the kind of slip it was made for", () => {
    const token = linkToken("loan-slip-link", id, 0);
    expect(readLinkToken("loan-slip-link", token, day)).toBe(id);
    expect(readLinkToken("refinance-slip-link", token, day)).toBeNull();
    expect(readReceiptToken(token, day)).toBeNull();
  });
});
