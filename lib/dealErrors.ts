// Turns whatever lib/httpMethods throws (an Error carrying `status`/`body`, or a transport error with
// `code` OFFLINE/TIMEOUT) into one normalized shape for the Deals screens. Pure, no RN imports.

export const INSUFFICIENT_STOCK_TITLE = "Stock changed";
export const INSUFFICIENT_STOCK_MESSAGE =
  "Sorry! The remaining units have just been ordered by another buyer. Please update your quantity or try again when stock becomes available.";

export type DealApiError = {
  status?: number;
  /** Contract `errorCode` (INSUFFICIENT_STOCK, NO_DELIVERY_ADDRESS, ...). */
  errorCode?: string;
  /** Transport code from lib/requestCore: OFFLINE | TIMEOUT | CANCELLED. */
  transportCode?: string;
  message: string;
  remainingUnits?: number;
  retryAfterSeconds?: number;
  /** Field -> message, when the server reports per-field validation problems. */
  fieldErrors: Record<string, string>;
};

type ErrorLike = {
  status?: unknown;
  code?: unknown;
  message?: unknown;
  body?: unknown;
  retryAfterSeconds?: unknown;
};

const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * Per-field validation messages from an error body. The contract only promises `errorCode: "VALIDATION"`,
 * so this accepts the shapes the rest of this API family uses: `errors` / `fields` as either a
 * `{ field: message }` map or an array of `{ field|path|param, message|msg }`.
 */
export function serverFieldErrors(body: unknown): Record<string, string> {
  const root = asRecord(body);
  const out: Record<string, string> = {};
  if (!root) return out;
  // Single-field shape: { errorCode: "VALIDATION", field, message }
  if (typeof root.field === "string" && typeof root.message === "string") out[root.field] = root.message;
  for (const key of ["errors", "fields", "fieldErrors"]) {
    const raw = root[key];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const r = asRecord(item);
        const field = r && (r.field ?? r.path ?? r.param);
        const msg = r && (r.message ?? r.msg);
        if (typeof field === "string" && typeof msg === "string" && !(field in out)) out[field] = msg;
      }
    } else {
      const map = asRecord(raw);
      if (map) {
        for (const [field, msg] of Object.entries(map)) {
          if (typeof msg === "string" && !(field in out)) out[field] = msg;
          else if (Array.isArray(msg) && typeof msg[0] === "string" && !(field in out)) out[field] = msg[0];
        }
      }
    }
  }
  return out;
}

export function parseDealError(err: unknown, fallback = "Something went wrong. Please try again."): DealApiError {
  const e = (err ?? {}) as ErrorLike;
  const body = asRecord(e.body);
  const message = typeof e.message === "string" && e.message ? e.message : typeof body?.message === "string" ? body.message : fallback;
  const remaining = Number(body?.remainingUnits);
  return {
    status: typeof e.status === "number" ? e.status : undefined,
    errorCode: typeof body?.errorCode === "string" ? body.errorCode : undefined,
    transportCode: typeof e.code === "string" ? e.code : undefined,
    message: message === "undefined" ? fallback : message,
    ...(body && body.remainingUnits !== undefined && Number.isFinite(remaining) ? { remainingUnits: Math.max(0, Math.floor(remaining)) } : {}),
    ...(typeof e.retryAfterSeconds === "number" ? { retryAfterSeconds: e.retryAfterSeconds } : {}),
    fieldErrors: serverFieldErrors(body),
  };
}

/** HTTP 409 with errorCode INSUFFICIENT_STOCK (the status is not required: the code is the contract). */
export const isInsufficientStock = (err: unknown): boolean => parseDealError(err).errorCode === "INSUFFICIENT_STOCK";

/** The text shown for an API error. Stock and a few known codes get clear, fixed wording. */
export function dealErrorMessage(err: unknown, fallback?: string): string {
  const e = parseDealError(err, fallback);
  switch (e.errorCode) {
    case "INSUFFICIENT_STOCK":
      return INSUFFICIENT_STOCK_MESSAGE;
    case "NO_DELIVERY_ADDRESS":
      return "Add your tower and flat in your profile so we know where to deliver.";
    case "SELF_ORDER":
      return "You can't order your own deal.";
    case "DEADLINE_PASSED":
      return e.message || "The order deadline for this deal has passed.";
    case "DEAL_CLOSED":
      return e.message || "This deal is no longer accepting orders.";
    case "LOCK_TIMEOUT":
      return "The server is busy right now. Please try again in a moment.";
    default:
      return e.message;
  }
}

/** Errors after which the deal on screen is probably out of date and should be silently re-fetched. */
export function shouldResyncDeal(err: unknown): boolean {
  const { errorCode, status } = parseDealError(err);
  if (status === 404 || status === 409) return true;
  return ["INSUFFICIENT_STOCK", "DEAL_CLOSED", "DEADLINE_PASSED", "NOT_ELIGIBLE", "INVALID_TRANSITION"].includes(errorCode ?? "");
}

/** True when the user's profile lacks a delivery address (tower + flat). */
export const isNoDeliveryAddress = (err: unknown): boolean => parseDealError(err).errorCode === "NO_DELIVERY_ADDRESS";
