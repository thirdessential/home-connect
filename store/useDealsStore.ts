// Store for the Wholesale Deals module (API: home-connect-server/docs/wholesale-deals-api.md).
//
// Design rules:
//  - The server is the only source of stock/price/status truth. Stock is NEVER allocated
//    optimistically; local state only changes from a successful response.
//  - Refresh is targeted: a mutation patches the one deal/order it returned everywhere it is shown
//    (lists + details) and marks the affected lists `stale`; screens re-fetch a stale list silently on
//    focus. Background refreshes never raise loaders (`silent` mode).
//  - Mutations run through an in-flight guard keyed per action, so a double tap sends one request.
//  - Profile flags (My Deals / My Orders rows) are sticky-TRUE and persisted per user (lib/dealFlags).

import { dealsApi } from "@/lib/dealsApi";
import { dealErrorMessage, parseDealError } from "@/lib/dealErrors";
import {
  EMPTY_DEAL_FLAGS,
  loadStoredDealFlags,
  mergeDealFlags,
  saveDealFlags,
  withCreatedDeal,
  withPlacedOrder,
  type DealProfileFlags,
} from "@/lib/dealFlags";
import { createInFlightGuard } from "@/lib/inFlightGuard";
import { zustandStorage } from "@/lib/storage";
import type {
  CreateDealPayload,
  DealCardData,
  DealConfig,
  DealCounts,
  DealDetailData,
  DealManageSummary,
  DealOrder,
  MyOrderItem,
  PlaceOrderResponse,
} from "@/types/deals";
import { create } from "zustand";

export const DEAL_PAGE_SIZE = 10;

export type LoadMode = "initial" | "refresh" | "silent" | "more";

export type PagedList<T = unknown> = {
  items: T[];
  page: number;
  hasMore: boolean;
  total: number;
  /** "loading" only while there is nothing to show yet; background refreshes never use it. */
  status: "idle" | "loading" | "ready" | "error";
  refreshing: boolean;
  loadingMore: boolean;
  error: string | null;
  /** Set by a mutation; the owning screen re-fetches page 1 silently, then clears it. */
  stale: boolean;
  loadedAt: number;
};

const emptyList = (): PagedList => ({
  items: [],
  page: 0,
  hasMore: false,
  total: 0,
  status: "idle",
  refreshing: false,
  loadingMore: false,
  error: null,
  stale: false,
  loadedAt: 0,
});

export const EMPTY_LIST: PagedList = Object.freeze(emptyList()) as PagedList;

type DetailMeta = { loading: boolean; error: string | null; notFound: boolean };
const EMPTY_DETAIL_META: DetailMeta = { loading: false, error: null, notFound: false };

type PageResult = { items: unknown[]; hasMore: boolean; total: number; page?: number };

export const homeKey = (tab: "active" | "past", q: string) => `home:${tab}:${q.trim().toLowerCase()}`;
export const myDealsKey = (status: string) => `my:${status}`;
export const myOrdersKey = (status: string) => `orders:${status}`;
export const manageKey = (dealId: number | string, status: string, q: string) => `manage:${dealId}:${status}:${q.trim().toLowerCase()}`;

const guard = createInFlightGuard();
// Latest request per list key; a slower, older response is dropped instead of overwriting newer data.
const listSeq = new Map<string, number>();

type State = {
  lists: Record<string, PagedList>;
  hasPast: boolean;
  myDealCounts: DealCounts;
  myOrderCounts: DealCounts;
  manageCounts: Record<string, DealCounts>;
  manageSummary: Record<string, DealManageSummary>;
  details: Record<string, DealDetailData>;
  detailMeta: Record<string, DetailMeta>;
  flags: DealProfileFlags;
  flagsUserId: string | null;
  config: DealConfig | null;
};

