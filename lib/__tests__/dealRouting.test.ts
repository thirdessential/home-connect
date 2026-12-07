import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQuery } from "../dealQuery";
import { buildShareUrl, parseShareLink, shareRoute } from "../links";

test("deal share links keep the id as the last segment and land on the new details route", () => {
  assert.equal(buildShareUrl("deal", 12, "Premium Basmati Rice"), "https://myterraceapp.com/deal/premium-basmati-rice-12");
  assert.deepEqual(parseShareLink("/deal/premium-basmati-rice-12"), { kind: "deal", id: "12" });
  assert.deepEqual(parseShareLink("/deals/12"), { kind: "deal", id: "12" });
  assert.equal(shareRoute("deal", "12"), "/(shared)/deal-details?dealId=12");
});

test("query builder skips empty values and encodes the rest", () => {
  assert.equal(buildQuery({ tab: "active", q: "", page: 1, limit: 10 }), "?tab=active&page=1&limit=10");
  assert.equal(buildQuery({ q: "rice & dal" }), "?q=rice%20%26%20dal");
  assert.equal(buildQuery({ a: undefined, b: null }), "");
});
