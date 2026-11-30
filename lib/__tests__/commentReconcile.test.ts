import assert from "node:assert/strict";
import { test } from "node:test";
import { reconcileConfirmedComment } from "../commentReconcile";

const mk = (id: string, text = id) => ({ _id: id, text });

test("the pending row is replaced in place by the server comment (id + timestamp), order kept", () => {
  const list = [mk("1"), { _id: "tmp-1", text: "hello", pending: true }, mk("3")];
  const out = reconcileConfirmedComment(list as any, "tmp-1", { _id: "77", text: "hello", createdAt: "2026-11-30T10:00:00Z" } as any);
  assert.deepEqual(out.map((c) => c._id), ["1", "77", "3"]);
  assert.equal((out[1] as any).pending, false);
  assert.equal((out[1] as any).createdAt, "2026-11-30T10:00:00Z");
});

test("only that row changes: every other comment keeps its identity", () => {
  const a = mk("1"), b = mk("3");
  const out = reconcileConfirmedComment([a, { _id: "tmp-1", pending: true }, b] as any, "tmp-1", mk("77") as any);
  assert.equal(out[0], a);
  assert.equal(out[2], b);
});

test("the server comment already arrived via sync: the temp row is dropped, never a duplicate", () => {
  const out = reconcileConfirmedComment([mk("1"), mk("77"), { _id: "tmp-1", pending: true }] as any, "tmp-1", mk("77") as any);
  assert.deepEqual(out.map((c) => c._id), ["1", "77"]);
});

test("the user discarded the pending row before the answer landed: nothing is resurrected", () => {
  const list = [mk("1")];
  assert.equal(reconcileConfirmedComment(list as any, "tmp-1", mk("77") as any), list);
});

test("empty / missing list is safe", () => {
  assert.deepEqual(reconcileConfirmedComment(undefined, "tmp-1", mk("77") as any), []);
  assert.deepEqual(reconcileConfirmedComment([], "tmp-1", mk("77") as any), []);
});

test("author name: the server user wins when it has a name; otherwise the client's own user is kept", () => {
  const withName = reconcileConfirmedComment([{ _id: "tmp-1", user: { _id: "u", fullName: "Local" }, pending: true }] as any, "tmp-1", { _id: "9", user: { _id: "u", fullName: "Server" } } as any);
  assert.equal((withName[0] as any).user.fullName, "Server");
  const blank = reconcileConfirmedComment([{ _id: "tmp-1", user: { _id: "u", fullName: "Local" }, pending: true }] as any, "tmp-1", { _id: "9", user: { _id: "u", fullName: "" } } as any);
  assert.equal((blank[0] as any).user.fullName, "Local");
});
