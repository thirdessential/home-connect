import assert from "node:assert/strict";
import { test } from "node:test";
import { PERSISTED_FEED_LIMIT, feedsForSociety, persistableFeeds } from "../feedCache";

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ _id: `f${i}` }));

test("only the first 30 feed items are persisted; everything else stays in memory", () => {
  assert.equal(PERSISTED_FEED_LIMIT, 30);
  const all = items(120);
  const persisted = persistableFeeds(all);
  assert.equal(persisted.length, 30);
  assert.deepEqual(persisted, all.slice(0, 30));
  assert.equal(all.length, 120, "the in-memory list is not trimmed");
});

test("a short list is persisted as-is (same array, no copy)", () => {
  const few = items(5);
  assert.equal(persistableFeeds(few), few);
  const exactly = items(30);
  assert.equal(persistableFeeds(exactly), exactly);
  assert.deepEqual(persistableFeeds([]), []);
});

test("a feed cached for another society is ignored; matching or unknown ids are shown", () => {
  const list = items(3);
  assert.deepEqual(feedsForSociety(list, "societyA", "societyB"), []);
  assert.equal(feedsForSociety(list, "societyA", "societyA"), list);
  assert.equal(feedsForSociety(list, null, "societyB"), list, "nothing cached yet is not a mismatch");
  assert.equal(feedsForSociety(list, "societyA", undefined), list, "society not selected yet is not a mismatch");
});
