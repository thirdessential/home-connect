// Query-string builder for the Deals API. Pure (RN's URLSearchParams is not fully implemented, and this
// stays testable under `npm test`).

/** `?a=1&b=x` from defined, non-empty values only; "" when there is nothing to send. */
export function buildQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}
