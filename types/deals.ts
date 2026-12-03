// Types for the Wholesale Deals module. They mirror the v2 API contract
// (home-connect-server/docs/wholesale-deals-api.md). Money is ALWAYS a string with two decimals
// ("120.00"); dates are IST calendar dates (YYYY-MM-DD); instants are ISO-8601 UTC strings.

export type DealStatus =
  | "OPEN"
  | "CONFIRMED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED"
  | "CLOSED_NO_ORDERS";

export type DealOrderStatus =
  | "placed"
  | "confirmed"
  | "preparing"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "delivery_refused"
  | "disputed"
  | "pending_resolution";

export type DealCreatorRole = "resident" | "business" | "admin" | "super_admin";

export type DealUnit =
  | "Box"
  | "Dozen"
  | "Gram"
  | "Kg"
  | "Liter"
  | "ml"
  | "Pair"
  | "Pieces"
  | "Plate"
  | "Set"
  | "Others";

export interface DealFlags {
  goalMet: boolean;
  soldOut: boolean;
  deliveryOverdue: boolean;
  partiallyDelivered: boolean;
  pendingDelivery: boolean;
}

export interface DealTrust {
  doorstepDelivery: boolean;
  cashOnDelivery: boolean;
  moneyBackGuarantee: boolean;
  openBoxDelivery: boolean;
  freeSamples: boolean;
}

export interface DealRating {
  average: number;
  count: number;
}

export interface DealCreator {
  id: string;
  name: string;
  role: DealCreatorRole;
  photoUrl: string | null;
  /** null when the creator has no ratings (never a fake 0). */
  rating: DealRating | null;
}

export interface DealViewer {
  canOrder: boolean;
  orderBlockReason: string | null;
  orderBlockCode: string | null;
  hasOrder: boolean;
}

export interface DealPermissions {
  canEdit: boolean;
  canManage: boolean;
  canCancel: boolean;
  canExtendDelivery: boolean;
  canBroadcast: boolean;
  canReport: boolean;
  canModerate: boolean;
}

export interface DealDeliveryAddress {
  tower: string | null;
  flat: string | null;
  text: string;
}

export interface DealOrderRating {
  stars: number;
  feedback: string | null;
}

export interface DealBuyer {
  id: string;
  name: string;
  /** Only present for the deal creator and scoped staff. */
  phone?: string | null;
  photoUrl: string | null;
}

export interface DealOrder {
  id: number;
  dealId: number;
  quantity: number;
  unitPrice: string;
  marketPrice: string;
  total: string;
  savings: string;
  status: DealOrderStatus;
  statusLabel: string;
  deliveryAddress: DealDeliveryAddress | null;
  orderedAt: string;
  confirmedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  canCancel: boolean;
  canEditQuantity: boolean;
  canRate: boolean;
  canReportIssue: boolean;
  rating: DealOrderRating | null;
  /** Manager views only. */
  buyer?: DealBuyer;
}

export interface DealCardData {
  id: number;
  title: string;
  description: string;
  images: string[];
  thumbnail: string | null;
  unit: DealUnit | string;
  customUnit: string | null;
  unitLabel: string;
  marketPrice: string;
  dealPrice: string;
  discountPercent: number;
  minGoal: number;
  maxUnits: number;
  orderedUnits: number;
  remainingUnits: number;
  progressPercent: number;
  buyerCount: number;
  /** Like / comment interaction on the card (same behaviour as Post / Poll / Event cards). */
  likeCount: number;
  isLiked: boolean;
  commentCount: number;
  orderDeadlineDate: string;
  orderCutoffAt: string;
  estimatedDeliveryDate: string;
  originalDeliveryDate: string;
  deliveryExtensionCount: number;
  status: DealStatus;
  statusLabel: string;
  flags: DealFlags;
  trust: DealTrust;
  society: { id: number | string; name: string };
  creator: DealCreator;
  isOwner: boolean;
  viewer: DealViewer;
  myOrder: DealOrder | null;
  permissions: DealPermissions;
  shareUrl: string;
  createdAt: string;
  /** Admin lists only. */
  reportCount?: number;
}

