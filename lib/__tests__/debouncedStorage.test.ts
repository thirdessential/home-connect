import assert from "node:assert/strict";
import { test } from "node:test";
import { createDebouncedStorage } from "../debouncedStorage";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const memory = () => {
  const data = new Map<string, string>();
  const writes: [string, string][] = [];
  return {
    data,
    writes,
    storage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { writes.push([k, v]); data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    },
  };
};

test("rapid writes are coalesced: the latest value wins and is written once", async () => {
  const m = memory();
  const s = createDebouncedStorage(m.storage, 15);
  s.setItem("feeds", "1");
  s.setItem("feeds", "2");
  s.setItem("feeds", "3");
  assert.equal(m.writes.length, 0);
  await sleep(40);
  assert.deepEqual(m.writes, [["feeds", "3"]]);
});

test("flush() writes the pending value immediately (app going to background) and cancels the timer", async () => {
  const m = memory();
  const s = createDebouncedStorage(m.storage, 1000);
  s.setItem("feeds", "latest");
  s.flush();
  assert.deepEqual(m.writes, [["feeds", "latest"]]);
  s.flush(); // nothing pending: no second write
  await sleep(20);
  assert.equal(m.writes.length, 1);
});

test("a rejected write is reported, never an unhandled rejection", async () => {
  const errors: unknown[] = [];
  let unhandled = 0;
  const onUnhandled = () => { unhandled++; };
  process.on("unhandledRejection", onUnhandled);
  const s = createDebouncedStorage(
    { getItem: () => null, setItem: () => Promise.reject(new Error("disk full")), removeItem: () => {} },
    5,
    (e) => errors.push(e),
  );
  s.setItem("feeds", "x");
  await sleep(40);
  process.off("unhandledRejection", onUnhandled);
  assert.equal(errors.length, 1);
  assert.equal((errors[0] as Error).message, "disk full");
  assert.equal(unhandled, 0);
});

test("a synchronous throw from the base storage is also contained", () => {
  const errors: unknown[] = [];
  const s = createDebouncedStorage(
    { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => {} },
    1000,
    (e) => errors.push(e),
  );
  s.setItem("feeds", "x");
  s.flush();
  assert.equal(errors.length, 1);
});

test("removeItem drops a pending write for that key so it is not resurrected", async () => {
  const m = memory();
  const s = createDebouncedStorage(m.storage, 10);
  s.setItem("feeds", "stale");
  await s.removeItem("feeds");
  await sleep(30);
  assert.equal(m.writes.length, 0);
  assert.equal(m.data.has("feeds"), false);
});

test("getItem reads straight through to the base storage", async () => {
  const m = memory();
  m.data.set("feeds", "disk");
  const s = createDebouncedStorage(m.storage, 10);
  assert.equal(await s.getItem("feeds"), "disk");
  assert.equal(await s.getItem("missing"), null);
});
