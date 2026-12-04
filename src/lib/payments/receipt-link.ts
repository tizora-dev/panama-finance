// A link a customer can open without signing in, to get the PDF of one receipt. It is signed with
// SESSION_SECRET, so it cannot be guessed or changed to show another receipt, and it stops working
// after a few weeks. Anyone who has the link can open it until then.

import { createHmac, timingSafeEqual } from "node:crypto";

export const RECEIPT_LINK_DAYS = 30;

function sign(payload: string, purpose = "receipt-link"): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or too short (use at least 32 characters).");
  }
  // The prefix keeps this signature useless as anything else, such as a login cookie.
  return createHmac("sha256", secret).update(`${purpose}:${payload}`).digest("base64url");
}

/** What a link opens. A link made for one kind cannot be used for another. */
export type LinkKind = "receipt-link" | "loan-slip-link" | "refinance-slip-link";

export function linkToken(kind: LinkKind, id: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + RECEIPT_LINK_DAYS * 24 * 60 * 60;
  const payload = `${id}.${expires}`;
  return `${payload}.${sign(payload, kind)}`;
}

/** What the link is for, or null when it was changed or has run out. */
export function readLinkToken(kind: LinkKind, token: string, now = Date.now()): string | null {
  const [id, expires, signature, ...rest] = token.split(".");
  if (!id || !expires || !signature || rest.length > 0) return null;
  const given = Buffer.from(signature);
  const wanted = Buffer.from(sign(`${id}.${expires}`, kind));
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  return Number(expires) * 1000 > now ? id : null;
}

export const receiptToken = (paymentId: string, now = Date.now()) =>
  linkToken("receipt-link", paymentId, now);

/** The payment the link is for, or null when it was changed or has run out. */
export const readReceiptToken = (token: string, now = Date.now()) =>
  readLinkToken("receipt-link", token, now);
