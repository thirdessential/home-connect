// Typed client for the Wholesale Deals API (home-connect-server/docs/wholesale-deals-api.md).
// Everything goes through lib/httpMethods (bearer token, 401 refresh, offline/timeout handling) —
// no URLs are hardcoded here. Success bodies are `{ success, code, message?, data }`; `data` is unwrapped.

import { buildQuery } from "@/lib/dealQuery";
import { Delete, Get, Patch, Post } from "@/lib/httpMethods";
import { fileNameFromUri, inferMimeType } from "@/lib/imageValidation";
import type { HomeFeedComment } from "@/types/homeFeed.type";
import type {
  CreateDealPayload,
  DealCardData,
  DealConfig,
  DealDetailData,
  DealFlagsResponse,
  DealHistoryEntry,
  DealImageUpload,
  DealListResponse,
  DealManageSummary,
  DealOrder,
  DealRatingsResponse,
  ManageOrdersResponse,
  MyDealsResponse,
  MyOrderItem,
  MyOrdersResponse,
  PlaceOrderResponse,
} from "@/types/deals";

type Envelope<T> = { success?: boolean; code?: unknown; message?: string; data?: T };

function unwrap<T>(res: Envelope<T> | T | null | undefined): T {
  if (res && typeof res === "object" && "data" in (res as Envelope<T>)) return (res as Envelope<T>).data as T;
  return res as T;
}

const base = "/api/deals";
const dealPath = (id: number | string) => `${base}/${encodeURIComponent(String(id))}`;

export type PageParams = { page?: number; limit?: number };

