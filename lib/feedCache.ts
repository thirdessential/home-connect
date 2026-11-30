// Cache helpers for the Home feed.
//
// Posts, polls and events NEVER expire by age: a feed item stays visible until
// its creator (or an authorized admin) deletes it, and the server's feed query
// decides which events appear. The cache therefore only de-duplicates; it never
// drops an item because it is "old". (A previous 48-hour age prune made posts
// vanish from the app two days after they were created.)

type CachedFeed = { _id?: string };

/** Drops duplicates and id-less items, keeping order. Never filters by age. */
export const dedupeFeeds = <T extends CachedFeed>(feeds: T[]): T[] => {
  const seen = new Set<string>();
  return feeds.filter((feed) => {
    if (!feed?._id || seen.has(feed._id)) return false;
    seen.add(feed._id);
    return true;
  });
};

/**
 * Is the cached list recent enough to skip a refetch? Based on WHEN the list was
 * fetched, not on how old its posts are. Only decides whether to refetch — it
 * never removes anything from the list.
 */
export const isFeedCacheFresh = (
  lastFetchedAt: number | null | undefined,
  ttlMs: number,
  now: number = Date.now(),
): boolean => typeof lastFetchedAt === "number" && now - lastFetchedAt >= 0 && now - lastFetchedAt < ttlMs;

/** How many feed items are written to disk; the rest of the list lives in memory only. */
export const PERSISTED_FEED_LIMIT = 30;

/** The slice of the feed that is persisted (newest first, as the server returned it). */
export const persistableFeeds = <T>(feeds: T[], limit: number = PERSISTED_FEED_LIMIT): T[] =>
  feeds.length > limit ? feeds.slice(0, limit) : feeds;

/**
 * A feed cached for another society must never be shown for the current one
 * (e.g. the user switched society, then the app was restarted before the new
 * fetch landed). Unknown ids (nothing cached yet / society not selected yet)
 * are not a mismatch.
 */
export const feedsForSociety = <T>(
  feeds: T[],
  cachedSocietyId: string | null | undefined,
  currentSocietyId: string | null | undefined,
): T[] => (cachedSocietyId && currentSocietyId && cachedSocietyId !== currentSocietyId ? [] : feeds);
