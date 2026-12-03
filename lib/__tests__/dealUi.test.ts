import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MANAGE_ORDER_CHIPS,
  MY_DEAL_CHIPS,
  MY_ORDER_CHIPS,
  addressLine,
  bulkDeliverableIds,
  clampQuantity,
  dealCta,
  dealIndicators,
  dealMenuItems,
  dealProgress,
  deadlineCountdown,
  dealStatusUi,
  effectiveChip,
  manageActions,
  manageOrderActions,
  maxOrderQuantity,
  minExtensionYmd,
  orderStatusUi,
  validateBroadcast,
  validateExtension,
  validateRating,
  validateReason,
  visibleChips,
} from "../dealUi";
import type { DealCardData, DealOrder } from "../../types/deals";

const order = (over: Partial<DealOrder> = {}): DealOrder => ({
  id: 7,
  dealId: 12,
  quantity: 2,
  unitPrice: "100.00",
  marketPrice: "120.00",
  total: "200.00",
  savings: "40.00",
  status: "placed",
  statusLabel: "Placed",
  deliveryAddress: { tower: "A", flat: "A-123", text: "A-123, Tower A" },
  orderedAt: "2026-12-01T00:00:00.000Z",
  confirmedAt: null,
  deliveredAt: null,
  cancelledAt: null,
  cancelReason: null,
  cancelledBy: null,
  canCancel: false,
  canEditQuantity: false,
  canRate: false,
  canReportIssue: false,
  rating: null,
  ...over,
});

