// Pure presentation / eligibility rules for the Wholesale Deals screens (cards, menus, chips, order
// sheet, manage actions). The server's `permissions`, `viewer` and `order.can*` flags stay the source
// of truth — this module only turns them into labels and visible/disabled states. No RN imports.

import { addDaysYmd, compareYmd, isYmd, istToday, minDeliveryYmd } from "./dealForm";
import type {
  DealCardData,
  DealCounts,
  DealOrder,
  DealOrderStatus,
  DealStatus,
  DealTrust,
  DealManageSummary,
} from "../types/deals";

// ---- Status chips ---------------------------------------------------------------------------------

export type Tone = "success" | "info" | "warning" | "danger" | "neutral";

const DEAL_STATUS_UI: Record<DealStatus, { label: string; tone: Tone }> = {
  OPEN: { label: "Active", tone: "success" },
  CONFIRMED: { label: "Confirmed", tone: "info" },
  PREPARING: { label: "Preparing", tone: "info" },
  OUT_FOR_DELIVERY: { label: "Out for Delivery", tone: "info" },
  DELIVERED: { label: "Delivered", tone: "success" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
  CLOSED_NO_ORDERS: { label: "Closed – No Orders", tone: "neutral" },
};

export function dealStatusUi(status: string, serverLabel?: string | null): { label: string; tone: Tone } {
  const known = DEAL_STATUS_UI[status as DealStatus];
  return { label: serverLabel || known?.label || status, tone: known?.tone ?? "neutral" };
}

const ORDER_STATUS_UI: Record<DealOrderStatus, { label: string; delivery: string; tone: Tone }> = {
  placed: { label: "Placed", delivery: "Awaiting confirmation", tone: "info" },
  confirmed: { label: "Confirmed", delivery: "Awaiting delivery", tone: "info" },
  preparing: { label: "Preparing", delivery: "Being prepared", tone: "info" },
  out_for_delivery: { label: "Out for Delivery", delivery: "Out for delivery", tone: "info" },
  delivered: { label: "Delivered", delivery: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", delivery: "Not applicable", tone: "danger" },
  delivery_refused: { label: "Delivery Refused", delivery: "Refused at delivery", tone: "danger" },
  disputed: { label: "Delivery Issue", delivery: "Issue reported", tone: "warning" },
  pending_resolution: { label: "Under Review", delivery: "Awaiting resolution", tone: "warning" },
};

export function orderStatusUi(status: string, serverLabel?: string | null): { label: string; delivery: string; tone: Tone } {
  const known = ORDER_STATUS_UI[status as DealOrderStatus];
  return { label: serverLabel || known?.label || status, delivery: known?.delivery ?? status, tone: known?.tone ?? "neutral" };
}

export const isActiveOrder = (order: DealOrder | null | undefined): order is DealOrder =>
  !!order && order.status !== "cancelled";

/** Pills shown next to the status chip: "Goal Met" / "Sold Out". */
export function dealIndicators(deal: Pick<DealCardData, "flags" | "status">): { key: "goalMet" | "soldOut"; label: string; tone: Tone }[] {
  const out: { key: "goalMet" | "soldOut"; label: string; tone: Tone }[] = [];
  if (deal.flags?.goalMet) out.push({ key: "goalMet", label: "Goal Met", tone: "success" });
  if (deal.flags?.soldOut) out.push({ key: "soldOut", label: "Sold Out", tone: "warning" });
  return out;
}

export function trustBadges(trust: DealTrust | null | undefined): { key: keyof DealTrust; label: string; icon: string; locked: boolean }[] {
  if (!trust) return [];
  const all: { key: keyof DealTrust; label: string; icon: string; locked: boolean }[] = [
    { key: "doorstepDelivery", label: "Doorstep Delivery", icon: "home-outline", locked: true },
    { key: "cashOnDelivery", label: "Cash on Delivery", icon: "cash-outline", locked: true },
    { key: "moneyBackGuarantee", label: "Money-Back Guarantee", icon: "shield-checkmark-outline", locked: false },
    { key: "openBoxDelivery", label: "Open-Box Delivery", icon: "cube-outline", locked: false },
    { key: "freeSamples", label: "Free Samples Before Order", icon: "gift-outline", locked: false },
  ];
  return all.filter((b) => trust[b.key]);
}

// ---- Progress / deadlines --------------------------------------------------------------------------

export const clampPercent = (n: number | null | undefined): number => (typeof n === "number" && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);

/** Progress against the minimum goal: server `progressPercent`, else computed from units. */
export function dealProgress(deal: Pick<DealCardData, "progressPercent" | "orderedUnits" | "minGoal">): number {
  if (Number.isFinite(deal.progressPercent)) return clampPercent(deal.progressPercent);
  return deal.minGoal > 0 ? clampPercent((deal.orderedUnits / deal.minGoal) * 100) : 0;
}

/** "Ends today" / "1 day left" / "12 days left" / "Closed" for an OPEN deal's order deadline (IST). */
export function deadlineCountdown(deal: Pick<DealCardData, "status" | "orderDeadlineDate">, now: Date = new Date()): string {
  if (deal.status !== "OPEN") return "Closed";
  const today = istToday(now);
  if (!isYmd(deal.orderDeadlineDate)) return "";
  const c = compareYmd(deal.orderDeadlineDate, today);
  if (c < 0) return "Closed";
  if (c === 0) return "Ends today";
  let days = 0;
  let cursor = today;
  while (compareYmd(cursor, deal.orderDeadlineDate) < 0 && days < 366) {
    cursor = addDaysYmd(cursor, 1);
    days++;
  }
  return days === 1 ? "1 day left" : `${days} days left`;
}

// ---- CTA -----------------------------------------------------------------------------------------

export type DealCta =
  | { kind: "manage"; label: string; disabled: false; reason: null }
  | { kind: "order"; label: string; disabled: false; reason: null }
  | { kind: "edit_order"; label: string; disabled: false; reason: null }
  | { kind: "view_order"; label: string; disabled: false; reason: null }
  | { kind: "blocked"; label: string; disabled: true; reason: string };

/** Fallback wording when the server blocks ordering but sent no `orderBlockReason`. */
export function orderBlockFallback(deal: Pick<DealCardData, "status" | "flags" | "isOwner">): string {
  if (deal.isOwner) return "You can't order your own deal";
  if (deal.flags?.soldOut) return "Sold out";
  switch (deal.status) {
    case "OPEN":
      return "Ordering isn't available for your account";
    case "CANCELLED":
      return "This deal was cancelled";
    case "CLOSED_NO_ORDERS":
      return "This deal closed with no orders";
    default:
      return "Order window closed";
  }
}

export function dealCta(deal: DealCardData): DealCta {
  if (deal.isOwner && deal.permissions?.canManage) return { kind: "manage", label: "Manage Orders", disabled: false, reason: null };
  if (deal.viewer?.canOrder) {
    return deal.myOrder && isActiveOrder(deal.myOrder) && deal.myOrder.canEditQuantity
      ? { kind: "edit_order", label: "Edit Order", disabled: false, reason: null }
      : { kind: "order", label: "Order Now", disabled: false, reason: null };
  }
  if (deal.viewer?.hasOrder || isActiveOrder(deal.myOrder)) return { kind: "view_order", label: "View My Order", disabled: false, reason: null };
  return { kind: "blocked", label: "Order Now", disabled: true, reason: deal.viewer?.orderBlockReason || orderBlockFallback(deal) };
}

// ---- Three-dots menu -----------------------------------------------------------------------------

export type DealMenuAction =
  | "edit"
  | "manage"
  | "broadcast"
  | "viewOrder"
  | "viewDeal"
  | "share"
  | "extend"
  | "cancel"
  | "cancelParticipation"
  | "reportIssue"
  | "report";

export type DealMenuItem = { action: DealMenuAction; label: string; icon: string; danger?: boolean };

/**
 * Menu rows for one deal, driven by the server's `permissions` and the viewer's own order:
 * creator (Edit, Manage Orders, Broadcast, Share, Extend, Cancel), participant (View My Order, Share,
 * Report Deal, Cancel Participation, Report Delivery Issue) and everyone else (Share, Report Deal).
 */
export function dealMenuItems(deal: DealCardData): DealMenuItem[] {
  const p = deal.permissions;
  const order = isActiveOrder(deal.myOrder) ? deal.myOrder : null;
  const items: DealMenuItem[] = [];
  if (p?.canEdit) items.push({ action: "edit", label: "Edit Deal", icon: "create-outline" });
  if (p?.canManage) items.push({ action: "manage", label: "Manage Orders", icon: "people-outline" });
  if (p?.canBroadcast) items.push({ action: "broadcast", label: "Send Broadcast", icon: "megaphone-outline" });
  if (order) items.push({ action: "viewOrder", label: "View My Order", icon: "receipt-outline" });
  items.push({ action: "share", label: "Share", icon: "share-social-outline" });
  if (p?.canExtendDelivery) items.push({ action: "extend", label: "Extend Delivery Date", icon: "calendar-outline" });
  if (p?.canReport && !deal.isOwner) items.push({ action: "report", label: "Report Deal", icon: "flag-outline" });
  if (order?.canReportIssue) items.push({ action: "reportIssue", label: "Report Delivery Issue", icon: "alert-circle-outline" });
  if (order?.canCancel) items.push({ action: "cancelParticipation", label: "Cancel Participation", icon: "close-circle-outline", danger: true });
  if (p?.canCancel) items.push({ action: "cancel", label: "Cancel Deal", icon: "trash-outline", danger: true });
  return items;
}

// ---- Filter chips --------------------------------------------------------------------------------

export type ChipDef = { key: string; label: string };

export const MY_DEAL_CHIPS: ChipDef[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "confirmed", label: "Confirmed" },
  { key: "preparing", label: "Preparing" },
  { key: "out_for_delivery", label: "Out for Delivery" },
  { key: "pending_delivery", label: "Pending Delivery" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "closed_no_orders", label: "Closed – No Orders" },
];

export const MY_ORDER_CHIPS: ChipDef[] = [
  { key: "all", label: "All" },
  { key: "placed", label: "Placed" },
  { key: "confirmed", label: "Confirmed" },
  { key: "preparing", label: "Preparing" },
  { key: "out_for_delivery", label: "Out for Delivery" },
  { key: "pending_delivery", label: "Pending Delivery" },
  { key: "delivered", label: "Delivered" },
  { key: "cancelled", label: "Cancelled" },
  { key: "delivery_issue", label: "Delivery Issue" },
];

export const MANAGE_ORDER_CHIPS: ChipDef[] = MY_ORDER_CHIPS;

/** "All" always; every other chip only while its `counts` key is greater than zero. */
export function visibleChips(defs: readonly ChipDef[], counts: DealCounts | null | undefined): (ChipDef & { count?: number })[] {
  return defs
    .filter((d) => d.key === "all" || Number(counts?.[d.key] ?? 0) > 0)
    .map((d) => (d.key === "all" ? { ...d, count: counts?.all } : { ...d, count: Number(counts?.[d.key]) }));
}

/** The selected chip if it is still visible, otherwise "all" (a vanished filter must not leave an empty list). */
export function effectiveChip(selected: string, defs: readonly ChipDef[], counts: DealCounts | null | undefined): string {
  return visibleChips(defs, counts).some((c) => c.key === selected) ? selected : "all";
}

// ---- Order sheet ---------------------------------------------------------------------------------

/** Highest quantity the sheet may offer: free stock, plus the units this buyer already holds when editing. */
export function maxOrderQuantity(deal: Pick<DealCardData, "remainingUnits">, existing: DealOrder | null | undefined): number {
  const held = isActiveOrder(existing) ? existing.quantity : 0;
  return Math.max(0, Math.floor(deal.remainingUnits) + held);
}

export const clampQuantity = (q: number, max: number): number => {
  if (!Number.isFinite(q)) return max >= 1 ? 1 : 0;
  return Math.min(Math.max(Math.floor(q), max >= 1 ? 1 : 0), Math.max(max, 0));
};

/** Seller/buyer tower + flat as one line, never exposing a raw Mongo ObjectId. */
export function addressLine(tower: string | null | undefined, flat: string | null | undefined): string {
  const clean = (v: string | null | undefined) => (v && !/^[0-9a-fA-F]{24}$/.test(v) ? v : null);
  const t = clean(tower);
  const f = clean(flat);
  if (t && f) return `Flat ${f}, ${/tower/i.test(t) ? t : `Tower ${t}`}`;
  if (f) return `Flat ${f}`;
  if (t) return /tower/i.test(t) ? t : `Tower ${t}`;
  return "";
}

// ---- Reason prompts ------------------------------------------------------------------------------

export const REASON_MAX = 300;

/** null when OK, otherwise the message to show under the reason box. */
export function validateReason(text: string, min = 3, max = REASON_MAX): string | null {
  const t = text.trim();
  if (t.length < min) return `Please enter at least ${min} characters`;
  if (t.length > max) return `Reason must be ${max} characters or fewer`;
  return null;
}

export const BROADCAST_MESSAGE_MAX = 300;
export const BROADCAST_TITLE_MAX = 60;

export function validateBroadcast(message: string, title = ""): { message?: string; title?: string } {
  const e: { message?: string; title?: string } = {};
  const m = message.trim();
  if (!m) e.message = "Enter a message";
  else if (m.length > BROADCAST_MESSAGE_MAX) e.message = `Message must be ${BROADCAST_MESSAGE_MAX} characters or fewer`;
  if (title.trim().length > BROADCAST_TITLE_MAX) e.title = `Title must be ${BROADCAST_TITLE_MAX} characters or fewer`;
  return e;
}

export const RATING_FEEDBACK_MAX = 500;

export function validateRating(stars: number, feedback: string): { stars?: string; feedback?: string } {
  const e: { stars?: string; feedback?: string } = {};
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) e.stars = "Choose a rating from 1 to 5 stars";
  if (feedback.trim().length > RATING_FEEDBACK_MAX) e.feedback = `Feedback must be ${RATING_FEEDBACK_MAX} characters or fewer`;
  return e;
}

