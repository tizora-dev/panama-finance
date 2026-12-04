// Rules for passwords and for locking an account after wrong tries. Shared by sign-in and change-password.

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 100;

/** What is wrong with the new password, or null when it is fine. */
export function checkNewPassword(current: string, next: string, confirm: string): string | null {
  if (!current) return "Enter your current password.";
  if (next.length < MIN_PASSWORD_LENGTH) {
    return `The new password needs at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (next.length > MAX_PASSWORD_LENGTH) return "The new password is too long.";
  if (next === current) return "The new password must be different from the current one.";
  if (next !== confirm) return "The two new passwords do not match.";
  return null;
}

/** The same rule as when an Owner adds an agent: 3 to 30 letters, digits, dot, dash or underscore, starting with a letter or digit. */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,29}$/;

/** The username in the form it is stored (trimmed, lower case). */
export function normaliseUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** What is wrong with a username, or null when it is fine. */
export function checkUsername(value: string): string | null {
  const username = normaliseUsername(value);
  if (!USERNAME_PATTERN.test(username)) {
    return "Username: 3 to 30 letters, digits, dot, dash or underscore, starting with a letter or digit.";
  }
  return null;
}
