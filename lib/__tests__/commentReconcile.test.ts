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

import { sameCommentIds } from "../commentReconcile";

test("sameCommentIds: identical ids in order are the same (sync writes nothing)", () => {
  assert.equal(sameCommentIds([{ _id: "a" }, { _id: "b" }], [{ _id: "a" }, { _id: "b" }]), true);
  assert.equal(sameCommentIds([], []), true);
  assert.equal(sameCommentIds(undefined, []), true);
  assert.equal(sameCommentIds(null, undefined), true);
});

test("sameCommentIds: a new, removed or reordered comment is a change", () => {
  assert.equal(sameCommentIds([{ _id: "a" }], [{ _id: "a" }, { _id: "b" }]), false);
  assert.equal(sameCommentIds([{ _id: "a" }, { _id: "b" }], [{ _id: "a" }]), false);
  assert.equal(sameCommentIds([{ _id: "a" }, { _id: "b" }], [{ _id: "b" }, { _id: "a" }]), false);
  assert.equal(sameCommentIds(undefined, [{ _id: "a" }]), false);
});

import { isCommentAlreadyGone, removeCommentTree, topLevelCommentCount } from "../commentReconcile";

const thread = [
  { _id: "1", text: "a" },
  { _id: "2", text: "reply to 1", parentCommentId: "1" },
  { _id: "3", text: "reply to 1", parentCommentId: "1" },
  { _id: "4", text: "b" },
  { _id: "5", text: "reply to 4", parentCommentId: "4" },
];

test("removeCommentTree: deleting a top-level comment removes its replies and updates the count", () => {
  const next = removeCommentTree(thread, "1");
  assert.deepEqual(next.map((c) => c._id), ["4", "5"]);
  assert.equal(topLevelCommentCount(thread), 2);
  assert.equal(topLevelCommentCount(next), 1);
});

test("removeCommentTree: deleting a reply removes only that reply, the count is unchanged", () => {
  const next = removeCommentTree(thread, "2");
  assert.deepEqual(next.map((c) => c._id), ["1", "3", "4", "5"]);
  assert.equal(topLevelCommentCount(next), 2);
});

test("removeCommentTree: unknown id / empty thread are no-ops", () => {
  assert.equal(removeCommentTree(thread, "99").length, 5);
  assert.deepEqual(removeCommentTree(undefined, "1"), []);
  assert.deepEqual(removeCommentTree(null, "1"), []);
});

test("isCommentAlreadyGone: only the server's own 'Comment not found' 404 counts", () => {
  assert.equal(isCommentAlreadyGone({ status: 404, message: "Comment not found" }), true);
  assert.equal(isCommentAlreadyGone({ status: 404, message: "HTTP 404" }), false); // route missing on the backend
  assert.equal(isCommentAlreadyGone({ status: 403, message: "You can only delete your own comments." }), false);
  assert.equal(isCommentAlreadyGone({ status: 500, message: "Comment not found" }), false);
  assert.equal(isCommentAlreadyGone(null), false);
});
