/** Pure helpers for the Select Society location card (no react-native imports — unit-testable). */

export type Coords = { latitude: number; longitude: number };
export type PlaceLike = {
  name?: string | null;
  street?: string | null;
  district?: string | null;
  subregion?: string | null;
  city?: string | null;
  region?: string | null;
  postalCode?: string | null;
};

const isFiniteNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export const hasCoords = (c: Partial<Coords> | null | undefined): c is Coords =>
  !!c && isFiniteNum(c.latitude) && isFiniteNum(c.longitude);

/** Compact address: locality-level first (what a resident recognises), de-duplicated. */
export function formatPlace(p: PlaceLike | null | undefined): string | null {
  if (!p) return null;
  const parts = [p.name, p.street, p.district ?? p.subregion, p.city, p.region, p.postalCode]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);
  const seen = new Set<string>();
  const unique = parts.filter((s) => {
    const k = s.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return unique.length ? unique.join(", ") : null;
}

/** Great-circle distance in km. */
export function distanceKm(a: Coords, b: Coords): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km: number): string {
  if (!isFiniteNum(km)) return "";
  return km < 1 ? `${Math.max(1, Math.round(km * 10) * 100)} m away` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
}

/**
 * Orders societies nearest-first when both sides have coordinates; societies without coordinates
 * keep their original (name) order after the located ones. Never drops an item.
 */
export function withDistances<T extends { latitude?: number | null; longitude?: number | null }>(
  items: T[],
  origin: Coords | null | undefined,
): Array<T & { distance?: string; _km?: number }> {
  if (!hasCoords(origin)) return items;
  const located: Array<T & { distance?: string; _km?: number }> = [];
  const rest: T[] = [];
  for (const it of items) {
    const lat = it.latitude == null ? NaN : Number(it.latitude);
    const lng = it.longitude == null ? NaN : Number(it.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const km = distanceKm(origin, { latitude: lat, longitude: lng });
      located.push({ ...it, _km: km, distance: formatDistance(km) });
    } else rest.push(it);
  }
  located.sort((x, y) => (x._km ?? 0) - (y._km ?? 0));
  return [...located, ...rest];
}

/** A cached/saved fix is reusable while it is younger than `maxAgeMs`. */
export const isFresh = (savedAt: number | null | undefined, maxAgeMs: number, now = Date.now()) =>
  isFiniteNum(savedAt) && now - savedAt >= 0 && now - savedAt < maxAgeMs;

/** Rejects after `ms` so a hung GPS/geocoder call can't hold the UI in "detecting" forever. */
export function withTimeout<T>(p: Promise<T>, ms: number, label = "timeout"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(label)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
