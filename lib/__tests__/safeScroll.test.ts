import test from "node:test";
import assert from "node:assert/strict";
import { createScrollFailedHandler, isValidIndex, safeScrollToIndex } from "../safeScroll";

function fakeList() {
  const calls: string[] = [];
  return {
    calls,
    list: {
      scrollToIndex: (p: { index: number }) => calls.push(`idx:${p.index}`),
      scrollToOffset: (p: { offset: number }) => calls.push(`off:${p.offset}`),
    },
  };
}

test("isValidIndex rejects empty, negative, fractional, NaN and out-of-range", () => {
  assert.equal(isValidIndex(0, 0), false);
  assert.equal(isValidIndex(0, 1), true);
  assert.equal(isValidIndex(4, 5), true);
  assert.equal(isValidIndex(5, 5), false);
  assert.equal(isValidIndex(-1, 5), false);
  assert.equal(isValidIndex(1.5, 5), false);
  assert.equal(isValidIndex(NaN, 5), false);
  assert.equal(isValidIndex(undefined, 5), false);
});

test("safeScrollToIndex scrolls first/last, skips invalid and unmounted", () => {
  const { list, calls } = fakeList();
  assert.equal(safeScrollToIndex(list, () => 5, 0), true);
  assert.equal(safeScrollToIndex(list, () => 5, 4), true);
  assert.equal(safeScrollToIndex(list, () => 5, 5), false); // the reported crash
  assert.equal(safeScrollToIndex(list, () => 0, 0), false);
  assert.equal(safeScrollToIndex(null, () => 5, 1), false);
  assert.deepEqual(calls, ["idx:0", "idx:4"]);
});

test("length is read at scroll time, so a list that shrank is not scrolled", () => {
  const { list, calls } = fakeList();
  let len = 6;
  const idx = 5;
  len = 5; // data shrank between compute and scroll
  assert.equal(safeScrollToIndex(list, () => len, idx), false);
  assert.deepEqual(calls, []);
});

test("failed handler retries a bounded number of times and revalidates", () => {
  const { list, calls } = fakeList();
  const queue: Array<() => void> = [];
  const h = createScrollFailedHandler(() => list, () => 10, {}, (fn) => queue.push(fn));
  for (let i = 0; i < 10; i++) h({ index: 3, averageItemLength: 50 });
  assert.equal(queue.length, 3);
  queue.forEach((f) => f());
  assert.equal(calls.filter((c) => c === "idx:3").length, 3);
});

test("failed handler ignores stale out-of-range index", () => {
  const { list, calls } = fakeList();
  const queue: Array<() => void> = [];
  const h = createScrollFailedHandler(() => list, () => 5, {}, (fn) => queue.push(fn));
  h({ index: 5, averageItemLength: 50 });
  assert.equal(queue.length, 0);
  assert.deepEqual(calls, []);
});

test("failed handler drops the retry if the list shrank before it ran", () => {
  const { list, calls } = fakeList();
  const queue: Array<() => void> = [];
  let len = 10;
  const h = createScrollFailedHandler(() => list, () => len, {}, (fn) => queue.push(fn));
  h({ index: 7, averageItemLength: 10 });
  len = 3;
  queue.forEach((f) => f());
  assert.deepEqual(calls, ["off:70"]);
});