export interface DealExtension {
  previousDate: string;
  newDate: string;
  reason: string;
  actorName: string;
  createdAt: string;
}

export interface DealCancellation {
  reason: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
}

export interface DealDetailData extends DealCardData {
  cancellation: DealCancellation | null;
  confirmedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  extensions: DealExtension[];
  ratingsSummary: DealRating | null;
  reportCount?: number;
}

export interface DealConfigLimits {
  titleMax: number;
  descMax: number;
  minGoalMax: number;
  maxUnitsMax: number;
  images: number;
}

export interface DealConfig {
  units: string[];
  limits: DealConfigLimits;
  creationNote: string;
  mandatoryTrust: string[];
  optionalTrust: string[];
  now: string;
  /** Server's IST calendar date (YYYY-MM-DD). */
  today: string;
}

export interface DealFlagsResponse {
  hasCreatedDeals: boolean;
  hasPlacedOrders: boolean;
  createdCount: number;
  orderCount: number;
}

// ---- Paged responses ----------------------------------------------------------------------------

export interface PagedResponse<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface DealListResponse extends PagedResponse<DealCardData> {
  hasPast: boolean;
}

export type DealCounts = Partial<Record<string, number>>;

export interface MyDealsResponse extends PagedResponse<DealCardData> {
  counts: DealCounts;
}

export interface MyOrderItem {
  order: DealOrder;
  deal: DealCardData;
}

export interface MyOrdersResponse extends PagedResponse<MyOrderItem> {
  counts: DealCounts;
}

export interface ManageOrdersResponse extends PagedResponse<DealOrder> {
  counts: DealCounts;
}

export interface DealManageSummary {
  totalBuyers: number;
  orderedUnits: number;
  minGoal: number;
  maxUnits: number;
  remainingUnits: number;
  expectedRevenue: string;
  confirmedOrders: number;
  deliveredOrders: number;
  pendingDeliveries: number;
  cancelledOrders: number;
  issueOrders: number;
  deliveryProgressPercent: number;
  deal: { status: DealStatus; estimatedDeliveryDate: string; [k: string]: unknown };
}

export interface DealHistoryEntry {
  id: number;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  actorName: string | null;
  actorRole: string | null;
  reason: string | null;
  createdAt: string;
}

export interface DealRatingEntry {
  stars: number;
  feedback: string | null;
  buyerName: string;
  createdAt: string;
}

export interface DealRatingsResponse {
  items: DealRatingEntry[];
  summary: DealRating | null;
  page?: number;
  limit?: number;
  total?: number;
  hasMore?: boolean;
}

export interface DealImageUpload {
  key: string;
  url: string;
}

// ---- Request payloads ---------------------------------------------------------------------------

export interface CreateDealPayload {
  title: string;
  description: string;
  marketPrice: string;
  dealPrice: string;
  unit: string;
  customUnit?: string;
  images: string[];
  minGoal: number;
  maxUnits: number;
  orderDeadlineDate: string;
  estimatedDeliveryDate: string;
  trust: { moneyBackGuarantee: boolean; openBoxDelivery: boolean; freeSamples: boolean };
  societyId?: number;
  clientRequestId: string;
}

export interface PlaceOrderResponse {
  order: DealOrder;
  deal: DealCardData;
}

// ---- Notification payload -----------------------------------------------------------------------

export type DealNotificationScreen = "detail" | "manage" | "my-orders";

export interface DealNotificationData {
  type: string;
  entityType: "deal";
  entityId: string;
  orderId?: string;
  screen: DealNotificationScreen;
}

// ---- Normalized API error -----------------------------------------------------------------------

export type DealErrorCode =
  | "VALIDATION"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DEAL_CLOSED"
  | "DEADLINE_PASSED"
  | "INSUFFICIENT_STOCK"
  | "SELF_ORDER"
  | "NO_DELIVERY_ADDRESS"
  | "NOT_ELIGIBLE"
  | "INVALID_TRANSITION"
  | "LOCKED_FIELD"
  | "ALREADY_EXISTS"
  | "LOCK_TIMEOUT";