const deal = (over: Partial<DealCardData> = {}): DealCardData => ({
  id: 12,
  title: "Rice",
  description: "d",
  images: [],
  thumbnail: null,
  unit: "Box",
  customUnit: null,
  unitLabel: "Box",
  marketPrice: "120.00",
  dealPrice: "100.00",
  discountPercent: 16.67,
  minGoal: 20,
  maxUnits: 50,
  orderedUnits: 12,
  remainingUnits: 38,
  progressPercent: 60,
  buyerCount: 5,
  orderDeadlineDate: "2026-12-20",
  orderCutoffAt: "2026-12-20T18:30:00.000Z",
  estimatedDeliveryDate: "2026-12-25",
  originalDeliveryDate: "2026-12-25",
  deliveryExtensionCount: 0,
  status: "OPEN",
  statusLabel: "Active",
  flags: { goalMet: false, soldOut: false, deliveryOverdue: false, partiallyDelivered: false, pendingDelivery: false },
  trust: { doorstepDelivery: true, cashOnDelivery: true, moneyBackGuarantee: false, openBoxDelivery: false, freeSamples: false },
  society: { id: 3, name: "S" },
  creator: { id: "u", name: "N", role: "resident", photoUrl: null, rating: null },
  isOwner: false,
  viewer: { canOrder: true, orderBlockReason: null, orderBlockCode: null, hasOrder: false },
  myOrder: null,
  permissions: { canEdit: false, canManage: false, canCancel: false, canExtendDelivery: false, canBroadcast: false, canReport: true, canModerate: false },
  shareUrl: "https://myterraceapp.com/deal/rice-12",
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

const labels = (d: DealCardData) => dealMenuItems(d).map((i) => i.label);

test("other viewers get Share and Report Deal only", () => {
  assert.deepEqual(labels(deal()), ["Share", "Report Deal"]);
  assert.deepEqual(labels(deal({ permissions: { ...deal().permissions, canReport: false } })), ["Share"]);
});

test("creator menu follows permissions", () => {
  const owner = deal({
    isOwner: true,
    permissions: { canEdit: true, canManage: true, canCancel: true, canExtendDelivery: true, canBroadcast: true, canReport: false, canModerate: false },
  });
  assert.deepEqual(labels(owner), ["Edit Deal", "Manage Orders", "Send Broadcast", "Share", "Extend Delivery Date", "Cancel Deal"]);
  const confirmed = deal({
    isOwner: true,
    permissions: { canEdit: true, canManage: true, canCancel: false, canExtendDelivery: false, canBroadcast: true, canReport: false, canModerate: false },
  });
  assert.deepEqual(labels(confirmed), ["Edit Deal", "Manage Orders", "Send Broadcast", "Share"]);
});

test("participant menu: View My Order, Share, Report Deal, Cancel Participation, Report Delivery Issue", () => {
  const p = deal({ myOrder: order({ canCancel: true, canReportIssue: true }), viewer: { canOrder: false, orderBlockReason: "x", orderBlockCode: null, hasOrder: true } });
  assert.deepEqual(labels(p), ["View My Order", "Share", "Report Deal", "Report Delivery Issue", "Cancel Participation"]);
  const plain = deal({ myOrder: order({ canCancel: false, canReportIssue: false }) });
  assert.deepEqual(labels(plain), ["View My Order", "Share", "Report Deal"]);
  const cancelled = deal({ myOrder: order({ status: "cancelled", canCancel: true }) });
  assert.deepEqual(labels(cancelled), ["Share", "Report Deal"]);
});

test("destructive entries are flagged danger", () => {
  const items = dealMenuItems(deal({ myOrder: order({ canCancel: true }), permissions: { ...deal().permissions, canCancel: true } }));
  assert.deepEqual(items.filter((i) => i.danger).map((i) => i.action), ["cancelParticipation", "cancel"]);
});

test("CTA: Order Now, Edit Order, View My Order, Manage, and disabled-with-reason", () => {
  assert.equal(dealCta(deal()).label, "Order Now");
  assert.equal(dealCta(deal({ myOrder: order({ canEditQuantity: true }) })).kind, "edit_order");
  assert.equal(dealCta(deal({ viewer: { canOrder: false, orderBlockReason: "Order window closed", orderBlockCode: "DEAL_CLOSED", hasOrder: true }, myOrder: order() })).kind, "view_order");
  assert.equal(dealCta(deal({ isOwner: true, permissions: { ...deal().permissions, canManage: true } })).kind, "manage");
  const blocked = dealCta(deal({ viewer: { canOrder: false, orderBlockReason: "Only verified residents can order", orderBlockCode: "NOT_ELIGIBLE", hasOrder: false } }));
  assert.equal(blocked.kind, "blocked");
  assert.equal(blocked.disabled, true);
  assert.equal(blocked.reason, "Only verified residents can order");
  const fallback = dealCta(deal({ viewer: { canOrder: false, orderBlockReason: null, orderBlockCode: null, hasOrder: false }, flags: { ...deal().flags, soldOut: true } }));
  assert.equal(fallback.reason, "Sold out");
});

test("Goal Met and Sold Out indicators", () => {
  assert.deepEqual(dealIndicators(deal()), []);
  assert.deepEqual(dealIndicators(deal({ flags: { ...deal().flags, goalMet: true, soldOut: true } })).map((i) => i.label), ["Goal Met", "Sold Out"]);
});

test("status chip uses the server label and a tone", () => {
  assert.deepEqual(dealStatusUi("OPEN", "Active"), { label: "Active", tone: "success" });
  assert.equal(dealStatusUi("CANCELLED").tone, "danger");
  assert.equal(dealStatusUi("CLOSED_NO_ORDERS").label, "Closed – No Orders");
  assert.equal(dealStatusUi("WEIRD").tone, "neutral");
  assert.equal(orderStatusUi("disputed").label, "Delivery Issue");
  assert.equal(orderStatusUi("out_for_delivery").delivery, "Out for delivery");
});

test("My Deals chips: All always, others only when their count is above zero", () => {
  const keys = (counts: Record<string, number>) => visibleChips(MY_DEAL_CHIPS, counts).map((c) => c.key);
  assert.deepEqual(keys({ all: 0 }), ["all"]);
  assert.deepEqual(keys({ all: 5, active: 3, completed: 2, cancelled: 0 }), ["all", "active", "completed"]);
  assert.deepEqual(keys({ all: 1, closed_no_orders: 1 }), ["all", "closed_no_orders"]);
  assert.deepEqual(visibleChips(MY_DEAL_CHIPS, undefined).map((c) => c.key), ["all"]);
  assert.equal(MY_DEAL_CHIPS.find((c) => c.key === "closed_no_orders")?.label, "Closed – No Orders");
});

test("My Orders chips: All + non-empty ones; Delivery Issue only when its count > 0", () => {
  const keys = (counts: Record<string, number>) => visibleChips(MY_ORDER_CHIPS, counts).map((c) => c.key);
  assert.deepEqual(keys({ all: 4, placed: 1, delivered: 2, delivery_issue: 0 }), ["all", "placed", "delivered"]);
  assert.deepEqual(keys({ all: 1, delivery_issue: 1 }), ["all", "delivery_issue"]);
  assert.deepEqual(visibleChips(MANAGE_ORDER_CHIPS, { all: 2, pending_delivery: 2 }).map((c) => c.key), ["all", "pending_delivery"]);
});

test("a selected chip that vanishes falls back to All", () => {
  assert.equal(effectiveChip("active", MY_DEAL_CHIPS, { all: 3, active: 3 }), "active");
  assert.equal(effectiveChip("active", MY_DEAL_CHIPS, { all: 3, active: 0, completed: 3 }), "all");
});

test("progress is clamped to 0-100 and falls back to units / goal", () => {
  assert.equal(dealProgress({ progressPercent: 60, orderedUnits: 12, minGoal: 20 }), 60);
  assert.equal(dealProgress({ progressPercent: 180, orderedUnits: 36, minGoal: 20 }), 100);
  assert.equal(dealProgress({ progressPercent: Number.NaN, orderedUnits: 5, minGoal: 20 }), 25);
});

test("deadline countdown (IST)", () => {
  const now = new Date("2026-12-03T06:00:00Z"); // 3 Dec IST
  assert.equal(deadlineCountdown({ status: "OPEN", orderDeadlineDate: "2026-12-03" }, now), "Ends today");
  assert.equal(deadlineCountdown({ status: "OPEN", orderDeadlineDate: "2026-12-04" }, now), "1 day left");
  assert.equal(deadlineCountdown({ status: "OPEN", orderDeadlineDate: "2026-12-13" }, now), "10 days left");
  assert.equal(deadlineCountdown({ status: "OPEN", orderDeadlineDate: "2026-12-02" }, now), "Closed");
  assert.equal(deadlineCountdown({ status: "CONFIRMED", orderDeadlineDate: "2026-12-13" }, now), "Closed");
});

test("order quantity bounds: free stock, plus held units when editing", () => {
  assert.equal(maxOrderQuantity({ remainingUnits: 38 }, null), 38);
  assert.equal(maxOrderQuantity({ remainingUnits: 3 }, order({ quantity: 2 })), 5);
  assert.equal(maxOrderQuantity({ remainingUnits: 3 }, order({ quantity: 2, status: "cancelled" })), 3);
  assert.equal(clampQuantity(0, 5), 1);
  assert.equal(clampQuantity(9, 5), 5);
  assert.equal(clampQuantity(3, 5), 3);
  assert.equal(clampQuantity(3, 0), 0);
  assert.equal(clampQuantity(Number.NaN, 5), 1);
});

test("address line never leaks a raw ObjectId", () => {
  assert.equal(addressLine("A", "A-123"), "Flat A-123, Tower A");
  assert.equal(addressLine("Tower B", "101"), "Flat 101, Tower B");
  assert.equal(addressLine("65f0c1a2b3c4d5e6f7a8b9c0", "101"), "Flat 101");
  assert.equal(addressLine(null, null), "");
});

test("reason, broadcast and rating validation", () => {
  assert.ok(validateReason("hi"));
  assert.equal(validateReason("changed my mind"), null);
  assert.ok(validateReason("x".repeat(301)));
  assert.ok(validateReason("four", 5));
  assert.deepEqual(validateBroadcast("  "), { message: "Enter a message" });
  assert.deepEqual(validateBroadcast("Delivery at 5pm"), {});
  assert.ok(validateBroadcast("x".repeat(301)).message);
  assert.ok(validateRating(0, "").stars);
  assert.ok(validateRating(6, "").stars);
  assert.deepEqual(validateRating(5, "great"), {});
});

test("delivery extension: new date after the current date AND in the future, reason mandatory", () => {
  const today = "2026-12-03";
  assert.equal(minExtensionYmd("2026-12-10", today), "2026-12-11");
  assert.equal(minExtensionYmd("2026-12-01", today), "2026-12-04"); // overdue delivery: still must be in the future
  assert.deepEqual(validateExtension("2026-12-10", "2026-12-12", "Supplier delay", today), {});
  assert.ok(validateExtension("2026-12-10", "2026-12-10", "Supplier delay", today).newDate);
  assert.ok(validateExtension("2026-12-10", "2026-12-09", "Supplier delay", today).newDate);
  assert.ok(validateExtension("2026-12-01", "2026-12-02", "Supplier delay", today).newDate); // past, even if > current
  assert.ok(validateExtension("2026-12-10", "", "Supplier delay", today).newDate);
  assert.ok(validateExtension("2026-12-10", "2026-12-12", "", today).reason);
  assert.ok(validateExtension("2026-12-10", "2026-12-12", "ok", today).reason);
});

test("manage actions are gated by permissions and deal status", () => {
  const p = { canEdit: true, canManage: true, canCancel: true, canExtendDelivery: true, canBroadcast: true, canReport: false, canModerate: false };
  const open = manageActions({ permissions: p, status: "OPEN", flags: deal().flags });
  assert.equal(open.cancelDeal, true);
  assert.equal(open.markPreparing, false);
  assert.equal(open.notifyPending, false);
  const confirmed = manageActions({ permissions: { ...p, canCancel: false }, status: "CONFIRMED", flags: deal().flags }, { pendingDeliveries: 2 });
  assert.equal(confirmed.cancelDeal, false);
  assert.equal(confirmed.markPreparing, true);
  assert.equal(confirmed.markOutForDelivery, true); // the server allows skipping Preparing
  assert.equal(confirmed.notifyPending, true);
  const preparing = manageActions({ permissions: p, status: "PREPARING", flags: deal().flags }, { pendingDeliveries: 0 });
  assert.equal(preparing.markOutForDelivery, true);
  assert.equal(preparing.notifyPending, false);
  const cancelled = manageActions({ permissions: p, status: "CANCELLED", flags: deal().flags });
  assert.equal(cancelled.edit, false);
  const noPerms = manageActions({ permissions: { ...p, canManage: false, canEdit: false, canBroadcast: false, canExtendDelivery: false }, status: "CONFIRMED", flags: deal().flags });
  assert.equal(noPerms.markPreparing, false);
  assert.equal(noPerms.broadcast, false);
  assert.equal(noPerms.extendDelivery, false);
});

test("per-order manage actions follow the order and deal status", () => {
  const p = { ...deal().permissions, canManage: true };
  const openDeal = { status: "OPEN" as const, permissions: p };
  assert.equal(manageOrderActions(openDeal, order({ status: "placed" })).cancel, true);
  assert.equal(manageOrderActions(openDeal, order({ status: "cancelled" })).cancel, false);
  const delivering = { status: "OUT_FOR_DELIVERY" as const, permissions: p };
  const out = manageOrderActions(delivering, order({ status: "out_for_delivery" }));
  assert.equal(out.delivered, true);
  assert.equal(out.refused, true);
  assert.equal(out.selectable, true);
  assert.equal(out.cancel, false);
  assert.equal(manageOrderActions(delivering, order({ status: "delivered" })).delivered, false);
  assert.equal(manageOrderActions({ status: "OUT_FOR_DELIVERY", permissions: { ...p, canManage: false } }, order({ status: "out_for_delivery" })).delivered, false);
});

test("bulk delivery only includes explicitly selected, eligible, unique orders", () => {
  const d = { status: "OUT_FOR_DELIVERY" as const, permissions: { ...deal().permissions, canManage: true } };
  const orders = [order({ id: 1, status: "out_for_delivery" }), order({ id: 2, status: "out_for_delivery" }), order({ id: 3, status: "delivered" }), order({ id: 4, status: "cancelled" })];
  assert.deepEqual(bulkDeliverableIds([1, 3, 4, 99, 1], orders, d), [1]);
  assert.deepEqual(bulkDeliverableIds([], orders, d), []);
  assert.deepEqual(bulkDeliverableIds([1, 2], orders, d), [1, 2]);
});
