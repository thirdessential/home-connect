import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeFeedPage } from "../feedPaging";

const f = (id: string) => ({ _id: id });

test("a new page is appended after the existing items, in order", () => {
  assert.deepEqual(mergeFeedPage([f("1"), f("2")], [f("3"), f("4")]).map((x) => x._id), ["1", "2", "3", "4"]);
});
test("items already present are not duplicated (a post created while paging, or an overlapping page)", () => {
  assert.deepEqual(mergeFeedPage([f("1"), f("2")], [f("2"), f("3")]).map((x) => x._id), ["1", "2", "3"]);
});
test("duplicates inside the page itself are collapsed", () => {
  assert.deepEqual(mergeFeedPage([f("1")], [f("2"), f("2"), f("3")]).map((x) => x._id), ["1", "2", "3"]);
});
test("an empty or missing page returns the SAME array (no re-render)", () => {
  const base = [f("1")];
  assert.equal(mergeFeedPage(base, []), base);
  assert.equal(mergeFeedPage(base, undefined), base);
  assert.equal(mergeFeedPage(base, [f("1")]), base);
});
test("missing existing list is safe", () => {
  assert.deepEqual(mergeFeedPage(undefined, [f("1")]).map((x) => x._id), ["1"]);
});
