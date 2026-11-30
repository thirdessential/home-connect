/** Append a fetched page to the feeds already held: items already present (by _id) are skipped, order is kept. */
export function mergeFeedPage<T extends { _id: string }>(existing: T[] | undefined | null, page: T[] | undefined | null): T[] {
  const base = existing ?? [];
  const seen = new Set(base.map((f) => f._id));
  const fresh = (page ?? []).filter((f) => f && !seen.has(f._id) && (seen.add(f._id), true));
  return fresh.length ? [...base, ...fresh] : base;
}

/** Page size for the Home feed (the server clamps to its own maximum). */
export const FEED_PAGE_SIZE = 20;
