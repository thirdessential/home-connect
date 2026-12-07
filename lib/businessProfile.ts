// Pure view-model helpers for the Business Profile screen. No React / RN imports so they run under `npm test`.
// Everything is derived from the API payload (directory list row or /product/:id listing); nothing is invented.
import { buildShareUrl, toSafeUrl } from "./links";

export const NOT_AVAILABLE = "Not available";

type Obj = Record<string, any>;

/** Trimmed string, or null for null / undefined / blank / "null" / "undefined". */
export function clean(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "object") return null;
  const s = String(v).trim();
  if (!s || s === "null" || s === "undefined") return null;
  return s;
}

export const valueOrNA = (v: unknown): string => clean(v) ?? NOT_AVAILABLE;

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

// ---- Phones ---------------------------------------------------------------

/** "+91 98114 22019" -> "+919811422019"; null when it does not look like a phone number. */
export function dialable(raw: unknown): string | null {
  const s = clean(raw);
  if (!s) return null;
  const d = s.replace(/[^+\d]/g, "");
  return d.replace(/\D/g, "").length >= 7 ? d : null;
}

/** The API stores one free-text field for alternates; split on common separators. */
export function splitNumbers(raw: unknown): string[] {
  const s = clean(raw);
  if (!s) return [];
  return s.split(/[,;|·]+/).map((p) => p.trim()).filter((p) => !!dialable(p));
}

/** wa.me wants country-code digits only: a bare 10-digit (or 0-prefixed 11-digit) Indian number gets 91. */
export function whatsappNumber(raw: unknown): string | null {
  const d = dialable(raw);
  if (!d) return null;
  const digits = d.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

/** The business line, falling back to the owner's registered mobile. */
export function primaryPhone(b: Obj | null | undefined): string | null {
  return clean(b?.businessPhone) ?? clean(b?.phone) ?? null;
}

// ---- Images ---------------------------------------------------------------

/** Unique, non-empty image paths (RobustImage resolves relative paths against the API base). */
export function galleryImages(b: Obj | null | undefined): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    const s = clean(v);
    if (s && !out.includes(s)) out.push(s);
  };
  if (Array.isArray(b?.images)) b!.images.forEach(push);
  if (!out.length && Array.isArray(b?.photos)) {
    b!.photos.forEach((p: unknown) => push(typeof p === "string" ? p : (p as Obj | null)?.photo_url));
  }
  return out;
}

export const logoImage = (b: Obj | null | undefined): string | null =>
  clean(b?.profilePhotoUrl) ?? clean(b?.logo_url);

// ---- Tags / badges --------------------------------------------------------

const REGISTRATION_LABELS: Record<string, string> = {
  gst: "GST Registered",
  fssai: "FSSAI Registered",
  shop_establishment: "Shop & Establishment Registered",
  udyam: "UDYAM Registered",
  other: "Registered",
};

const BUSINESS_TYPE_LABELS: Record<string, string> = {
  shops_businesses: "Shops & Businesses",
  services: "Services",
  home_services: "Home Services",
};

const DELIVERY_LABELS: Record<string, string> = {
  within_life_republic: "Delivers within society",
  outside_life_republic: "Delivers outside society",
};

export function isVerified(b: Obj | null | undefined): boolean {
  const vs = b?.verificationStatus;
  const status = typeof vs === "object" && vs ? vs.status : vs;
  return String(status ?? b?.verification_status ?? "").toLowerCase() === "approved";
}

/** Gallery badge text: "Within Society" / "Outside Society", or null when the API does not say. */
export function locationBadge(b: Obj | null | undefined): string | null {
  const t = clean(b?.locationType ?? b?.location_type)?.toLowerCase();
  if (t === "within_society") return "Within Society";
  if (t === "outside_society") return "Outside Society";
  return null;
}

export function towerOf(b: Obj | null | undefined): string | null {
  return clean(b?.tower) ?? clean(b?.buildingBlock) ?? clean(b?.building_block);
}

/** "Inside Society · Tower B" — the tower part only appears when the API carries it. */
export function locationTag(b: Obj | null | undefined): string | null {
  const t = clean(b?.locationType ?? b?.location_type)?.toLowerCase();
  const base = t === "within_society" ? "Inside Society" : t === "outside_society" ? "Outside Society" : null;
  const tower = towerOf(b);
  return [base, tower].filter(Boolean).join(" · ") || null;
}

export function businessTypeTag(b: Obj | null | undefined): string | null {
  const op = clean(b?.operatingLocation ?? b?.operating_location)?.toUpperCase();
  if (op === "HOME") return "Home-Based";
  if (op === "SHOP_OR_OFFICE") return "Shop / Office";
  const type = clean(b?.businessType ?? b?.business_type)?.toLowerCase();
  return type ? (BUSINESS_TYPE_LABELS[type] ?? null) : null;
}

/** Only when the backend holds a real registration (never for "not_registered" / empty). */
export function registrationTag(b: Obj | null | undefined): string | null {
  const t = clean(b?.registrationType ?? b?.registration_type)?.toLowerCase();
  return t ? (REGISTRATION_LABELS[t] ?? null) : null;
}

export function deliveryLabel(b: Obj | null | undefined): string | null {
  const d = clean(b?.deliveryAvailability ?? b?.delivery_availability)?.toLowerCase();
  return d ? (DELIVERY_LABELS[d] ?? null) : null;
}

