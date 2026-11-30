import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CANCELLED_MESSAGE,
  OFFLINE_MESSAGE,
  TIMEOUT_MESSAGE,
  TRANSIENT_RETRY_DELAY_MS,
  decideAuthRecovery,
  isHardAuthError,
  normalizeTransportError,
  parseRetryAfterSeconds,
  shouldRetryTransient,
  withTransientRetry,
} from "../requestCore";

const httpError = (status: number, body: Record<string, unknown> = {}, message = `HTTP ${status}`) =>
  Object.assign(new Error(message), { status, body });
const offline = () => normalizeTransportError(new TypeError("Network request failed"), { timedOut: false });

// ---- error normalisation ---------------------------------------------------

test("a dropped connection becomes a friendly OFFLINE error, not 'Network request failed'", () => {
  const err = normalizeTransportError(new TypeError("Network request failed"), { timedOut: false });
  assert.equal(err.message, OFFLINE_MESSAGE);
  assert.equal(err.code, "OFFLINE");
  assert.equal(err.status, undefined);
});

test("our own timeout (abort) becomes a friendly TIMEOUT error, not 'Aborted'", () => {
  const abort = Object.assign(new Error("Aborted"), { name: "AbortError" });
  assert.equal(normalizeTransportError(abort, { timedOut: true }).message, TIMEOUT_MESSAGE);
  assert.equal(normalizeTransportError(abort, { timedOut: true }).code, "TIMEOUT");
  // an AbortError with no flag set is still a timeout-class failure, never a raw "Aborted"
  assert.equal(normalizeTransportError(abort, { timedOut: false }).code, "TIMEOUT");
});

test("a caller cancel is reported as CANCELLED, not as a timeout", () => {
  const abort = Object.assign(new Error("Aborted"), { name: "AbortError" });
  const err = normalizeTransportError(abort, { timedOut: false, cancelled: true });
  assert.equal(err.code, "CANCELLED");
  assert.equal(err.message, CANCELLED_MESSAGE);
});

test("HTTP errors and unrecognised errors pass through untouched", () => {
  const http = httpError(500, { error: "boom" });
  assert.equal(normalizeTransportError(http, { timedOut: false }), http);
  const cyclic = new TypeError("Converting circular structure to JSON");
  assert.equal(normalizeTransportError(cyclic, { timedOut: false }), cyclic);
  const other = new Error("something else");
  assert.equal(normalizeTransportError(other, { timedOut: false }), other);
});

test("Retry-After accepts seconds and HTTP dates and ignores junk", () => {
  assert.equal(parseRetryAfterSeconds("120"), 120);
  assert.equal(parseRetryAfterSeconds("1.2"), 2);
  assert.equal(parseRetryAfterSeconds("0"), undefined);
  assert.equal(parseRetryAfterSeconds(""), undefined);
  assert.equal(parseRetryAfterSeconds(null), undefined);
  assert.equal(parseRetryAfterSeconds("soon"), undefined);
  const now = Date.parse("2026-01-01T00:00:00Z");
  assert.equal(parseRetryAfterSeconds("Thu, 01 Jan 2026 00:01:30 GMT", now), 90);
  assert.equal(parseRetryAfterSeconds("Wed, 31 Dec 2025 23:00:00 GMT", now), undefined);
});

// ---- retry policy ----------------------------------------------------------

test("only an idempotent GET is retried, once, and only for offline / gateway failures", () => {
  assert.equal(shouldRetryTransient("GET", offline(), 0), true);
  assert.equal(shouldRetryTransient("get", offline(), 0), true);
  assert.equal(shouldRetryTransient("GET", httpError(503), 0), true);
  assert.equal(shouldRetryTransient("GET", httpError(502), 0), true);
  assert.equal(shouldRetryTransient("GET", httpError(504), 0), true);
  assert.equal(shouldRetryTransient("GET", offline(), 1), false, "never a second retry");
  // not transient: a timeout (already waited the full timeout), client errors, rate limits
  assert.equal(shouldRetryTransient("GET", normalizeTransportError(Object.assign(new Error("x"), { name: "AbortError" }), { timedOut: true }), 0), false);
  for (const status of [400, 401, 403, 404, 409, 429, 500]) {
    assert.equal(shouldRetryTransient("GET", httpError(status), 0), false, `status ${status}`);
  }
});

test("writes are NEVER auto-retried, whatever the failure", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(shouldRetryTransient(method, offline(), 0), false, method);
    assert.equal(shouldRetryTransient(method, httpError(503), 0), false, method);
  }
});

