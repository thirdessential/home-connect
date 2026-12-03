// One controller for every deal action surface (Deals Home cards, My Deals, My Orders, Deal Details):
// the three-dots menu, order sheet, share sheet, report, cancel participation / deal, rate seller,
// delivery-issue report, broadcast and delivery extension. Screens call the returned helpers and render
// `element` once; behaviour is identical everywhere and the server's permissions decide what is offered.

import CommentsSheet from "@/components/home/CommentsSheet";
import { dealErrorMessage } from "@/lib/dealErrors";
import type { HomeFeedComment } from "@/types/homeFeed.type";
import { BroadcastModal, DealMenuSheet, ExtendDeliveryModal, RateSellerModal, ReasonPrompt } from "@/components/deals/DealModals";
import OrderSheet from "@/components/deals/OrderSheet";
import { useToast } from "@/components/common/Toast";
import ReportModal from "@/components/modals/ReportModal";
import { dealRoutes } from "@/lib/dealRoutes";
import { dealsApi } from "@/lib/dealsApi";
import { shareDeal } from "@/lib/dealShare";
import { dealMenuItems, isActiveOrder, type DealMenuAction, type DealMenuItem } from "@/lib/dealUi";
import { useDealsStore } from "@/store/useDealsStore";
import type { DealCardData, DealOrder } from "@/types/deals";
import { router } from "expo-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";

type Reason = { kind: "cancelDeal" | "cancelOrder" | "issue"; deal: DealCardData };

export type DealActions = {
  /** Opens the three-dots menu for a deal. */
  openMenu: (deal: DealCardData) => void;
  /** Opens the order sheet (place or edit the viewer's order). */
  startOrder: (deal: DealCardData) => void;
  openShare: (deal: DealCardData) => void;
  /** Optimistic like / unlike on the card (same behaviour as Post / Poll / Event cards). */
  toggleLike: (deal: DealCardData) => void;
  /** Opens the comment thread sheet for a deal. */
  openComments: (deal: DealCardData) => void;
  openDetails: (deal: Pick<DealCardData, "id">) => void;
  openManage: (deal: Pick<DealCardData, "id">) => void;
  /** Opens the viewer's order for that deal (Order Details); without an order it opens My Orders. */
  openMyOrder: (deal?: Pick<DealCardData, "myOrder">) => void;
  rate: (deal: DealCardData, order: DealOrder) => void;
  cancelParticipation: (deal: DealCardData) => void;
  reportIssue: (deal: DealCardData) => void;
  cancelDeal: (deal: DealCardData) => void;
  extendDelivery: (deal: DealCardData) => void;
  broadcast: (deal: DealCardData) => void;
  reportDeal: (deal: DealCardData) => void;
  element: ReactNode;
};

