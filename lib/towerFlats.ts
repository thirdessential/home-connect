import type { Tower } from "@/types/society.type";

export type SelectOption = { id: string; name: string };

/**
 * Flats exactly as the backend returned them for a tower: stringified, trimmed,
 * de-duplicated (exact, case-insensitive) and never synthesised from counts or
 * ranges. Identifiers like "0101" or "201A" are preserved verbatim.
 */
export const getTowerFlats = (tower?: Pick<Tower, "flats"> | null): string[] => {
  if (!tower || !Array.isArray(tower.flats)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tower.flats) {
    if (raw === null || raw === undefined) continue;
    const flat = String(raw).trim();
    if (!flat) continue;
    const key = flat.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(flat);
  }
  return out;
};

/** Case-insensitive partial match on the trimmed query; empty query returns all. */
export const filterFlats = (flats: string[], query: string): string[] => {
  const q = query.trim().toLowerCase();
  return q ? flats.filter((f) => f.toLowerCase().includes(q)) : flats;
};

/** Flat count to display: the real list length when present, else the backend total. */
export const getTowerFlatCount = (tower: Tower): number | undefined => {
  const flats = getTowerFlats(tower);
  return flats.length > 0 ? flats.length : tower.totalFlats;
};

export const toTowerOptions = (towers: Tower[]): SelectOption[] =>
  towers.map((t) => {
    const count = getTowerFlatCount(t);
    return {
      id: t._id,
      name: count ? `${t.name} — ${count} ${count === 1 ? "flat" : "flats"}` : t.name,
    };
  });

export const toFlatOptions = (flats: string[]): SelectOption[] =>
  flats.map((f) => ({ id: f, name: f }));

/** Keep the selected flat only if the (new) tower really contains it. */
export const reconcileFlat = (flat: string | null, flats: string[]): string | null =>
  flat !== null && flats.includes(flat) ? flat : null;

// ---- Edit Resident Account helpers --------------------------------------------------------------
// `users.tower` holds the tower NAME (that is what the verification flow stores), but older rows carry a raw
// id (Mongo 24-hex / uuid). Towers are matched by `_id` OR case-insensitive name; a raw id that matches
// nothing must never be shown to the user.
const RAW_ID_RE = /^([0-9a-f]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const isRawId = (v?: string | null): boolean => !!v && RAW_ID_RE.test(v.trim());

export const findTower = (towers: Tower[], ref?: string | null): Tower | undefined => {
  const r = ref?.trim();
  if (!r) return undefined;
  const key = r.toLowerCase();
  return towers.find((t) => t._id === r) ?? towers.find((t) => t.name?.trim().toLowerCase() === key);
};

/** "Tower A" / "block-a" / "A" -> "a". */
const towerNameKey = (name: string): string =>
  name.trim().toLowerCase().replace(/^(tower|block)[\s-]*/, "").trim();

/** Super Admin default tower: the society's real tower named "Tower A" (or just "A"), if it has one. */
export const pickDefaultTower = (towers: Tower[]): Tower | undefined =>
  towers.find((t) => !!t.name && towerNameKey(t.name) === "a");

// Same identity the backend uses: numbers ignore leading zeros ("001" == "1"), others compare upper-cased.
const flatKey = (f: string): string => (/^\d+$/.test(f) ? String(Number(f)) : f.toUpperCase());

/** The tower's own spelling of a flat ("1" for "001"), or undefined when the tower has no such flat. */
export const findFlat = (flats: string[], ref?: string | null): string | undefined => {
  const r = ref?.trim();
  if (!r) return undefined;
  return flats.find((f) => f === r) ?? flats.find((f) => flatKey(f) === flatKey(r));
};

/** Super Admin default flat: the real "001" flat (or its numeric twin "1") of the tower, if it has one. */
export const pickDefaultFlat = (flats: string[]): string | undefined => findFlat(flats, "001");

/**
 * Initial tower/flat of the Edit Resident screen. Existing valid values always win. With `applyDefaults`
 * (Super Admin only) a missing/invalid tower becomes "Tower A" and a missing/invalid flat becomes "001" —
 * both looked up in the real tower records, never hardcoded ids. Without it the stored flat passes through
 * untouched (read-only display).
 */
export const resolveEditSelection = (
  towers: Tower[],
  currentTower: string | null | undefined,
  currentFlat: string | null | undefined,
  applyDefaults: boolean,
): { towerId: string | null; flatNo: string | null } => {
  const stored = currentFlat?.trim() || null;
  const tower = findTower(towers, currentTower) ?? (applyDefaults ? pickDefaultTower(towers) : undefined);
  if (!tower) return { towerId: null, flatNo: applyDefaults ? null : stored };
  const flats = getTowerFlats(tower);
  const flat = findFlat(flats, currentFlat) ?? (applyDefaults ? pickDefaultFlat(flats) : undefined);
  return { towerId: tower._id, flatNo: flat ?? (applyDefaults ? null : stored) };
};
