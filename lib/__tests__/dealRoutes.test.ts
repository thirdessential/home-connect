import assert from "node:assert/strict";
import { test } from "node:test";
import { dealRoutes } from "../dealRoutes";

test("deal hrefs carry the deal id as a string param on the new screens", () => {
  assert.deepEqual(dealRoutes.details(42), { pathname: "/(shared)/deal-details", params: { dealId: "42" } });
  assert.deepEqual(dealRoutes.manage("7"), { pathname: "/(shared)/manage-deal", params: { dealId: "7" } });
  assert.deepEqual(dealRoutes.edit(7), { pathname: "/(shared)/edit-deal", params: { dealId: "7" } });
  assert.equal(dealRoutes.create, "/(shared)/create-deal");
});
