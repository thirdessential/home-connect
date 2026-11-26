/** Single source of truth for generated Post / Event / Poll sharing links. */
export const SHARE_BASE_URL = "https://myterraceapp.com";

export type ShareKind = "post" | "event" | "poll";

/** Content-specific public URL, e.g. https://myterraceapp.com/event/42. Null when there is no id. */
export function buildShareUrl(kind: ShareKind, id?: string | number | null): string | null {
  if (id === undefined || id === null || String(id).trim() === "") return null;
  return `${SHARE_BASE_URL}/${kind}/${encodeURIComponent(String(id))}`;
}

// http(s):// or www. up to whitespace/angle bracket; trailing punctuation is trimmed afterwards.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>]+/gi;
const TRAILING = /[.,;:!?'")\]}]+$/;

export type TextPart = { text: string; url?: string };

/** Only http/https are ever opened — blocks javascript:, file:, intent:, data:, custom schemes. */
export function toSafeUrl(raw: string): string | null {
  const s = raw.trim();
  const candidate = /^www\./i.test(s) ? `https://${s}` : s;
  if (!/^https?:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(candidate)) return null;
  try {
    const u = new URL(candidate);
    return u.protocol === "http:" || u.protocol === "https:" ? candidate : null;
  } catch {
    return null;
  }
}

/** Splits text into plain and link parts; concatenating `text` of all parts restores the input exactly. */
export function splitLinks(input: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of input.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    const shown = m[0].replace(TRAILING, "");
    const url = toSafeUrl(shown);
    if (!url) continue;
    if (start > last) parts.push({ text: input.slice(last, start) });
    parts.push({ text: shown, url });
    last = start + shown.length;
  }
  if (last < input.length) parts.push({ text: input.slice(last) });
  return parts.length ? parts : [{ text: input }];
}

/** Truncation index that never lands inside a URL (so a preview can't cut a link in half). */
export function safeCutIndex(text: string, limit: number): number {
  let cut = limit;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    const end = start + m[0].replace(TRAILING, "").length;
    if (start < cut && end > cut) cut = end;
  }
  return cut;
}

export async function openExternalUrl(url: string): Promise<void> {
  const safe = toSafeUrl(url);
  if (!safe) return;
  try {
    // Lazy so the pure helpers above stay testable without the RN runtime.
    const { Linking } = require("react-native") as typeof import("react-native");
    await Linking.openURL(safe);
  } catch {
    /* no handler available — ignore */
  }
}
