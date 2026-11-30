import assert from "node:assert/strict";
import { test } from "node:test";
import { memoByObject } from "../memoByObject";

test("same object + same args returns the SAME mapped value (no re-map)", () => {
  let calls = 0;
  const m = memoByObject((o: { id: string }, uid: string, guest: boolean) => ({ ...o, uid, guest, n: ++calls }));
  const f = { id: "a" };
  const first = m(f, "u1", false);
  assert.equal(m(f, "u1", false), first);
  assert.equal(calls, 1);
});

test("a changed arg (user or guest flag) re-maps; a new object re-maps; other objects stay cached", () => {
  let calls = 0;
  const m = memoByObject((o: { id: string }, uid: string) => ({ id: o.id, uid, n: ++calls }));
  const a = { id: "a" }, b = { id: "b" };
  const ra = m(a, "u1"), rb = m(b, "u1");
  assert.equal(calls, 2);
  assert.notEqual(m(a, "u2"), ra); // different user -> remapped
  const a2 = { ...a };              // the store replaced ONLY feed a (like on a)
  const ra2 = m(a2, "u2");
  assert.notEqual(ra2, ra);
  assert.equal(m(b, "u1"), rb);     // feed b untouched -> identical item, so its memoized card will not re-render
});

test("a list of 200 feeds: liking one re-maps exactly one item", () => {
  let calls = 0;
  const m = memoByObject((o: { id: number; likes: number[] }, uid: string) => ({ id: o.id, likes: o.likes.length, uid, n: ++calls }));
  let feeds = Array.from({ length: 200 }, (_, i) => ({ id: i, likes: [] as number[] }));
  const first = feeds.map((f) => m(f, "u"));
  assert.equal(calls, 200);
  feeds = feeds.map((f) => (f.id === 57 ? { ...f, likes: [1] } : f)); // exactly what patchLikes does
  const second = feeds.map((f) => m(f, "u"));
  assert.equal(calls, 201, "only the liked feed is re-mapped");
  const changed = second.filter((x, i) => x !== first[i]).map((x) => x.id);
  assert.deepEqual(changed, [57]);
  assert.equal(second[57].likes, 1);
});