// ---- Delivery extension --------------------------------------------------------------------------

export const EXTENSION_REASON_MIN = 5;

/** Earliest selectable new delivery date: after the current date AND in the future. */
export const minExtensionYmd = (currentDelivery: string, today: string = istToday()): string => minDeliveryYmd(currentDelivery, today);

export function validateExtension(
  currentDelivery: string,
  newDate: string,
  reason: string,
  today: string = istToday(),
): { newDate?: string; reason?: string } {
  const e: { newDate?: string; reason?: string } = {};
  if (!newDate) e.newDate = "Select the new delivery date";
  else if (!isYmd(newDate)) e.newDate = "Select a valid date";
  else if (compareYmd(newDate, currentDelivery) <= 0) e.newDate = "New date must be after the current delivery date";
  else if (compareYmd(newDate, today) <= 0) e.newDate = "New date must be in the future";
  const r = validateReason(reason, EXTENSION_REASON_MIN);
  if (r) e.reason = r;
  return e;
}

// ---- Manage page ---------------------------------------------------------------------------------

export type ManageActions = {
  edit: boolean;
  cancelDeal: boolean;
  markPreparing: boolean;
  markOutForDelivery: boolean;
  broadcast: boolean;
  extendDelivery: boolean;
  notifyPending: boolean;
  history: boolean;
};