type Actions = {
  // lists
  loadHome: (tab: "active" | "past", q: string, mode: LoadMode) => Promise<void>;
  loadMyDeals: (status: string, mode: LoadMode) => Promise<void>;
  loadMyOrders: (status: string, mode: LoadMode) => Promise<void>;
  loadManageOrders: (dealId: number | string, status: string, q: string, mode: LoadMode) => Promise<void>;
  /** Marks lists stale (screens refetch silently on focus). `all` also covers manage lists. */
  invalidate: (scope: "home" | "my" | "orders" | "manage" | "all", dealId?: number | string) => void;
  clearStale: (key: string) => void;

  // deal
  loadDeal: (id: number | string, opts?: { silent?: boolean }) => Promise<DealDetailData | null>;
  loadManageSummary: (id: number | string) => Promise<DealManageSummary | null>;
  /** Patches one deal (server-returned) everywhere it is displayed. */
  patchDeal: (deal: Partial<DealCardData> & { id: number }) => void;
  /** Optimistic like / unlike that reconciles with the server count; rapid taps collapse into the latest intent. Rejects (after rollback) on failure. */
  toggleLike: (deal: Pick<DealCardData, "id" | "isLiked" | "likeCount">) => Promise<void>;
  /** Applies a server comment count everywhere the deal is shown. */
  setCommentCount: (id: number, count: number) => void;
  loadConfig: () => Promise<DealConfig | null>;

  // creator
  createDeal: (payload: CreateDealPayload) => Promise<DealDetailData | undefined>;
  editDeal: (id: number | string, body: { description?: string; images?: string[] }) => Promise<void>;
  cancelDeal: (id: number | string, reason: string) => Promise<void>;

  // buyer
  placeOrder: (dealId: number | string, quantity: number) => Promise<PlaceOrderResponse | undefined>;
  cancelMyOrder: (dealId: number | string, reason: string) => Promise<void>;
  rateOrder: (dealId: number | string, orderId: number, rating: number, feedback?: string) => Promise<void>;
  reportDeliveryIssue: (dealId: number | string, reason: string) => Promise<void>;

  // manage (every one ends with a targeted refresh of that deal + summary + its participant lists)
  runManage: (dealId: number | string, key: string, call: () => Promise<unknown>) => Promise<boolean>;

  // flags
  hydrateFlags: (userId: string) => Promise<void>;
  refreshFlags: () => Promise<void>;

  /** Society switch: drop society-scoped data but keep profile flags. */
  clearSocietyData: () => void;
  /** Sign-out: everything (the persisted per-user flags stay on disk, keyed by user). */
  clear: () => void;
};

const likeState = new Map<number, { want: boolean; count: number; before: { isLiked: boolean; likeCount: number }; inflight: boolean }>();

const patchCard = <T extends Partial<DealCardData> & { id: number }>(item: T, patch: Partial<DealCardData> & { id: number }): T =>
  item.id === patch.id ? { ...item, ...patch } : item;

const mergeById = <T>(current: T[], incoming: T[], idOf: (x: T) => string | number): T[] => {
  const seen = new Set(current.map(idOf));
  return [...current, ...incoming.filter((x) => !seen.has(idOf(x)))];
};

const dealIdOf = (x: unknown) => (x as DealCardData).id;
const orderItemIdOf = (x: unknown) => (x as MyOrderItem).order.id;
const orderIdOf = (x: unknown) => (x as DealOrder).id;

