import assert from "node:assert/strict";
import { test } from "node:test";
import { parseJsonObjectParam } from "../routeParams";

test("a valid JSON object param is parsed", () => {
  assert.deepEqual(parseJsonObjectParam('{"id":7,"status":"PENDING"}'), { id: 7, status: "PENDING" });
});

test("a repeated param (string[]) uses the first value", () => {
  assert.deepEqual(parseJsonObjectParam(['{"id":1}', '{"id":2}']), { id: 1 });
});

test("a malformed, truncated or missing param yields null instead of throwing", () => {
  assert.equal(parseJsonObjectParam('{"id":'), null);
  assert.equal(parseJsonObjectParam("not json"), null);
  assert.equal(parseJsonObjectParam(""), null);
  assert.equal(parseJsonObjectParam(undefined), null);
  assert.equal(parseJsonObjectParam(null), null);
  assert.equal(parseJsonObjectParam([]), null);
});

test("valid JSON that is not an object is rejected (null, array, number, string)", () => {
  for (const raw of ["null", "[1,2]", "42", '"text"', "true"]) assert.equal(parseJsonObjectParam(raw), null, raw);
});
