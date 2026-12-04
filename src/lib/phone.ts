/**
 * A phone number can only hold digits, spaces, dashes and a leading "+". Anything else typed or pasted
 * is dropped at once, so letters can never get into a number box.
 */
export function onlyPhoneCharacters(value: string): string {
  const cleaned = value.replace(/[^\d+\s-]/g, "");
  const plus = cleaned.startsWith("+") ? "+" : "";
  return plus + cleaned.replace(/\+/g, "");
}

/**
 * A link that opens WhatsApp on this number with the message typed in, ready to send. WhatsApp needs
 * the country code: a number without "+" gets Panama's (507) when it has 8 digits and India's (91)
 * when it has 10. Returns null when the number cannot be used.
 */
export function whatsappUrl(mobile: string, message: string): string | null {
  const international = mobile.trim().startsWith("+");
  let digits = mobile.replace(/\D/g, "");
  if (!international && digits.length === 8) digits = `507${digits}`;
  if (!international && digits.length === 10) digits = `91${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
