/**
 * User-facing messages for the OTP login flow (send-otp / verify-otp).
 * Pure (no React Native imports) so it can be unit tested under node.
 *
 * The backend rate-limits both endpoints (429 + Retry-After) and answers 503
 * when OTP login is switched off; neither must reach the user as a raw
 * server string, and a dropped connection must not read as "wrong OTP".
 */
import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE, errorLike } from "./requestCore";

export const OTP_RATE_LIMITED_MESSAGE = "Too many attempts. Please wait a few minutes and try again.";
export const OTP_UNAVAILABLE_MESSAGE = "OTP login is temporarily unavailable. Please try again in a little while.";
export const SERVER_ERROR_MESSAGE = "Something went wrong on our side. Please try again.";

/** "45 seconds", "1 minute", "10 minutes" — rounded up so the user never retries too early. */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.ceil(s / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}

/**
 * Message for a failed send-otp / verify-otp call.
 * 4xx answers (e.g. "Invalid OTP") keep the server's own wording; anything we
 * cannot classify falls back to the screen's generic message instead of
 * leaking strings like "Aborted" or "JSON Parse error".
 */
export function describeOtpError(err: unknown, fallback: string): string {
  const { status, code, message, retryAfterSeconds: wait } = errorLike(err);
  if (status === 429) {
    return typeof wait === "number" && wait > 0
      ? `Too many attempts. Please try again in ${formatWait(wait)}.`
      : OTP_RATE_LIMITED_MESSAGE;
  }
  if (status === 503) return OTP_UNAVAILABLE_MESSAGE;
  if (code === "OFFLINE") return OFFLINE_MESSAGE;
  if (code === "TIMEOUT") return TIMEOUT_MESSAGE;
  if (typeof status === "number" && status >= 500) return SERVER_ERROR_MESSAGE;
  if (typeof status === "number" && typeof message === "string" && message.trim()) return message;
  return fallback;
}

/**
 * True only when the server actually rejected the code (4xx, not rate-limited).
 * Rate limits, outages and connection failures must not paint the OTP boxes as "incorrect".
 */
export function isOtpRejection(err: unknown): boolean {
  const { status } = errorLike(err);
  return typeof status === "number" && status >= 400 && status < 500 && status !== 429;
}

/**
 * The ONE national number exempt from the normal mobile rule: the existing Super Admin sign-in
 * identifier +91 0000000000. Exact string match only, so no other zero-prefixed number passes.
 * This is input validation only: OTP, session and role checks stay on the server, and no privilege
 * is ever derived from the number on the client.
 */
export const SUPER_ADMIN_NATIONAL_NUMBER = "0000000000";

/**
 * Mobile as typed in the 10-digit field (the +91 is shown beside it and added by the backend).
 * Standard rule: exactly 10 digits starting 6-9. Handled as a STRING so leading zeros survive.
 */
export function isValidIndianMobile(input: string): boolean {
  return input === SUPER_ADMIN_NATIONAL_NUMBER || /^[6-9]\d{9}$/.test(input);
}

/**
 * Field text -> the 10-digit national number. Digits only; a pasted/autofilled country or trunk prefix
 * (+91, 91, 0091, 0) is removed exactly once, and only when the input is longer than 10 digits, so a
 * number typed digit by digit (e.g. 9123456789) is never altered. Keeps leading zeros.
 */
export function normalizeMobileInput(value: string): string {
  let d = String(value ?? "").replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("00")) d = d.slice(2); // 00 international prefix
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2); // country code
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1); // national trunk zero
  return d.slice(0, 10);
}