test("withTransientRetry: a GET that fails offline once succeeds on the retry after the short backoff", async () => {
  let calls = 0;
  const sleeps: number[] = [];
  const result = await withTransientRetry(
    "GET",
    async () => {
      calls++;
      if (calls === 1) throw offline();
      return "ok";
    },
    async (ms) => { sleeps.push(ms); },
  );
  assert.equal(result, "ok");
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [TRANSIENT_RETRY_DELAY_MS]);
});

test("withTransientRetry: a GET that keeps failing is attempted exactly twice, then the error surfaces", async () => {
  let calls = 0;
  await assert.rejects(
    withTransientRetry("GET", async () => { calls++; throw offline(); }, async () => {}),
    (e: unknown) => (e as { code?: string; message?: string }).code === "OFFLINE" && (e as Error).message === OFFLINE_MESSAGE,
  );
  assert.equal(calls, 2);
});

test("withTransientRetry: POST runs once and never sleeps/retries", async () => {
  let calls = 0;
  let slept = false;
  await assert.rejects(
    withTransientRetry("POST", async () => { calls++; throw offline(); }, async () => { slept = true; }),
    (e: unknown) => (e as { code?: string }).code === "OFFLINE",
  );
  assert.equal(calls, 1);
  assert.equal(slept, false);
});

test("withTransientRetry: a GET 404 is not retried", async () => {
  let calls = 0;
  await assert.rejects(withTransientRetry("GET", async () => { calls++; throw httpError(404); }, async () => {}));
  assert.equal(calls, 1);
});

// ---- 401 handling ----------------------------------------------------------

const expired = () => httpError(401, { tokenExpired: true, error: "Token expired. Please login again." });

test("an expired token with no newer token triggers a refresh", () => {
  assert.equal(decideAuthRecovery(expired(), { sentToken: "A", currentToken: "A", retried: false }), "refresh");
});

test("a 401 that arrives AFTER another request already refreshed retries with the new token, with no second refresh", () => {
  // Two requests went out with token A; one refresh completed (token is now B) before the second 401 landed.
  assert.equal(
    decideAuthRecovery(expired(), { sentToken: "A", currentToken: "B", retried: false }),
    "retry-with-current-token",
  );
});

test("an expired 401 for a session that was logged out meanwhile does nothing", () => {
  assert.equal(decideAuthRecovery(expired(), { sentToken: "A", currentToken: null, retried: false }), "none");
});

test("the retried request being refused as expired ends the session (no retry loop)", () => {
  assert.equal(decideAuthRecovery(expired(), { sentToken: "B", currentToken: "B", retried: true }), "expire");
});

test("a hard 401 (invalid token / user not found) expires only the session that actually sent it", () => {
  const hard = httpError(401, { error: "Invalid token. User not found." });
  assert.equal(decideAuthRecovery(hard, { sentToken: "A", currentToken: "A", retried: false }), "expire");
  assert.equal(decideAuthRecovery(hard, { sentToken: "A", currentToken: "B", retried: false }), "none");
  assert.equal(decideAuthRecovery(hard, { sentToken: "A", currentToken: null, retried: false }), "none");
});

test("sessionInvalid (revoked session after logout) is a hard error and never logs out a newer session", () => {
  const revoked = httpError(401, { error: "Your session has ended. Please login again.", sessionInvalid: true });
  assert.equal(isHardAuthError(revoked), true);
  assert.equal(decideAuthRecovery(revoked, { sentToken: "A", currentToken: "A", retried: false }), "expire");
  // Logged out, then signed in as someone else: the stale answer for the old token must be ignored.
  assert.equal(decideAuthRecovery(revoked, { sentToken: "A", currentToken: "NEW", retried: false }), "none");
  assert.equal(decideAuthRecovery(revoked, { sentToken: "A", currentToken: null, retried: false }), "none");
});

test("requests without a token, and non-401 errors, never touch the session", () => {
  assert.equal(decideAuthRecovery(expired(), { sentToken: null, currentToken: null, retried: false }), "none");
  assert.equal(decideAuthRecovery(httpError(403, { error: "Forbidden" }), { sentToken: "A", currentToken: "A", retried: false }), "none");
  assert.equal(decideAuthRecovery(httpError(500), { sentToken: "A", currentToken: "A", retried: false }), "none");
  assert.equal(decideAuthRecovery(offline(), { sentToken: "A", currentToken: "A", retried: false }), "none");
  assert.equal(decideAuthRecovery(httpError(401, { error: "Some other 401" }), { sentToken: "A", currentToken: "A", retried: false }), "none");
});
