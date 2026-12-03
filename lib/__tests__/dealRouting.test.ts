import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQuery } from "../dealQuery";
import { buildShareUrl, parseShareLink, shareRoute } from "../links";
import { notificationRoute } from "../notificationRoute";

test("deal share links keep the id as the last segment and land on the new details route", () => {
  assert.equal(buildShareUrl("deal", 12, "Premium Basmati Rice"), "https://myterraceapp.com/deal/premium-basmati-rice-12");
  assert.deepEqual(parseShareLink("/deal/premium-basmati-rice-12"), { kind: "deal", id: "12" });
  assert.deepEqual(parseShareLink("/deals/12"), { kind: "deal", id: "12" });
  assert.equal(shareRoute("deal", "12"), "/(shared)/deal-details?dealId=12");
});

test("deal notifications route by `screen`", () => {
  const base = { type: "DEAL_NEW_ORDER", entityType: "deal", entityId: "12" };
  assert.deepEqual(notificationRoute({ ...base, screen: "detail" }), { pathname: "/(shared)/deal-details", params: { dealId: "12" } });
  assert.deepEqual(notificationRoute({ ...base }), { pathname: "/(shared)/deal-details", params: { dealId: "12" } });
  assert.deepEqual(notificationRoute({ ...base, screen: "manage" }), { pathname: "/(shared)/manage-deal", params: { dealId: "12" } });
  assert.deepEqual(notificationRoute({ ...base, screen: "my-orders", orderId: "7" }), { pathname: "/(shared)/my-deal-orders", params: { dealId: "12" } });
  assert.equal(notificationRoute({ type: "DEAL_X", entityType: "deal" }), "/(shared)/notifications");
});

test("existing notification routes are unchanged", () => {
  assert.deepEqual(notificationRoute({ entityType: "event", entityId: 5 }), { pathname: "/(shared)/event-details", params: { eventId: "5" } });
  assert.equal(notificationRoute({ entityType: "post" }), "/(tabs)/home");
  assert.equal(notificationRoute(undefined), "/(shared)/notifications");
});

test("query builder skips empty values and encodes the rest", () => {
  assert.equal(buildQuery({ tab: "active", q: "", page: 1, limit: 10 }), "?tab=active&page=1&limit=10");
  assert.equal(buildQuery({ q: "rice & dal" }), "?q=rice%20%26%20dal");
  assert.equal(buildQuery({ a: undefined, b: null }), "");
});
