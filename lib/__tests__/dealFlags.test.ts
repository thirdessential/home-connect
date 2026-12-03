import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_DEAL_FLAGS,
  dealFlagsStorageKey,
  loadStoredDealFlags,
  mergeDealFlags,
  parseStoredFlags,
  saveDealFlags,
  withCreatedDeal,
  withPlacedOrder,
  type KeyValueStorage,
} from "../dealFlags";

const memoryStorage = (initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } => {
  const data = { ...initial };
  return {
    data,
    getItem: async (k) => (k in data ? data[k] : null),
    setItem: async (k, v) => {
      data[k] = v;
    },
  };
};

test("flags start hidden and become visible from a successful response", () => {
  const next = mergeDealFlags(EMPTY_DEAL_FLAGS, { hasCreatedDeals: true, hasPlacedOrders: false, createdCount: 2, orderCount: 0 });
  assert.equal(next.hasCreatedDeals, true);
  assert.equal(next.hasPlacedOrders, false);
  assert.equal(next.createdCount, 2);
});

test("once true, a flag never goes back to false (historical-only users keep the rows)", () => {
  const known = { hasCreatedDeals: true, hasPlacedOrders: true, createdCount: 3, orderCount: 1 };
  const merged = mergeDealFlags(known, { hasCreatedDeals: false, hasPlacedOrders: false, createdCount: 0, orderCount: 0 });
  assert.equal(merged.hasCreatedDeals, true);
  assert.equal(merged.hasPlacedOrders, true);
});

test("a failed / missing response leaves the last known flags untouched", () => {
  const known = { hasCreatedDeals: true, hasPlacedOrders: false, createdCount: 1, orderCount: 0 };
  assert.equal(mergeDealFlags(known, null), known);
  assert.equal(mergeDealFlags(known, undefined), known);
});

test("a partial response only ever turns flags on", () => {
  const known = { hasCreatedDeals: true, hasPlacedOrders: false, createdCount: 1, orderCount: 0 };
  const merged = mergeDealFlags(known, { hasPlacedOrders: true });
  assert.equal(merged.hasCreatedDeals, true);
  assert.equal(merged.hasPlacedOrders, true);
  assert.equal(merged.createdCount, 1);
});

test("a successful create / order flips the row on without waiting for the network", () => {
  assert.equal(withCreatedDeal(EMPTY_DEAL_FLAGS).hasCreatedDeals, true);
  assert.equal(withCreatedDeal(EMPTY_DEAL_FLAGS).createdCount, 1);
  assert.equal(withPlacedOrder(EMPTY_DEAL_FLAGS).hasPlacedOrders, true);
  assert.equal(withPlacedOrder({ ...EMPTY_DEAL_FLAGS, hasPlacedOrders: true, orderCount: 4 }).orderCount, 4);
});

test("persistence is per user and restores the last known TRUE flags", async () => {
  const storage = memoryStorage();
  await saveDealFlags(storage, "u1", { hasCreatedDeals: true, hasPlacedOrders: false, createdCount: 2, orderCount: 0 });
  assert.ok(dealFlagsStorageKey("u1") in storage.data);
  assert.deepEqual(await loadStoredDealFlags(storage, "u1"), { hasCreatedDeals: true, hasPlacedOrders: false, createdCount: 2, orderCount: 0 });
  assert.equal(await loadStoredDealFlags(storage, "u2"), null);
});

test("an all-false value is not persisted, so it can never overwrite a stored TRUE", async () => {
  const storage = memoryStorage();
  await saveDealFlags(storage, "u1", { hasCreatedDeals: true, hasPlacedOrders: true, createdCount: 1, orderCount: 1 });
  await saveDealFlags(storage, "u1", EMPTY_DEAL_FLAGS);
  assert.equal((await loadStoredDealFlags(storage, "u1"))?.hasCreatedDeals, true);
});

test("corrupt or unavailable storage degrades to null / no-op instead of throwing", async () => {
  assert.equal(parseStoredFlags("{not json"), null);
  assert.equal(parseStoredFlags(null), null);
  assert.equal(parseStoredFlags("42"), null);
  const broken: KeyValueStorage = {
    getItem: async () => {
      throw new Error("disk");
    },
    setItem: async () => {
      throw new Error("disk");
    },
  };
  assert.equal(await loadStoredDealFlags(broken, "u1"), null);
  await saveDealFlags(broken, "u1", { hasCreatedDeals: true, hasPlacedOrders: false, createdCount: 1, orderCount: 0 });
});
