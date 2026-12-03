/** Single source of truth for generated Post / Event / Poll sharing links. */
export const SHARE_BASE_URL = "https://myterraceapp.com";

export type ShareKind = "post" | "event" | "poll" | "deal" | "business" | "service";
const KINDS: ShareKind[] = ["post", "event", "poll", "deal", "business", "service"];

/** "Weekend Art Workshop!" -> "weekend-art-workshop" (ASCII, max 60 chars, may be empty). */
export function slugify(title?: string | null): string {
  return String(title ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

/** Public URL, e.g. https://myterraceapp.com/event/weekend-art-workshop-123 (id is always the last "-" segment). */
export function buildShareUrl(kind: ShareKind, id?: string | number | null, title?: string | null): string | null {
  if (id === undefined || id === null || String(id).trim() === "") return null;
  const slug = slugify(title);
  const key = encodeURIComponent(String(id));
  return `${SHARE_BASE_URL}/${kind}/${slug ? `${slug}-${key}` : key}`;
}

/** Parses /{kind}/{slug-}{id} (also legacy /{kind}/{id}). Null when it is not a share link. */
export function parseShareLink(pathname: string): { kind: ShareKind; id: string } | null {
  const m = pathname.match(/^\/(?:(post|event|poll|deal|business|service)s?)\/([^/]+)\/?$/i);
  if (!m) return null;
  const kind = m[1].toLowerCase() as ShareKind;
  if (!KINDS.includes(kind)) return null;
  let seg = m[2];
  try { seg = decodeURIComponent(seg); } catch { /* keep raw */ }
  const id = seg.split("-").pop() || "";
  return id ? { kind, id } : null;
}

/** App route for a share link (Expo Router href string). */
export function shareRoute(kind: ShareKind, id: string): string {
  const q = encodeURIComponent(id);
  switch (kind) {
    case "event": return `/(shared)/event-details?eventId=${q}`;
    case "business": return `/(tabs)/directory/business/${q}`;
    case "service": return `/(tabs)/directory/service/${q}`;
    case "deal": return `/(shared)/deal-details?dealId=${q}`;
    default: return "/(tabs)/home"; // posts/polls have no standalone screen
  }
}

// A link that arrived before the user could be routed (cold start / logged out / onboarding).
let pendingLink: string | null = null;
export const setPendingLink = (r: string | null) => { pendingLink = r; };
export const takePendingLink = (): string | null => { const r = pendingLink; pendingLink = null; return r; };
export const hasPendingLink = () => pendingLink !== null;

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
