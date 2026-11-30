import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OTP_RATE_LIMITED_MESSAGE,
  OTP_UNAVAILABLE_MESSAGE,
  SERVER_ERROR_MESSAGE,
  describeOtpError,
  formatWait,
  isOtpRejection,
  isValidIndianMobile,
  normalizeMobileInput,
} from "../authErrors";
import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE, normalizeTransportError } from "../requestCore";

const httpError = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(message), { status, body: { error: message }, ...extra });
const FALLBACK = "Failed to send OTP. Please try again.";

test("429 shows a friendly rate-limit message, never the raw server string", () => {
  const raw = "Too many OTP requests. Please try again later.";
  const msg = describeOtpError(httpError(429, raw), FALLBACK);
  assert.equal(msg, OTP_RATE_LIMITED_MESSAGE);
  assert.notEqual(msg, raw);
});

test("429 with Retry-After tells the user how long to wait (rounded up)", () => {
  assert.equal(describeOtpError(httpError(429, "x", { retryAfterSeconds: 45 }), FALLBACK), "Too many attempts. Please try again in 45 seconds.");
  assert.equal(describeOtpError(httpError(429, "x", { retryAfterSeconds: 61 }), FALLBACK), "Too many attempts. Please try again in 2 minutes.");
  assert.equal(describeOtpError(httpError(429, "x", { retryAfterSeconds: 60 }), FALLBACK), "Too many attempts. Please try again in 1 minute.");
});

test("503 (OTP login switched off) shows the unavailable message, not the raw server string", () => {
  const msg = describeOtpError(httpError(503, "OTP login is temporarily unavailable..."), FALLBACK);
  assert.equal(msg, OTP_UNAVAILABLE_MESSAGE);
});

test("a network failure and a timeout (as produced by the request layer) get friendly messages", () => {
  const net = normalizeTransportError(new TypeError("Network request failed"), { timedOut: false });
  assert.equal(describeOtpError(net, FALLBACK), OFFLINE_MESSAGE);
  const to = normalizeTransportError(Object.assign(new Error("Aborted"), { name: "AbortError" }), { timedOut: true });
  assert.equal(describeOtpError(to, FALLBACK), TIMEOUT_MESSAGE);
});

test("other 5xx -> generic server message; 4xx keep the server's wording; unknown errors use the screen fallback", () => {
  assert.equal(describeOtpError(httpError(500, "ER_DUP_ENTRY: leak"), FALLBACK), SERVER_ERROR_MESSAGE);
  assert.equal(describeOtpError(httpError(400, "Invalid OTP"), FALLBACK), "Invalid OTP");
  assert.equal(describeOtpError(new Error("Aborted"), FALLBACK), FALLBACK);
  assert.equal(describeOtpError(undefined, FALLBACK), FALLBACK);
});

test("only a real 4xx rejection marks the OTP as incorrect (not 429 / 503 / offline)", () => {
  assert.equal(isOtpRejection(httpError(400, "Invalid OTP")), true);
  assert.equal(isOtpRejection(httpError(401, "OTP expired")), true);
  assert.equal(isOtpRejection(httpError(429, "slow down")), false);
  assert.equal(isOtpRejection(httpError(503, "unavailable")), false);
  assert.equal(isOtpRejection(normalizeTransportError(new TypeError("Network request failed"), { timedOut: false })), false);
});

test("formatWait rounds up and pluralises", () => {
  assert.equal(formatWait(1), "1 second");
  assert.equal(formatWait(0.2), "1 second");
  assert.equal(formatWait(59), "59 seconds");
  assert.equal(formatWait(120), "2 minutes");
});

test("mobile validation: standard 6-9 rule, with 0000000000 as the single exact exception", () => {
  for (const ok of ["9876543210", "6000000000", "7123456789", "8999999999", "0000000000"]) assert.equal(isValidIndianMobile(ok), true, ok);
  for (const bad of ["", "1", "9", "987654321", "98765432100", "5876543210", "0123456789", "1000000000", "0000000001", "0000000002", "00000000000", "000000000", "00000000", "abcdefghij", "98765 43210", "+919876543210", "+910000000000"]) {
    assert.equal(isValidIndianMobile(bad), false, JSON.stringify(bad));
  }
});

test("mobile input normalisation: strips +91/91/0091/0 once, keeps leading zeros, never alters a typed number", () => {
  const cases: [string, string][] = [
    ["+91 0000000000", "0000000000"], ["+910000000000", "0000000000"], ["910000000000", "0000000000"], ["0000000000", "0000000000"],
    ["+91 98765 43210", "9876543210"], ["919876543210", "9876543210"], ["09876543210", "9876543210"], ["0091 9876543210", "9876543210"],
    ["98765-43210", "9876543210"], ["9123456789", "9123456789"], ["91", "91"], ["9198", "9198"], ["abc", ""], ["", ""],
  ];
  for (const [input, want] of cases) assert.equal(normalizeMobileInput(input), want, JSON.stringify(input));
  // typed digit by digit: every prefix of 9123456789 is unchanged (a leading 91 is a real number here, not a country code)
  const typed = "9123456789";
  for (let i = 1; i <= 10; i++) assert.equal(normalizeMobileInput(typed.slice(0, i)), typed.slice(0, i));
  // end to end: what the admin pastes passes; anything that is not the exception still fails
  assert.equal(isValidIndianMobile(normalizeMobileInput("+91 0000000000")), true);
  assert.equal(isValidIndianMobile(normalizeMobileInput("+91 0000000001")), false);
  assert.equal(isValidIndianMobile(normalizeMobileInput("+91 5876543210")), false);
});