/** Deal-level manage buttons, from `permissions` plus the deal's status (the server still enforces). */
export function manageActions(
  deal: Pick<DealCardData, "permissions" | "status" | "flags">,
  summary?: Pick<DealManageSummary, "pendingDeliveries"> | null,
): ManageActions {
  const p = deal.permissions;
  const s = deal.status;
  const delivering = s === "CONFIRMED" || s === "PREPARING" || s === "OUT_FOR_DELIVERY";
  return {
    edit: !!p?.canEdit && s !== "CANCELLED" && s !== "CLOSED_NO_ORDERS" && s !== "COMPLETED",
    cancelDeal: !!p?.canCancel && s === "OPEN",
    markPreparing: !!p?.canManage && s === "CONFIRMED",
    markOutForDelivery: !!p?.canManage && (s === "CONFIRMED" || s === "PREPARING"),
    broadcast: !!p?.canBroadcast,
    extendDelivery: !!p?.canExtendDelivery,
    notifyPending: !!p?.canManage && delivering && (summary ? summary.pendingDeliveries > 0 : !!deal.flags?.pendingDelivery),
    history: !!p?.canManage || !!p?.canModerate,
  };
}

export type ManageOrderActions = { cancel: boolean; delivered: boolean; refused: boolean; selectable: boolean };

/** Per-participant actions in the manage list. */
export function manageOrderActions(deal: Pick<DealCardData, "status" | "permissions">, order: DealOrder): ManageOrderActions {
  const canManage = !!deal.permissions?.canManage;
  const fulfilment = deal.status === "CONFIRMED" || deal.status === "PREPARING" || deal.status === "OUT_FOR_DELIVERY";
  const deliverable = fulfilment && (order.status === "confirmed" || order.status === "preparing" || order.status === "out_for_delivery");
  const out = fulfilment && order.status === "out_for_delivery";
  return {
    cancel: canManage && deal.status === "OPEN" && order.status === "placed",
    delivered: canManage && deliverable,
    refused: canManage && out,
    selectable: canManage && deliverable,
  };
}

/** Ids that may go into a bulk "mark delivered" — only explicitly selected AND eligible orders. */
export function bulkDeliverableIds(selected: readonly number[], orders: readonly DealOrder[], deal: Pick<DealCardData, "status" | "permissions">): number[] {
  const eligible = new Set(orders.filter((o) => manageOrderActions(deal, o).delivered).map((o) => o.id));
  return selected.filter((id, i) => eligible.has(id) && selected.indexOf(id) === i);
}

