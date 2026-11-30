/**
 * Pure request-policy helpers behind lib/httpMethods.ts. Deliberately free of
 * React Native / store imports so the retry, error-normalisation and
 * auth-recovery rules can be unit tested under plain node.
 */

export type ApiErrorCode = "OFFLINE" | "TIMEOUT" | "CANCELLED";

export const OFFLINE_MESSAGE = "No connection. Please check your internet and try again.";
export const TIMEOUT_MESSAGE = "Request timed out. Please try again.";
export const CANCELLED_MESSAGE = "Request cancelled.";

/** Delay before the single automatic retry of a failed idempotent GET. */
export const TRANSIENT_RETRY_DELAY_MS = 400;

// What fetch() rejects with when no HTTP response was received at all:
// React Native => TypeError("Network request failed"); browsers use the others.
const NETWORK_FAILURE_RE =
  /network request failed|failed to fetch|load failed|networkerror|internet connection appears to be offline/i;

/** The fields this module reads off a thrown value (HTTP errors carry status/body, transport ones a code). */
export type ErrorLike = {
  status?: unknown;
  code?: unknown;
  name?: unknown;
  message?: unknown;
  retryAfterSeconds?: unknown;
  body?: { tokenExpired?: unknown; sessionInvalid?: unknown; error?: unknown } | null;
};

/** Safe view of an unknown thrown value; never throws, never returns null. */
export const errorLike = (e: unknown): ErrorLike => (typeof e === "object" && e !== null ? (e as ErrorLike) : {});

function makeApiError(message: string, code: ApiErrorCode, cause: unknown): Error {
  return Object.assign(new Error(message), { code, cause });
}

/**
 * Turns a transport-level failure (no HTTP response) into an error whose
 * `message` is safe to show to a user, tagged with `code`. Errors that already
 * carry an HTTP `status`, and anything unrecognised, are returned unchanged.
 */
export function normalizeTransportError(
  err: unknown,
  ctx: { timedOut: boolean; cancelled?: boolean },
): unknown {
  if (typeof errorLike(err).status === "number") return err;
  if (ctx.cancelled) return makeApiError(CANCELLED_MESSAGE, "CANCELLED", err);
  if (ctx.timedOut || errorLike(err).name === "AbortError") return makeApiError(TIMEOUT_MESSAGE, "TIMEOUT", err);
  if (err instanceof TypeError && NETWORK_FAILURE_RE.test(String(err.message))) {
    return makeApiError(OFFLINE_MESSAGE, "OFFLINE", err);
  }
  return err;
}

/** Parses a Retry-After header (delta-seconds or HTTP-date) into whole seconds, or undefined. */
export function parseRetryAfterSeconds(value: string | null | undefined, now: number = Date.now()): number | undefined {
  if (value == null) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return undefined;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const secs = Math.ceil(Number(trimmed));
    return secs > 0 ? secs : undefined;
  }
  const at = Date.parse(trimmed);
  if (!Number.isFinite(at)) return undefined;
  const secs = Math.ceil((at - now) / 1000);
  return secs > 0 ? secs : undefined;
}

// ---------------------------------------------------------------------------
// Transient retry (idempotent reads only)
// ---------------------------------------------------------------------------

const IDEMPOTENT_METHODS = new Set(["GET", "HEAD"]);

/** A failure worth one more try: the request never got an answer (offline) or a gateway hiccup. */
export function isTransientFailure(err: unknown): boolean {
  const { code, status } = errorLike(err);
  if (code === "OFFLINE") return true;
  return status === 502 || status === 503 || status === 504;
}

/**
 * Only idempotent reads are ever retried automatically. A timeout is NOT
 * retried (the caller already waited the full timeout), and POST/PUT/PATCH/
 * DELETE are never retried: a repeated write could be applied twice.
 */
export function shouldRetryTransient(method: string, err: unknown, attempt: number): boolean {
  return attempt === 0 && IDEMPOTENT_METHODS.has(String(method).toUpperCase()) && isTransientFailure(err);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs `run`, retrying a failed idempotent GET exactly once after a short backoff. */
export async function withTransientRetry<T>(
  method: string,
  run: () => Promise<T>,
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (!shouldRetryTransient(method, err, 0)) throw err;
    await sleep(TRANSIENT_RETRY_DELAY_MS);
    return run();
  }
}

// ---------------------------------------------------------------------------
// 401 handling
// ---------------------------------------------------------------------------

/** A 401 that a refresh can fix (access token expired), as opposed to a bad signature / unknown user. */
export const isExpiredAuthError = (err: unknown): boolean => {
  const e = errorLike(err);
  return e.status === 401 && (e.body?.tokenExpired === true || /expired/i.test(String(e.body?.error ?? e.message ?? "")));
};

/**
 * A 401 that refreshing cannot fix: unknown user / bad token, or the server
 * says this login session was revoked (`sessionInvalid`, e.g. after logout on
 * another device).
 */
export const isHardAuthError = (err: unknown): boolean => {
  const e = errorLike(err);
  return (
    e.status === 401 &&
    (e.body?.sessionInvalid === true || /invalid token|user not found/i.test(String(e.body?.error ?? e.message ?? "")))
  );
};

export type AuthRecovery = "none" | "retry-with-current-token" | "refresh" | "expire";

/**
 * What to do after a failed request.
 *  - sentToken: the bearer the failed request actually carried (null = none).
 *  - currentToken: the store's token now.
 * A 401 for a token that is no longer current (another request already
 * refreshed it, or the user logged out / switched account meanwhile) must not
 * trigger a second refresh and must never log out the newer session.
 */
export function decideAuthRecovery(
  err: unknown,
  opts: { sentToken: string | null; currentToken: string | null; retried: boolean },
): AuthRecovery {
  const { sentToken, currentToken, retried } = opts;
  if (!sentToken) return "none";
  const expired = isExpiredAuthError(err);
  const hard = isHardAuthError(err);
  if (!expired && !hard) return "none";
  if (expired && !retried) {
    if (!currentToken) return "none"; // logged out meanwhile: nothing to refresh
    if (currentToken !== sentToken) return "retry-with-current-token"; // refreshed by a concurrent request
    return "refresh";
  }
  // Hard rejection, or the freshly refreshed token was refused too.
  if (currentToken !== sentToken) return "none"; // stale answer for a replaced/cleared session
  return "expire";
}