export function societyNameOf(b: Obj | null | undefined): string | null {
  const s = b?.societyId;
  return clean(b?.societyName) ?? (s && typeof s === "object" ? clean(s.name) : null);
}

// ---- Ratings --------------------------------------------------------------

export interface RatingSummary {
  average: number;
  count: number;
  available: boolean;
  /** Index 0 = 5 stars … index 4 = 1 star; counts taken from the loaded review list. */
  distribution: number[];
  /** 0..1 bar fill per star row (relative to the loaded reviews). */
  fractions: number[];
}

export function ratingSummary(b: Obj | null | undefined, reviews: Obj[] = []): RatingSummary {
  const rated = reviews.filter((r) => (num(r?.rating) ?? 0) > 0);
  const apiAvg = num(b?.avgRating) ?? num(b?.rating?.average) ?? num(b?.rating);
  const apiCount = num(b?.reviewCount) ?? num(b?.rating?.count) ?? num(b?.totalReviews);
  const count = Math.max(apiCount ?? 0, rated.length);
  const mean = rated.length ? rated.reduce((s, r) => s + (num(r.rating) ?? 0), 0) / rated.length : 0;
  const average = apiAvg && apiAvg > 0 ? apiAvg : mean;
  const distribution = [5, 4, 3, 2, 1].map((star) => rated.filter((r) => Math.round(num(r.rating) ?? 0) === star).length);
  const fractions = distribution.map((c) => (rated.length ? c / rated.length : 0));
  return { average, count, available: count > 0 && average > 0, distribution, fractions };
}

/** Newest first; replaces a review with the same id instead of duplicating it. */
export function mergeReview<T extends Obj>(list: T[] | undefined, review: T): T[] {
  const rest = (list ?? []).filter((r) => !(review?._id && r?._id === review._id));
  return [review, ...rest];
}

// ---- Links ----------------------------------------------------------------

export type SocialKind = "instagram" | "facebook" | "youtube" | "website";
export type SocialLinks = Record<SocialKind, string | null>;

function normaliseUrl(raw: string): string | null {
  const s = raw.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) || /^www\./i.test(s) ? s : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s) ? `https://${s}` : s;
  return toSafeUrl(withScheme);
}

/** Form input -> value to save: "" / whitespace -> null (clear), a valid http(s) link (bare host gets https://) -> the URL, anything else -> undefined (invalid). */
export function normalizeSocialInput(raw: string | null | undefined): string | null | undefined {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (v.length > 255) return undefined;
  const url = normaliseUrl(v);
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

const classify = (host: string): SocialKind =>
  /(^|\.)(instagram\.com|instagr\.am)$/.test(host)
    ? "instagram"
    : /(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(host)
      ? "facebook"
      : /(^|\.)(youtube\.com|youtu\.be)$/.test(host)
        ? "youtube"
        : "website";

/**
 * Dedicated fields (`instagramUrl`, `facebookUrl`, `youtubeUrl`, `websiteUrl`, or the snake_case registration
 * keys) win. For older records that only have the single `socialMediaUrl`, each URL in it is classified by host
 * (first of each kind wins) to fill whatever the dedicated fields leave empty.
 */
export function socialLinks(b: Obj | null | undefined): SocialLinks {
  const out: SocialLinks = { instagram: null, facebook: null, youtube: null, website: null };
  const explicit: Record<SocialKind, unknown> = {
    instagram: b?.instagramUrl ?? b?.instagram_url,
    facebook: b?.facebookUrl ?? b?.facebook_url,
    youtube: b?.youtubeUrl ?? b?.youtube_url,
    website: b?.websiteUrl ?? b?.website_url,
  };
  (Object.keys(explicit) as SocialKind[]).forEach((k) => {
    const v = clean(explicit[k]);
    out[k] = v ? normaliseUrl(v) : null;
  });
  const raw = clean(b?.socialMediaUrl ?? b?.social_media_url);
  if (!raw) return out;
  for (const part of raw.split(/[\s,;|]+/)) {
    const url = part ? normaliseUrl(part) : null;
    if (!url) continue;
    let host = "";
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      continue;
    }
    const kind = classify(host);
    if (!out[kind]) out[kind] = url;
  }
  return out;
}

function coords(b: Obj | null | undefined): { lat: number; lng: number } | null {
  const lat = num(b?.latitude);
  const lng = num(b?.longitude);
  if (lat === null || lng === null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

/** Google Maps URL for the business's real location: coordinates > saved Maps link > address. */
export function mapsUrl(b: Obj | null | undefined, mode: "directions" | "place"): string | null {
  const c = coords(b);
  if (c) {
    return mode === "directions"
      ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`;
  }
  const saved = clean(b?.googleMapsLocation ?? b?.google_maps_location);
  const savedUrl = saved ? normaliseUrl(saved) : null;
  if (savedUrl) return savedUrl;
  const address = clean(b?.completeAddress);
  return address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
}

/** Share payload using the myterraceapp.com link builder (same shape as event sharing). */
export function sharePayload(b: Obj | null | undefined): { title: string; message: string } | null {
  const title = clean(b?.title) ?? clean(b?.business_name);
  const url = buildShareUrl("business", clean(b?._id) ?? clean(b?.id), title);
  if (!title || !url) return null;
  return { title, message: [title, clean(b?.category), url].filter(Boolean).join("\n") };
}
