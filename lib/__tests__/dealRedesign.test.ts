import assert from "node:assert/strict";
import { test } from "node:test";
import { livePriceErrors, validateDealStep, initialDealFormValues } from "../dealForm";
import { dealRoutes } from "../dealRoutes";
import { dealShareBody, dealShareLink, dealShareMessage } from "../dealShareText";
import { MY_ORDER_CHIPS, visibleChips, effectiveChip } from "../dealUi";

const prices = (marketPrice: string, dealPrice: string) => livePriceErrors({ marketPrice, dealPrice });

test("live price validation: instant, both directions, strictly lower", () => {
  assert.deepEqual(prices("", ""), {}, "nothing typed -> no error yet");
  assert.deepEqual(prices("100", ""), {});
  assert.deepEqual(prices("", "50"), {}, "deal price alone is fine until the market price is known");
  assert.deepEqual(prices("100", "99.99"), {});
  assert.equal(prices("100", "100").dealPrice, "Deal price must be less than market price.", "equal is invalid");
  assert.equal(prices("100", "150").dealPrice, "Deal price must be less than market price.");
  // changing the MARKET price re-validates the deal price
  assert.equal(prices("80", "99.99").dealPrice, "Deal price must be less than market price.");
  assert.deepEqual(prices("120", "99.99"), {}, "corrected -> error gone");
  assert.equal(prices("0", "").marketPrice, "Market price must be greater than zero.");
  assert.equal(prices("100", "0").dealPrice, "Deal price must be greater than zero.");
  assert.equal(prices("0", "0").marketPrice, "Market price must be greater than zero.");
});

test("step validation keeps the same message for the price rule", () => {
  const v = { ...initialDealFormValues(), title: "t", description: "d", marketPrice: "100", dealPrice: "100", unit: "Kg" as const };
  assert.equal(validateDealStep(1, v).dealPrice, "Deal price must be less than market price.");
});

test("share uses the Post/Poll/Event format with the myterraceapp.com deal link", () => {
  const deal = { id: 42, title: "Basmati Rice 5kg", unitLabel: "Box", dealPrice: "499.50", marketPrice: "600.00" };
  assert.equal(dealShareLink(deal), "https://myterraceapp.com/deal/basmati-rice-5kg-42");
  const body = dealShareBody(deal);
  assert.match(body, /₹499\.50 per Box/);
  assert.match(body, /₹600/);
  const msg = dealShareMessage(deal);
  assert.deepEqual(msg.split("\n\n"), [deal.title, body, "https://myterraceapp.com/deal/basmati-rice-5kg-42", "Shared via HomeConnect"]);
});

test("order details route carries the ORDER id (not the deal id)", () => {
  assert.deepEqual(dealRoutes.orderDetails(9), { pathname: "/(shared)/order-details", params: { orderId: "9" } });
  assert.equal(dealRoutes.societySelect, "/onboarding/select-society");
});

test("My Orders chips: All always visible, others only when the server counts them; vanished filter falls back to All", () => {
  const counts = { all: 5, placed: 2, cancelled: 3 };
  assert.deepEqual(visibleChips(MY_ORDER_CHIPS, counts).map((c) => c.key), ["all", "placed", "cancelled"]);
  assert.deepEqual(visibleChips(MY_ORDER_CHIPS, null).map((c) => c.key), ["all"]);
  assert.equal(effectiveChip("delivered", MY_ORDER_CHIPS, counts), "all");
  assert.equal(effectiveChip("cancelled", MY_ORDER_CHIPS, counts), "cancelled");
});
