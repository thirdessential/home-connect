// Profile visibility flags for "My Deals" / "My Orders" (GET /api/deals/me/flags).
//
// Rule: a flag only ever goes false -> true. Historical rows count (a user whose deals/orders are all
// cancelled still "has" them), so once TRUE it stays TRUE: a loading state, a network error, an empty
// or partial cache or even a (buggy) `false` response never hides the row. The last known TRUE is
// persisted per user so it survives restarts and a cold offline start.

export type DealProfileFlags = {
  hasCreatedDeals: boolean;
  hasPlacedOrders: boolean;
  createdCount: number;
  orderCount: number;
};

export const EMPTY_DEAL_FLAGS: DealProfileFlags = {
  hasCreatedDeals: false,
  hasPlacedOrders: false,
  createdCount: 0,
  orderCount: 0,
};

/** Minimal slice of AsyncStorage this module needs (injected so it is unit tested without RN). */
export interface KeyValueStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): unknown;
}

export const dealFlagsStorageKey = (userId: string) => `deal-flags:v1:${userId}`;

const count = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Sticky merge: booleans are OR-ed; counts follow the newest successful response. */
export function mergeDealFlags(prev: DealProfileFlags, next: Partial<DealProfileFlags> | null | undefined): DealProfileFlags {
  if (!next) return prev;
  return {
    hasCreatedDeals: prev.hasCreatedDeals || next.hasCreatedDeals === true,
    hasPlacedOrders: prev.hasPlacedOrders || next.hasPlacedOrders === true,
    createdCount: next.createdCount !== undefined ? count(next.createdCount) : prev.createdCount,
    orderCount: next.orderCount !== undefined ? count(next.orderCount) : prev.orderCount,
  };
}

/** Local knowledge after the user's own successful action (no network round trip needed). */
export const withCreatedDeal = (prev: DealProfileFlags): DealProfileFlags => ({
  ...prev,
  hasCreatedDeals: true,
  createdCount: Math.max(prev.createdCount, 0) + (prev.hasCreatedDeals ? 0 : 1),
});

export const withPlacedOrder = (prev: DealProfileFlags): DealProfileFlags => ({
  ...prev,
  hasPlacedOrders: true,
  orderCount: Math.max(prev.orderCount, 0) + (prev.hasPlacedOrders ? 0 : 1),
});

/** Parses the persisted blob; anything malformed yields null (callers then keep their current value). */
export function parseStoredFlags(raw: string | null | undefined): DealProfileFlags | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DealProfileFlags> | null;
    if (!v || typeof v !== "object") return null;
    return {
      hasCreatedDeals: v.hasCreatedDeals === true,
      hasPlacedOrders: v.hasPlacedOrders === true,
      createdCount: count(v.createdCount),
      orderCount: count(v.orderCount),
    };
  } catch {
    return null;
  }
}

export async function loadStoredDealFlags(storage: KeyValueStorage, userId: string): Promise<DealProfileFlags | null> {
  try {
    return parseStoredFlags(await storage.getItem(dealFlagsStorageKey(userId)));
  } catch {
    return null;
  }
}

/** Persists only when something is TRUE (an all-false value carries nothing worth remembering). */
export async function saveDealFlags(storage: KeyValueStorage, userId: string, flags: DealProfileFlags): Promise<void> {
  if (!flags.hasCreatedDeals && !flags.hasPlacedOrders) return;
  try {
    await storage.setItem(dealFlagsStorageKey(userId), JSON.stringify(flags));
  } catch {
    /* storage full / unavailable: the in-memory value still holds for this session */
  }
}