export const dealsApi = {
  // ---- Likes & comments ----------------------------------------------------------------------------
  setLike: async (id: number | string, liked: boolean): Promise<{ liked: boolean; likeCount: number }> =>
    unwrap(await Patch<Envelope<{ liked: boolean; likeCount: number }>>(`${dealPath(id)}/like`, { liked })),
  listComments: async (id: number | string): Promise<HomeFeedComment[]> =>
    unwrap(await Get<Envelope<{ items: HomeFeedComment[] }>>(`${dealPath(id)}/comments`))?.items ?? [],
  addComment: async (id: number | string, text: string, parentCommentId?: string): Promise<{ comment: HomeFeedComment; commentCount: number }> =>
    unwrap(await Post<Envelope<{ comment: HomeFeedComment; commentCount: number }>>(`${dealPath(id)}/comments`, { text, ...(parentCommentId ? { parentCommentId } : {}) })),
  deleteComment: async (id: number | string, commentId: string): Promise<{ commentCount: number }> =>
    unwrap(await Delete<Envelope<{ commentCount: number }>>(`${dealPath(id)}/comments/${encodeURIComponent(commentId)}`)),

  // ---- Config / images / create ------------------------------------------------------------------
  getConfig: async (): Promise<DealConfig> => unwrap(await Get<Envelope<DealConfig>>(`${base}/config`)),

  /** Staff only (admin: own societies, super admin: all): societies to publish a deal into. Uses the existing admin list. */
  listStaffSocieties: async (): Promise<{ id: number; name: string; city: string | null }[]> => {
    const data = unwrap(await Get<Envelope<{ items?: { id: number; name: string; city?: string | null }[] }>>(`/api/admin/societies${buildQuery({ limit: 100, status: "ACTIVE" })}`));
    return (data?.items ?? []).filter((s) => Number.isInteger(Number(s.id)) && !!s.name).map((s) => ({ id: Number(s.id), name: s.name, city: s.city ?? null }));
  },

  /** Multipart field `dealimage` (<= 5 files). Returns the keys to send in create/edit `images`. */
  uploadImages: async (uris: string[], opts: { societyId?: string | null; signal?: AbortSignal } = {}): Promise<DealImageUpload[]> => {
    if (!uris.length) return [];
    const form = new FormData();
    uris.forEach((uri) => {
      form.append("dealimage", { uri, name: fileNameFromUri(uri, "deal.jpg"), type: inferMimeType(uri) } as unknown as Blob);
    });
    if (opts.societyId) form.append("societyId", String(opts.societyId));
    const res = unwrap(await Post<Envelope<{ images: DealImageUpload[] }>>(`${base}/images`, form, { timeoutMs: 90_000, signal: opts.signal }));
    return res?.images ?? [];
  },

  createDeal: async (payload: CreateDealPayload): Promise<DealDetailData> =>
    unwrap(await Post<Envelope<DealDetailData>>(base, payload, { timeoutMs: 45_000 })),

  // ---- Lists -------------------------------------------------------------------------------------
  listDeals: async (p: { tab: "active" | "past"; q?: string; societyId?: string } & PageParams): Promise<DealListResponse> =>
    unwrap(await Get<Envelope<DealListResponse>>(`${base}${buildQuery({ tab: p.tab, q: p.q?.trim(), page: p.page, limit: p.limit, societyId: p.societyId })}`)),

  getFlags: async (): Promise<DealFlagsResponse> => unwrap(await Get<Envelope<DealFlagsResponse>>(`${base}/me/flags`)),

  getMyDeals: async (p: { status?: string } & PageParams): Promise<MyDealsResponse> =>
    unwrap(await Get<Envelope<MyDealsResponse>>(`${base}/my${buildQuery({ status: p.status, page: p.page, limit: p.limit })}`)),

  getMyOrders: async (p: { status?: string } & PageParams): Promise<MyOrdersResponse> =>
    unwrap(await Get<Envelope<MyOrdersResponse>>(`${base}/my-orders${buildQuery({ status: p.status, page: p.page, limit: p.limit })}`)),

  /** One of MY orders (ownership enforced server-side: anyone else's id is a 404) with its deal card. */
  getMyOrderById: async (orderId: number | string): Promise<MyOrderItem> =>
    unwrap(await Get<Envelope<MyOrderItem>>(`${base}/my-orders/${encodeURIComponent(String(orderId))}`)),

  // ---- Deal ----------------------------------------------------------------------------------------
  getDeal: async (id: number | string): Promise<DealDetailData> => unwrap(await Get<Envelope<DealDetailData>>(dealPath(id))),

  /** Owner only: only `description` and `images` may be sent (anything else -> 400 LOCKED_FIELD). */
  editDeal: async (id: number | string, body: { description?: string; images?: string[] }): Promise<DealDetailData | null> =>
    unwrap(await Patch<Envelope<DealDetailData>>(dealPath(id), body)) ?? null,

  cancelDeal: async (id: number | string, reason: string): Promise<unknown> => unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/cancel`, { reason })),

  // ---- Buyer ---------------------------------------------------------------------------------------
  placeOrder: async (id: number | string, quantity: number): Promise<PlaceOrderResponse> =>
    unwrap(await Post<Envelope<PlaceOrderResponse>>(`${dealPath(id)}/orders`, { quantity })),

  getMyOrder: async (id: number | string): Promise<DealOrder | null> => {
    const data = unwrap(await Get<Envelope<{ order: DealOrder | null } | null>>(`${dealPath(id)}/orders/me`));
    return data?.order ?? null;
  },

  cancelMyOrder: async (id: number | string, reason: string): Promise<{ order: DealOrder; deal: DealCardData }> =>
    unwrap(await Post<Envelope<{ order: DealOrder; deal: DealCardData }>>(`${dealPath(id)}/orders/me/cancel`, { reason })),

  rateOrder: async (dealId: number | string, orderId: number | string, rating: number, feedback?: string): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(dealId)}/orders/${encodeURIComponent(String(orderId))}/rating`, { rating, ...(feedback ? { feedback } : {}) })),

  reportDeliveryIssue: async (id: number | string, reason: string): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/orders/me/issue`, { reason })),

  // ---- Creator / manage -------------------------------------------------------------------------------
  getManageSummary: async (id: number | string): Promise<DealManageSummary> =>
    unwrap(await Get<Envelope<DealManageSummary>>(`${dealPath(id)}/manage/summary`)),

  getManageOrders: async (id: number | string, p: { status?: string; q?: string } & PageParams): Promise<ManageOrdersResponse> =>
    unwrap(await Get<Envelope<ManageOrdersResponse>>(`${dealPath(id)}/manage/orders${buildQuery({ status: p.status, q: p.q?.trim(), page: p.page, limit: p.limit })}`)),

  cancelParticipantOrder: async (id: number | string, orderId: number | string, reason?: string): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/manage/orders/${encodeURIComponent(String(orderId))}/cancel`, reason ? { reason } : {})),

  markPreparing: async (id: number | string): Promise<unknown> => unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/manage/preparing`, {})),

  markOutForDelivery: async (id: number | string): Promise<unknown> => unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/manage/out-for-delivery`, {})),

  markDelivered: async (id: number | string, orderId: number | string): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/manage/orders/${encodeURIComponent(String(orderId))}/delivered`, {})),

  /** Bulk delivery: only the selected, eligible orders (explicit confirmation flag is mandatory). */
  bulkDeliver: async (id: number | string, orderIds: number[]): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/manage/orders/deliver`, { orderIds, confirm: true })),

  markRefused: async (id: number | string, orderId: number | string, reason: string): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/manage/orders/${encodeURIComponent(String(orderId))}/refused`, { reason })),

  broadcast: async (id: number | string, body: { message: string; title?: string }): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/broadcast`, body)),

  extendDelivery: async (id: number | string, body: { newDate: string; reason: string }): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/extend-delivery`, body)),

  notifyPending: async (id: number | string, message?: string): Promise<unknown> =>
    unwrap(await Post<Envelope<unknown>>(`${dealPath(id)}/notify-pending`, message ? { message } : {})),

  getHistory: async (id: number | string): Promise<DealHistoryEntry[]> => {
    const data = unwrap(await Get<Envelope<DealHistoryEntry[] | { items: DealHistoryEntry[] }>>(`${dealPath(id)}/history`));
    return Array.isArray(data) ? data : data?.items ?? [];
  },

  getRatings: async (id: number | string, p: PageParams = {}): Promise<DealRatingsResponse> =>
    unwrap(await Get<Envelope<DealRatingsResponse>>(`${dealPath(id)}/ratings${buildQuery({ page: p.page, limit: p.limit })}`)),
};