export const useDealsStore = create<State & Actions>((set, get) => {
  /** One engine for every paged list. */
  async function load(
    key: string,
    mode: LoadMode,
    idOf: (x: unknown) => string | number,
    fetcher: (page: number) => Promise<PageResult & { extra?: () => void }>,
  ) {
    const current = get().lists[key] ?? emptyList();
    if (mode === "more" && (!current.hasMore || current.loadingMore || current.refreshing || current.status === "loading")) return;
    const page = mode === "more" ? current.page + 1 : 1;
    const seq = (listSeq.get(key) ?? 0) + 1;
    listSeq.set(key, seq);
    const hadItems = current.items.length > 0;

    set((s) => ({
      lists: {
        ...s.lists,
        [key]: {
          ...current,
          status: current.status === "idle" || (!hadItems && mode !== "silent") ? "loading" : current.status,
          refreshing: mode === "refresh" ? true : current.refreshing,
          loadingMore: mode === "more",
          error: mode === "silent" ? current.error : null,
        },
      },
    }));

    try {
      const res = await fetcher(page);
      if (listSeq.get(key) !== seq) return;
      res.extra?.();
      set((s) => {
        const prev = s.lists[key] ?? emptyList();
        const items = mode === "more" ? mergeById(prev.items, res.items, idOf) : res.items;
        return {
          lists: {
            ...s.lists,
            [key]: {
              items,
              page: res.page ?? page,
              hasMore: !!res.hasMore,
              total: Number(res.total ?? items.length),
              status: "ready",
              refreshing: false,
              loadingMore: false,
              error: null,
              stale: false,
              loadedAt: Date.now(),
            },
          },
        };
      });
    } catch (e) {
      if (listSeq.get(key) !== seq) return;
      const message = dealErrorMessage(e, "Couldn't load deals");
      set((s) => {
        const prev = s.lists[key] ?? emptyList();
        return {
          lists: {
            ...s.lists,
            [key]: {
              ...prev,
              // A failed refresh keeps what is on screen (and never retries in a loop: `stale` is cleared).
              status: prev.items.length ? "ready" : "error",
              refreshing: false,
              loadingMore: false,
              stale: false,
              error: mode === "silent" ? prev.error : message,
            },
          },
        };
      });
    }
  }

  async function persistFlags() {
    const { flagsUserId, flags } = get();
    if (flagsUserId) await saveDealFlags(zustandStorage, flagsUserId, flags);
  }

  const refreshAfterMutation = async (id: number | string) => {
    // Targeted: this deal, its summary, and (via `stale`) the lists it appears in.
    get().invalidate("manage", id);
    await Promise.allSettled([get().loadDeal(id, { silent: true }), get().loadManageSummary(id)]);
  };

  return {
    lists: {},
    hasPast: false,
    myDealCounts: {},
    myOrderCounts: {},
    manageCounts: {},
    manageSummary: {},
    details: {},
    detailMeta: {},
    flags: EMPTY_DEAL_FLAGS,
    flagsUserId: null,
    config: null,

    // ---- lists -------------------------------------------------------------------------------------
    loadHome: (tab, q, mode) =>
      load(homeKey(tab, q), mode, dealIdOf, async (page) => {
        const r = await dealsApi.listDeals({ tab, q, page, limit: DEAL_PAGE_SIZE });
        return {
          items: r.items ?? [],
          hasMore: r.hasMore,
          total: r.total,
          page: r.page,
          extra: () => {
            // `hasPast` describes the society, not the search text; trust any successful answer for the unfiltered list.
            if (!q.trim() && typeof r.hasPast === "boolean") set({ hasPast: r.hasPast });
          },
        };
      }),

    loadMyDeals: (status, mode) =>
      load(myDealsKey(status), mode, dealIdOf, async (page) => {
        const r = await dealsApi.getMyDeals({ status, page, limit: DEAL_PAGE_SIZE });
        return { items: r.items ?? [], hasMore: r.hasMore, total: r.total, page: r.page, extra: () => set({ myDealCounts: r.counts ?? {} }) };
      }),

    loadMyOrders: (status, mode) =>
      load(myOrdersKey(status), mode, orderItemIdOf, async (page) => {
        const r = await dealsApi.getMyOrders({ status, page, limit: DEAL_PAGE_SIZE });
        return { items: r.items ?? [], hasMore: r.hasMore, total: r.total, page: r.page, extra: () => set({ myOrderCounts: r.counts ?? {} }) };
      }),

    loadManageOrders: (dealId, status, q, mode) =>
      load(manageKey(dealId, status, q), mode, orderIdOf, async (page) => {
        const r = await dealsApi.getManageOrders(dealId, { status, q, page, limit: DEAL_PAGE_SIZE });
        return {
          items: r.items ?? [],
          hasMore: r.hasMore,
          total: r.total,
          page: r.page,
          extra: () => set((s) => ({ manageCounts: { ...s.manageCounts, [String(dealId)]: r.counts ?? {} } })),
        };
      }),

    invalidate: (scope, dealId) =>
      set((s) => {
        const lists: Record<string, PagedList> = {};
        for (const [key, list] of Object.entries(s.lists)) {
          const hit =
            scope === "all" ||
            (scope === "home" && key.startsWith("home:")) ||
            (scope === "my" && key.startsWith("my:")) ||
            (scope === "orders" && key.startsWith("orders:")) ||
            (scope === "manage" && key.startsWith(`manage:${dealId ?? ""}:`));
          lists[key] = hit && list.status !== "idle" ? { ...list, stale: true } : list;
        }
        return { lists };
      }),

    clearStale: (key) =>
      set((s) => (s.lists[key]?.stale ? { lists: { ...s.lists, [key]: { ...s.lists[key], stale: false } } } : {})),

    // ---- deal ----------------------------------------------------------------------------------------
    loadDeal: async (id, opts) => {
      const k = String(id);
      const result = await guard.run(`detail:${k}`, async () => {
        const prevMeta = get().detailMeta[k] ?? EMPTY_DETAIL_META;
        if (!opts?.silent) set((s) => ({ detailMeta: { ...s.detailMeta, [k]: { ...prevMeta, loading: true, error: null, notFound: false } } }));
        try {
          const deal = await dealsApi.getDeal(id);
          set((s) => ({ details: { ...s.details, [k]: deal }, detailMeta: { ...s.detailMeta, [k]: EMPTY_DETAIL_META } }));
          get().patchDeal(deal);
          return deal;
        } catch (e) {
          const err = parseDealError(e);
          // A silent re-sync that fails keeps the deal on screen; only an explicit load reports the error.
          if (!opts?.silent || err.status === 404 || err.status === 403) {
            set((s) => ({
              detailMeta: {
                ...s.detailMeta,
                [k]: { loading: false, error: dealErrorMessage(e, "Couldn't load this deal"), notFound: err.status === 404 || err.status === 403 },
              },
            }));
          } else {
            set((s) => ({ detailMeta: { ...s.detailMeta, [k]: { ...(s.detailMeta[k] ?? EMPTY_DETAIL_META), loading: false } } }));
          }
          return null;
        }
      });
      return result ?? get().details[k] ?? null;
    },

    loadManageSummary: async (id) => {
      try {
        const summary = await dealsApi.getManageSummary(id);
        set((s) => ({ manageSummary: { ...s.manageSummary, [String(id)]: summary } }));
        return summary;
      } catch {
        return get().manageSummary[String(id)] ?? null;
      }
    },

    toggleLike: async (deal) => {
      const id = deal.id;
      const cur = likeState.get(id);
      // Flip from the latest known state (a tap may land while an earlier one is still in flight).
      const base = cur ? { isLiked: cur.want, likeCount: cur.count } : { isLiked: !!deal.isLiked, likeCount: Number(deal.likeCount) || 0 };
      const want = !base.isLiked;
      const count = Math.max(0, base.likeCount + (want ? 1 : -1));
      const before = cur?.before ?? { isLiked: !!deal.isLiked, likeCount: Number(deal.likeCount) || 0 };
      likeState.set(id, { want, count, before, inflight: cur?.inflight ?? false });
      get().patchDeal({ id, isLiked: want, likeCount: count });
      if (cur?.inflight) return; // the running request loop will pick up the new intent
      const st = likeState.get(id)!;
      st.inflight = true;
      try {
        let sent: boolean;
        let res: { liked: boolean; likeCount: number } | undefined;
        do {
          sent = st.want;
          res = await dealsApi.setLike(id, sent);
        } while (st.want !== sent);
        likeState.delete(id);
        get().patchDeal({ id, isLiked: res.liked, likeCount: res.likeCount });
      } catch (e) {
        const back = st.before;
        likeState.delete(id);
        get().patchDeal({ id, ...back });
        throw e;
      }
    },
    setCommentCount: (id, count) => get().patchDeal({ id, commentCount: Math.max(0, count) }),

    patchDeal: (deal) =>
      set((s) => {
        const lists: Record<string, PagedList> = {};
        for (const [key, list] of Object.entries(s.lists)) {
          if (key.startsWith("orders:")) {
            lists[key] = {
              ...list,
              items: (list.items as MyOrderItem[]).map((it) => (it.deal.id === deal.id ? { ...it, deal: { ...it.deal, ...deal } } : it)),
            };
          } else if (key.startsWith("manage:")) {
            lists[key] = list;
          } else {
            lists[key] = { ...list, items: (list.items as DealCardData[]).map((it) => patchCard(it, deal)) };
          }
        }
        const k = String(deal.id);
        const detail = s.details[k];
        return { lists, ...(detail ? { details: { ...s.details, [k]: { ...detail, ...deal } } } : {}) };
      }),

    loadConfig: async () => {
      if (get().config) return get().config;
      try {
        const config = await dealsApi.getConfig();
        set({ config });
        return config;
      } catch {
        return null;
      }
    },

    // ---- creator -------------------------------------------------------------------------------------
    createDeal: (payload) =>
      guard.run("create-deal", async () => {
        const deal = await dealsApi.createDeal(payload);
        set((s) => ({ details: { ...s.details, [String(deal.id)]: deal } }));
        get().invalidate("home");
        get().invalidate("my");
        set((s) => ({ flags: withCreatedDeal(s.flags) }));
        void persistFlags();
        void get().refreshFlags();
        return deal;
      }),

    editDeal: async (id, body) => {
      await guard.run(`edit:${id}`, async () => {
        await dealsApi.editDeal(id, body);
        await get().loadDeal(id, { silent: true });
        get().invalidate("home");
        get().invalidate("my");
      });
    },

    cancelDeal: async (id, reason) => {
      await guard.run(`cancel-deal:${id}`, async () => {
        await dealsApi.cancelDeal(id, reason);
        await get().loadDeal(id, { silent: true });
        get().invalidate("home");
        get().invalidate("my");
        get().invalidate("orders");
        get().invalidate("manage", id);
        void get().refreshFlags();
      });
    },

    // ---- buyer ---------------------------------------------------------------------------------------
    placeOrder: (dealId, quantity) =>
      guard.run(`order:${dealId}`, async () => {
        try {
          const res = await dealsApi.placeOrder(dealId, quantity);
          // Server response is authoritative (stock, totals, order); nothing was allocated before this point.
          const k = String(dealId);
          if (res.deal) get().patchDeal({ ...res.deal, myOrder: res.order });
          set((s) => ({
            details: s.details[k] ? { ...s.details, [k]: { ...s.details[k], ...(res.deal ?? {}), myOrder: res.order } } : s.details,
            flags: withPlacedOrder(s.flags),
          }));
          void persistFlags();
          get().invalidate("orders");
          get().invalidate("my");
          void get().loadDeal(dealId, { silent: true });
          void get().refreshFlags();
          return res;
        } catch (e) {
          // Stock (or window) changed under the buyer: re-read the deal so the sheet shows real numbers.
          if (parseDealError(e).errorCode) void get().loadDeal(dealId, { silent: true });
          throw e;
        }
      }),

    cancelMyOrder: async (dealId, reason) => {
      await guard.run(`cancel-order:${dealId}`, async () => {
        const res = await dealsApi.cancelMyOrder(dealId, reason);
        if (res?.deal) get().patchDeal({ ...res.deal, myOrder: res.order ?? null });
        await get().loadDeal(dealId, { silent: true });
        get().invalidate("orders");
        get().invalidate("home");
        void get().refreshFlags();
      });
    },

    rateOrder: async (dealId, orderId, rating, feedback) => {
      await guard.run(`rate:${orderId}`, async () => {
        await dealsApi.rateOrder(dealId, orderId, rating, feedback?.trim() || undefined);
        await get().loadDeal(dealId, { silent: true });
        get().invalidate("orders");
      });
    },

    reportDeliveryIssue: async (dealId, reason) => {
      await guard.run(`issue:${dealId}`, async () => {
        await dealsApi.reportDeliveryIssue(dealId, reason);
        await get().loadDeal(dealId, { silent: true });
        get().invalidate("orders");
      });
    },

    // ---- manage ----------------------------------------------------------------------------------------
    runManage: async (dealId, key, call) => {
      const r = await guard.run(`manage:${dealId}:${key}`, async () => {
        await call();
        await refreshAfterMutation(dealId);
        get().invalidate("home");
        get().invalidate("my");
        return true;
      });
      return r === true;
    },

    // ---- flags -----------------------------------------------------------------------------------------
    hydrateFlags: async (userId) => {
      if (get().flagsUserId !== userId) set({ flags: EMPTY_DEAL_FLAGS, flagsUserId: userId });
      const stored = await loadStoredDealFlags(zustandStorage, userId);
      if (stored && get().flagsUserId === userId) set((s) => ({ flags: mergeDealFlags(s.flags, stored) }));
    },

    refreshFlags: async () => {
      const userId = get().flagsUserId;
      if (!userId) return;
      await guard.run("flags", async () => {
        try {
          const res = await dealsApi.getFlags();
          if (get().flagsUserId !== userId) return;
          set((s) => ({ flags: mergeDealFlags(s.flags, res) }));
          await persistFlags();
        } catch {
          // Never hide a row because of a failed or slow request: the last known flags stay.
        }
      });
    },

    clearSocietyData: () => {
      listSeq.clear();
      set({ lists: {}, hasPast: false, myDealCounts: {}, myOrderCounts: {}, manageCounts: {}, manageSummary: {}, details: {}, detailMeta: {}, config: null });
    },

    clear: () => {
      listSeq.clear();
      set({
        lists: {},
        hasPast: false,
        myDealCounts: {},
        myOrderCounts: {},
        manageCounts: {},
        manageSummary: {},
        details: {},
        detailMeta: {},
        flags: EMPTY_DEAL_FLAGS,
        flagsUserId: null,
        config: null,
      });
    },
  };
});

// ---- Selectors ----------------------------------------------------------------------------------------

export const selectList = <T,>(key: string) => (s: State): PagedList<T> => (s.lists[key] ?? EMPTY_LIST) as PagedList<T>;
export const selectDeal = (id: string | undefined) => (s: State): DealDetailData | null => (id ? s.details[id] ?? null : null);
export const selectDetailMeta = (id: string | undefined) => (s: State): DetailMeta => (id ? s.detailMeta[id] ?? EMPTY_DETAIL_META : EMPTY_DETAIL_META);
