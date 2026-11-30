import {
  ensureFreshAccessToken,
  expireSession,
  getToken,
  refreshAccessToken,
  waitForAuthReady,
} from "@/lib/tokenManager";
import {
  decideAuthRecovery,
  normalizeTransportError,
  parseRetryAfterSeconds,
  withTransientRetry,
} from "@/lib/requestCore";
import { useConfigWarningStore } from "@/store/useConfigWarningStore";
import Constants from "expo-constants";

const PRODUCTION_URL = "https://api.myterraceapp.com";
// WARNING: cleartext HTTP — only selected when EXPO_PUBLIC_MY_TERRACE_APP_BACKEND=development.
// Avoid using on shared/untrusted networks; prefer HTTPS via a local tunnel
// (e.g. ngrok / localtunnel) when testing with bearer-token auth.
// const DEVELOPMENT_URL = "http://192.168.1.11:4200";

const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.50:8081" or "10.0.2.2:8081"
let packagerIp = hostUri ? hostUri.split(":")[0] : null;

// 💡 Replace 4200 with your backend port
const DEVELOPMENT_URL = `http://${packagerIp || "localhost"}:4200`;

// Single source of truth for backend selection: EXPO_PUBLIC_MY_TERRACE_APP_BACKEND=development|live
// (see .env). Must carry the EXPO_PUBLIC_ prefix — Metro only inlines .env vars into
// process.env for client code when they're prefixed that way; an unprefixed name here
// would always read as undefined at runtime regardless of what .env sets.
// Any other/missing value falls back to production rather than silently
// resolving to a LAN IP (e.g. 192.168.x.x:4200) that no longer has a server running.
const backendEnv = process.env.EXPO_PUBLIC_MY_TERRACE_APP_BACKEND;
if (__DEV__ && backendEnv !== "development" && backendEnv !== "live") {
  const message = `Invalid or missing EXPO_PUBLIC_MY_TERRACE_APP_BACKEND ("${backendEnv}"). Expected "development" or "live". Falling back to live/production.`;
  console.warn(`[httpMethods] ${message}`);
  // Also surface it in-app (ConfigWarningBanner) — most testers on a device
  // never see the Metro console, only the JS warning above.
  useConfigWarningStore.getState().setWarning(message);
}

// Release builds must never resolve to the LAN/localhost dev URL (on a real device
// "localhost" is the phone itself and cleartext HTTP is blocked), so the dev URL is
// honoured only in __DEV__ bundles, regardless of what .env held at build time.
export const API_BASE = __DEV__ && backendEnv === "development" ? DEVELOPMENT_URL : PRODUCTION_URL;


// Build headers with Authorization token if present. Skips Content-Type for
// FormData bodies — fetch must set its own multipart boundary, and forcing
// application/json here breaks multipart uploads (e.g. image attachments).
function buildHeaders(isFormData: boolean, token: string | null, extra?: Record<string, string>) {
  return {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  } as Record<string, string>;
}

async function handleResponse<T>(r: Response, authed = true): Promise<T> {
  let json: any = {};
  try {
    json = await r.json();
  } catch {
    // Non-JSON response (rare) – keep empty json silently
  }

  if (!r.ok) {
    const message = json?.error || json?.message || `HTTP ${r.status}`;
    const err: any = new Error(message);
    err.status = r.status;
    err.body = json;
    // 429 / 503 carry Retry-After; surfaced so screens can say "try again in N minutes".
    const retryAfter = parseRetryAfterSeconds(r.headers?.get?.("Retry-After"));
    if (retryAfter) err.retryAfterSeconds = retryAfter;
    throw err;
  }
  return json as T;
}

export type RequestOptions = {
  /** Abort after this long (default 30s; uploads use longer). */
  timeoutMs?: number;
  /** Lets the caller cancel the request (e.g. an upload's Cancel button). */
  signal?: AbortSignal;
};

const DEFAULT_TIMEOUT_MS = 30000;

// Generic request wrapper
let __apiCallCount = 0;

// One network attempt, including the single 401 recovery (refresh or reuse of an
// already-refreshed token). Failures that never got an HTTP answer surface as
// friendly errors (code OFFLINE / TIMEOUT / CANCELLED), never "Network request failed".
async function sendOnce<T>(
  method: string,
  path: string,
  body: any,
  opts: RequestOptions,
  retried: boolean,
): Promise<T> {
  // Don't fire authenticated calls before the stored session is restored, and
  // renew a token that is about to expire so the call doesn't 401 at all.
  await waitForAuthReady();
  if (getToken() && !retried) await ensureFreshAccessToken();
  // The bearer this exact request carries; compared with the store's token on a
  // 401 so a stale answer never triggers a second refresh or logs out a newer session.
  const sentToken = getToken();

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onCallerAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener("abort", onCallerAbort, { once: true });
  }

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method,
      headers: buildHeaders(isFormData, sentToken),
      credentials: "include",
      signal: controller.signal,
      ...(body !== undefined ? { body: isFormData ? body : JSON.stringify(body) } : {}),
    });
    clearTimeout(timeoutId);
    return await handleResponse<T>(r);
  } catch (rawError: any) {
    clearTimeout(timeoutId);
    const error = normalizeTransportError(rawError, { timedOut, cancelled: !!opts.signal?.aborted });
    const recovery = decideAuthRecovery(error, { sentToken, currentToken: getToken(), retried });
    if (recovery === "retry-with-current-token") {
      // Another request already refreshed the token: retry once with it, no second refresh.
      return sendOnce<T>(method, path, body, opts, true);
    }
    if (recovery === "refresh") {
      // One refresh for any number of concurrent 401s (single-flight in the
      // store); then retry exactly once — no retry loops.
      const outcome = await refreshAccessToken();
      if (outcome === "ok") return sendOnce<T>(method, path, body, opts, true);
      // "invalid": the store already logged the user out. "network": keep the
      // session and surface the original error so the caller can show retry.
    } else if (recovery === "expire") {
      expireSession();
    }
    throw error;
  } finally {
    opts.signal?.removeEventListener("abort", onCallerAbort);
  }
}

async function request<T>(method: string, path: string, body?: any, opts: RequestOptions = {}): Promise<T> {
  if (__DEV__) {
    console.log(`[API #${++__apiCallCount}] ${method} ${path}`);
  }
  // Idempotent GETs get exactly one automatic retry on a network failure or a
  // 502/503/504; writes are never retried automatically.
  return withTransientRetry(method, () => sendOnce<T>(method, path, body, opts, false));
}

export const Get = <T>(path: string) => request<T>("GET", path);
// `opts` lets multipart uploads set a longer timeout and a cancel signal.
export const Post = <T>(path: string, body: any, opts?: RequestOptions) => request<T>("POST", path, body, opts);
export const Put = <T>(path: string, body: any) => request<T>("PUT", path, body);
export const Patch = <T>(path: string, body: any) => request<T>("PATCH", path, body);
export const Delete = <T>(path: string, body?: any) => request<T>("DELETE", path, body);

// Explicit unauthenticated POST (e.g. login / verify-otp) if needed
export async function PostPublic<T>(path: string, body: any): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, DEFAULT_TIMEOUT_MS);

  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      signal: controller.signal,
      body: JSON.stringify(body),
    });
    clearTimeout(timeoutId);
    return await handleResponse<T>(r, false);
  } catch (error) {
    clearTimeout(timeoutId);
    throw normalizeTransportError(error, { timedOut });
  }
}
