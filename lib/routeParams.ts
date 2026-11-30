/**
 * Safe decoding of a route param that carries a JSON object (e.g. a report
 * passed from the list to its details screen). Pure, so it is unit tested.
 * Returns null — never throws — for a missing, malformed or non-object value
 * (expo-router can also hand back string[] for a repeated param).
 */
export function parseJsonObjectParam<T = Record<string, unknown>>(raw: string | string[] | undefined | null): T | null {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (typeof text !== "string" || !text) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as T) : null;
  } catch {
    return null;
  }
}