export function useDealActions(): DealActions {
  const { showToast } = useToast();

  const [menuDeal, setMenuDeal] = useState<DealCardData | null>(null);
  const [orderDeal, setOrderDeal] = useState<DealCardData | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<DealCardData | null>(null);
  const [reason, setReason] = useState<Reason | null>(null);
  const [rateTarget, setRateTarget] = useState<{ deal: DealCardData; order: DealOrder } | null>(null);
  const [broadcastTarget, setBroadcastTarget] = useState<DealCardData | null>(null);
  const [extendTarget, setExtendTarget] = useState<DealCardData | null>(null);
  const [commentsDealId, setCommentsDealId] = useState<number | null>(null);
  const [comments, setComments] = useState<HomeFeedComment[]>([]);

  // The order sheet shows live numbers: prefer the store copy (silently re-read after a stock conflict).
  const liveOrderDeal = useDealsStore((s) => (orderDeal ? s.details[String(orderDeal.id)] ?? null : null));
  const sheetDeal = liveOrderDeal ? { ...orderDeal!, ...liveOrderDeal } : orderDeal;

  const openDetails = useCallback((deal: Pick<DealCardData, "id">) => {
    router.push(dealRoutes.details(deal.id));
  }, []);
  const openManage = useCallback((deal: Pick<DealCardData, "id">) => {
    router.push(dealRoutes.manage(deal.id));
  }, []);
  const openMyOrder = useCallback((deal?: Pick<DealCardData, "myOrder">) => {
    router.push(deal?.myOrder?.id ? dealRoutes.orderDetails(deal.myOrder.id) : dealRoutes.myOrders);
  }, []);
  const toggleLike = useCallback(
    (deal: DealCardData) => {
      useDealsStore
        .getState()
        .toggleLike(deal)
        .catch((e) => showToast(dealErrorMessage(e, "Couldn't update your like. Please try again."), "error"));
    },
    [showToast],
  );
  const openComments = useCallback(
    (deal: DealCardData) => {
      setComments([]);
      setCommentsDealId(deal.id);
      dealsApi
        .listComments(deal.id)
        .then((items) => {
          setComments((cur) => (cur.length ? [...items, ...cur.filter((c) => !items.some((i) => i.id === c.id))] : items));
          useDealsStore.getState().setCommentCount(deal.id, items.length);
        })
        .catch((e) => showToast(dealErrorMessage(e, "Couldn't load comments."), "error"));
    },
    [showToast],
  );
  const submitComment = useCallback(async (text: string, parentCommentId?: string) => {
    const id = commentsDealId;
    if (id == null) return;
    try {
      const res = await dealsApi.addComment(id, text, parentCommentId);
      setComments((cur) => [...cur, res.comment]);
      useDealsStore.getState().setCommentCount(id, res.commentCount);
    } catch (e) {
      throw new Error(dealErrorMessage(e, "Couldn't post your comment. Please try again."));
    }
  }, [commentsDealId]);
  const deleteComment = useCallback(async (commentId: string) => {
    const id = commentsDealId;
    if (id == null) return;
    try {
      const res = await dealsApi.deleteComment(id, commentId);
      setComments((cur) => cur.filter((c) => c.id !== commentId && c.parentId !== commentId));
      useDealsStore.getState().setCommentCount(id, res.commentCount);
    } catch (e) {
      throw new Error(dealErrorMessage(e, "Couldn't delete the comment."));
    }
  }, [commentsDealId]);

  const startOrder = useCallback((deal: DealCardData) => {
    setOrderDeal(deal);
    setOrderOpen(true);
    // Re-read the deal as the sheet opens so stock/price shown are the server's current numbers.
    void useDealsStore.getState().loadDeal(deal.id, { silent: true });
  }, []);

  const onMenuSelect = useCallback(
    (item: DealMenuItem) => {
      const deal = menuDeal;
      setMenuDeal(null);
      if (!deal) return;
      const action: DealMenuAction = item.action;
      // Let the menu sheet finish closing before opening the next modal (two RN Modals back to back).
      setTimeout(() => {
        switch (action) {
          case "edit":
            router.push(dealRoutes.edit(deal.id));
            break;
          case "manage":
            openManage(deal);
            break;
          case "broadcast":
            setBroadcastTarget(deal);
            break;
          case "viewOrder":
            openMyOrder(deal);
            break;
          case "share":
            void shareDeal(deal).then((ok) => !ok && showToast("Couldn't open the share sheet. Please try again.", "error"));
            break;
          case "extend":
            setExtendTarget(deal);
            break;
          case "report":
            setReportTarget(deal);
            break;
          case "reportIssue":
            setReason({ kind: "issue", deal });
            break;
          case "cancelParticipation":
            setReason({ kind: "cancelOrder", deal });
            break;
          case "cancel":
            setReason({ kind: "cancelDeal", deal });
            break;
        }
      }, 250);
    },
    [menuDeal, openManage, openMyOrder],
  );

  const submitReason = useCallback(
    async (text: string) => {
      if (!reason) return;
      const { kind, deal } = reason;
      const s = useDealsStore.getState();
      if (kind === "cancelDeal") await s.cancelDeal(deal.id, text);
      else if (kind === "cancelOrder") await s.cancelMyOrder(deal.id, text);
      else await s.reportDeliveryIssue(deal.id, text);
      showToast(kind === "cancelDeal" ? "Deal cancelled" : kind === "cancelOrder" ? "Your participation was cancelled" : "Delivery issue reported", "success");
    },
    [reason, showToast],
  );

  const reasonCopy = useMemo(() => {
    if (!reason) return null;
    switch (reason.kind) {
      case "cancelDeal":
        return {
          title: "Cancel Deal",
          message: "All orders on this deal will be cancelled and buyers notified. This can't be undone.",
          confirmText: "Cancel Deal",
          label: "Reason for cancelling",
          danger: true,
          min: 3,
        };
      case "cancelOrder":
        return {
          title: "Cancel Participation",
          message: "Your order will be cancelled and the units released. You can only cancel before the deal is confirmed.",
          confirmText: "Cancel My Order",
          label: "Reason for cancelling",
          danger: true,
          min: 3,
        };
      default:
        return {
          title: "Report Delivery Issue",
          message: "Tell us what went wrong with your delivery. An administrator will look into it.",
          confirmText: "Report Issue",
          label: "What went wrong",
          danger: false,
          min: 5,
        };
    }
  }, [reason]);

  const element = (
    <>
      <DealMenuSheet visible={!!menuDeal} items={menuDeal ? dealMenuItems(menuDeal) : []} onClose={() => setMenuDeal(null)} onSelect={onMenuSelect} />
      <CommentsSheet visible={commentsDealId != null} onClose={() => setCommentsDealId(null)} comments={comments} onSubmit={submitComment} onDelete={deleteComment} />
      <OrderSheet visible={orderOpen} deal={sheetDeal} onClose={() => setOrderOpen(false)} />
      {reportTarget ? (
        <ReportModal visible onClose={() => setReportTarget(null)} reportType="deal" itemId={String(reportTarget.id)} itemName={reportTarget.title} />
      ) : null}
      {reasonCopy ? (
        <ReasonPrompt
          visible={!!reason}
          title={reasonCopy.title}
          message={reasonCopy.message}
          label={reasonCopy.label}
          confirmText={reasonCopy.confirmText}
          danger={reasonCopy.danger}
          minLength={reasonCopy.min}
          onClose={() => setReason(null)}
          onSubmit={submitReason}
        />
      ) : null}
      <RateSellerModal
        visible={!!rateTarget}
        sellerName={rateTarget?.deal.creator.name}
        onClose={() => setRateTarget(null)}
        onSubmit={async (stars, feedback) => {
          if (!rateTarget) return;
          await useDealsStore.getState().rateOrder(rateTarget.deal.id, rateTarget.order.id, stars, feedback);
          showToast("Thanks for rating the seller", "success");
        }}
      />
      <BroadcastModal
        visible={!!broadcastTarget}
        onClose={() => setBroadcastTarget(null)}
        onSubmit={async (body) => {
          if (!broadcastTarget) return;
          const ok = await useDealsStore.getState().runManage(broadcastTarget.id, "broadcast", () => dealsApi.broadcast(broadcastTarget.id, body));
          if (ok) showToast("Broadcast sent", "success");
        }}
      />
      <ExtendDeliveryModal
        visible={!!extendTarget}
        originalDate={extendTarget?.originalDeliveryDate ?? ""}
        currentDate={extendTarget?.estimatedDeliveryDate ?? ""}
        onClose={() => setExtendTarget(null)}
        onSubmit={async (body) => {
          if (!extendTarget) return;
          const ok = await useDealsStore.getState().runManage(extendTarget.id, "extend", () => dealsApi.extendDelivery(extendTarget.id, body));
          if (ok) showToast("Delivery date extended", "success");
        }}
      />
    </>
  );

  const rate = useCallback((deal: DealCardData, order: DealOrder) => setRateTarget({ deal, order }), []);
  const cancelParticipation = useCallback((deal: DealCardData) => setReason({ kind: "cancelOrder", deal }), []);
  const reportIssue = useCallback((deal: DealCardData) => setReason({ kind: "issue", deal }), []);
  const cancelDeal = useCallback((deal: DealCardData) => setReason({ kind: "cancelDeal", deal }), []);

  return {
    openMenu: setMenuDeal,
    startOrder,
    openShare: (deal: DealCardData) => void shareDeal(deal),
    toggleLike,
    openComments,
    openDetails,
    openManage,
    openMyOrder,
    rate,
    cancelParticipation,
    reportIssue,
    cancelDeal,
    extendDelivery: setExtendTarget,
    broadcast: setBroadcastTarget,
    reportDeal: setReportTarget,
    element,
  };
}

/** Convenience for screens that only need to know whether the viewer holds an active order. */
export const hasActiveOrder = (deal: Pick<DealCardData, "myOrder">) => isActiveOrder(deal.myOrder);
