// Manage Deal (creator): summary stats, deal-level actions gated by the server's `permissions` and the
// deal status (Preparing / Out for Delivery / Extend / Notify pending / Broadcast / Edit / Cancel),
// a paged participant list with search + status chips, per-order actions (cancel, delivered, refused),
// bulk "mark delivered" on an explicit selection, ratings and the action history.
// Every action goes through useDealsStore.runManage: one request at a time, then a targeted refresh.

import { BroadcastModal, ConfirmSheet, ExtendDeliveryModal, ReasonPrompt } from "@/components/deals/DealModals";
import { ChipRow, DealSkeletonList, ListEmpty, ListError, ListFooter } from "@/components/deals/ListStates";
import { DealsHeader, InlineError, Pill, ProgressBar, Section, Stars } from "@/components/deals/Primitives";
import { useToast } from "@/components/common/Toast";
import FormSheetModal from "@/components/modals/FormSheetModal";
import ActionButton from "@/components/inputs/ActionButton";
import UserAvatar from "@/components/UI/UserAvatar";
import Skeleton from "@/components/UI/Skeleton";
import { useDealList } from "@/hooks/useDealList";
import { dealErrorMessage } from "@/lib/dealErrors";
import { formatYmd } from "@/lib/dealForm";
import { formatMoney } from "@/lib/dealMoney";
import { dealRoutes } from "@/lib/dealRoutes";
import { dealsApi } from "@/lib/dealsApi";
import {
  MANAGE_ORDER_CHIPS,
  bulkDeliverableIds,
  dealStatusUi,
  effectiveChip,
  manageActions,
  manageOrderActions,
  orderStatusUi,
  visibleChips,
} from "@/lib/dealUi";
import { manageKey, selectDeal, selectDetailMeta, useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import type { DealHistoryEntry, DealOrder, DealRatingsResponse } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Confirm =
  | { kind: "preparing" }
  | { kind: "outForDelivery" }
  | { kind: "notifyPending" }
  | { kind: "delivered"; order: DealOrder }
  | { kind: "bulk"; ids: number[] };

type Prompt = { kind: "cancelDeal" } | { kind: "cancelOrder"; order: DealOrder } | { kind: "refused"; order: DealOrder };

export default function ManageDealScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { dealId } = useLocalSearchParams<{ dealId?: string }>();
  const id = Array.isArray(dealId) ? dealId[0] : dealId;

  const deal = useDealsStore(selectDeal(id));
  const meta = useDealsStore(selectDetailMeta(id));
  const summary = useDealsStore((s) => (id ? s.manageSummary[id] ?? null : null));
  const counts = useDealsStore((s) => (id ? s.manageCounts[id] : undefined));
  const loadDeal = useDealsStore((s) => s.loadDeal);
  const loadManageSummary = useDealsStore((s) => s.loadManageSummary);
  const loadManageOrders = useDealsStore((s) => s.loadManageOrders);
  const runManage = useDealsStore((s) => s.runManage);

  const [selectedChip, setSelectedChip] = useState("all");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [selection, setSelection] = useState<number[]>([]);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [ratingsOpen, setRatingsOpen] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 350);
    return () => clearTimeout(h);
  }, [text]);

  useEffect(() => {
    if (!id) return;
    void loadDeal(id);
    void loadManageSummary(id);
  }, [id, loadDeal, loadManageSummary]);

  useFocusEffect(
    useCallback(() => {
      if (id && useDealsStore.getState().details[id]) {
        void useDealsStore.getState().loadDeal(id, { silent: true });
        void useDealsStore.getState().loadManageSummary(id);
      }
    }, [id]),
  );

  const chips = useMemo(() => visibleChips(MANAGE_ORDER_CHIPS, counts), [counts]);
  const status = effectiveChip(selectedChip, MANAGE_ORDER_CHIPS, counts);
  const key = manageKey(id ?? "", status, q);
  const { list, refresh, more, retry } = useDealList<DealOrder>(key, (mode) => loadManageOrders(id as string, status, q, mode), !!id && !!deal);

  // Selection only ever refers to orders of the list currently shown.
  useEffect(() => setSelection([]), [key]);
  const orders = list.items;
  useEffect(() => {
    // drop selected ids that vanished or are no longer deliverable after a refresh
    if (deal) setSelection((s) => bulkDeliverableIds(s, orders, deal));
  }, [orders, deal]);

  const refreshAll = useCallback(async () => {
    if (!id) return;
    await Promise.allSettled([loadDeal(id, { silent: true }), loadManageSummary(id), refresh()]);
  }, [id, loadDeal, loadManageSummary, refresh]);

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace(dealRoutes.home)), []);

  if (!id || (!deal && (meta.notFound || meta.error))) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Manage Deal" onBack={goBack} />
        <ListError message={meta.notFound ? "This deal isn't available." : meta.error ?? "Couldn't load this deal."} onRetry={() => id && void loadDeal(id)} />
      </View>
    );
  }
  if (!deal) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Manage Deal" onBack={goBack} />
        <View style={{ padding: 16, gap: 12 }}>
          <Skeleton height={90} borderRadius={16} />
          <Skeleton height={140} borderRadius={16} />
        </View>
      </View>
    );
  }
  if (!deal.permissions.canManage && !deal.permissions.canModerate) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Manage Deal" onBack={goBack} />
        <ListEmpty icon="lock-closed-outline" title="No access" subtitle="Only the deal creator can manage its orders." />
      </View>
    );
  }

  const dealStatus = dealStatusUi(deal.status, deal.statusLabel);
  const acts = manageActions(deal, summary);
  const selectedIds = bulkDeliverableIds(selection, orders, deal);

  const toggle = (orderId: number) => setSelection((s) => (s.includes(orderId) ? s.filter((x) => x !== orderId) : [...s, orderId]));

  const doConfirm = async () => {
    if (!confirm) return;
    const c = confirm;
    let ok = false;
    switch (c.kind) {
      case "preparing":
        ok = await runManage(deal.id, "preparing", () => dealsApi.markPreparing(deal.id));
        break;
      case "outForDelivery":
        ok = await runManage(deal.id, "ofd", () => dealsApi.markOutForDelivery(deal.id));
        break;
      case "notifyPending":
        ok = await runManage(deal.id, "notify", () => dealsApi.notifyPending(deal.id));
        break;
      case "delivered":
        ok = await runManage(deal.id, `delivered:${c.order.id}`, () => dealsApi.markDelivered(deal.id, c.order.id));
        break;
      case "bulk":
        ok = await runManage(deal.id, "bulk", () => dealsApi.bulkDeliver(deal.id, c.ids));
        if (ok) setSelection([]);
        break;
    }
    if (ok) {
      showToast(
        { preparing: "Deal marked as Preparing", outForDelivery: "Deal marked Out for Delivery", notifyPending: "Pending buyers notified", delivered: "Order marked delivered", bulk: "Selected orders marked delivered" }[c.kind],
        "success",
      );
      void refresh();
    }
  };

  const doPrompt = async (reason: string) => {
    if (!prompt) return;
    const p = prompt;
    let ok = false;
    if (p.kind === "cancelDeal") ok = await useDealsStore.getState().cancelDeal(deal.id, reason).then(() => true);
    else if (p.kind === "cancelOrder") ok = await runManage(deal.id, `cancel:${p.order.id}`, () => dealsApi.cancelParticipantOrder(deal.id, p.order.id, reason));
    else ok = await runManage(deal.id, `refused:${p.order.id}`, () => dealsApi.markRefused(deal.id, p.order.id, reason));
    if (ok) {
      showToast(p.kind === "cancelDeal" ? "Deal cancelled" : p.kind === "cancelOrder" ? "Order cancelled" : "Order marked as refused", "success");
      void refresh();
    }
  };

  const confirmCopy = (() => {
    if (!confirm) return null;
    switch (confirm.kind) {
      case "preparing":
        return { title: "Mark as Preparing", message: "Confirm that you've started preparing the orders for this deal. Buyers will be notified.", confirmText: "Mark Preparing" };
      case "outForDelivery":
        return { title: "Mark Out for Delivery", message: "Confirm that the orders are on their way. Buyers will be notified.", confirmText: "Out for Delivery" };
      case "notifyPending":
        return { title: "Notify pending buyers", message: "Send a reminder to every buyer who hasn't received their order yet.", confirmText: "Send reminder" };
      case "delivered":
        return { title: "Mark delivered", message: `Mark ${confirm.order.buyer?.name ?? "this buyer"}'s order (${confirm.order.quantity} ${deal.unitLabel}) as delivered?`, confirmText: "Mark Delivered" };
      case "bulk":
        return { title: "Mark selected delivered", message: `You are about to mark ${confirm.ids.length} selected ${confirm.ids.length === 1 ? "order" : "orders"} as delivered. Only the orders you selected will change.`, confirmText: `Deliver ${confirm.ids.length}` };
    }
  })();

  const promptCopy = prompt
    ? prompt.kind === "cancelDeal"
      ? { title: "Cancel Deal", message: "All orders will be cancelled and buyers notified. This can't be undone.", confirmText: "Cancel Deal", label: "Reason for cancelling", danger: true }
      : prompt.kind === "cancelOrder"
        ? { title: "Cancel Order", message: `Cancel ${prompt.order.buyer?.name ?? "this buyer"}'s order? The units are released.`, confirmText: "Cancel Order", label: "Reason", danger: true }
        : { title: "Delivery Refused", message: "Record that the buyer refused the delivery. An administrator will resolve it.", confirmText: "Mark Refused", label: "Reason", danger: true }
    : null;

  const header = (
    <View style={{ gap: 14, padding: 16 }}>
      <View style={[styles.hero, { backgroundColor: t.colors.surface, borderColor: t.colors.border }]}>
        <View style={styles.heroTop}>
          {deal.thumbnail ? (
            <Image source={{ uri: deal.thumbnail }} style={styles.heroThumb} contentFit="cover" />
          ) : (
            <View style={[styles.heroThumb, { backgroundColor: t.colors.white, alignItems: "center", justifyContent: "center" }]}>
              <Ionicons name="pricetags-outline" size={26} color={t.colors.secondaryText} />
            </View>
          )}
          <View style={{ flex: 1, gap: 6, alignItems: "flex-start" }}>
            <Pill label={dealStatus.label} tone={dealStatus.tone} />
            <Text style={[t.typography.h4, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]} numberOfLines={2}>
              {deal.title}
            </Text>
          </View>
        </View>
        <View style={styles.heroMeta}>
          <Ionicons name="people-outline" size={16} color={t.colors.brandDark} />
          <Text style={[t.typography.small, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>
            {deal.orderedUnits}/{deal.maxUnits} Joined · {deal.buyerCount} {deal.buyerCount === 1 ? "buyer" : "buyers"}
          </Text>
        </View>
        <View style={styles.heroMeta}>
          <Ionicons name="time-outline" size={16} color={t.colors.secondaryText} />
          <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
            Order by {formatYmd(deal.orderDeadlineDate)} · Delivery {formatYmd(deal.estimatedDeliveryDate)}
          </Text>
        </View>
      </View>

      <Section title="Summary">
        {summary ? (
          <>
            <View style={styles.statGrid}>
              <Stat label="Buyers" value={summary.totalBuyers} />
              <Stat label="Units ordered" value={`${summary.orderedUnits}/${summary.maxUnits}`} />
              <Stat label="Min goal" value={summary.minGoal} />
              <Stat label="Units left" value={summary.remainingUnits} />
              <Stat label="Expected revenue" value={formatMoney(summary.expectedRevenue)} />
              <Stat label="Confirmed" value={summary.confirmedOrders} />
              <Stat label="Delivered" value={summary.deliveredOrders} />
              <Stat label="Pending delivery" value={summary.pendingDeliveries} warn={summary.pendingDeliveries > 0} />
              <Stat label="Cancelled" value={summary.cancelledOrders} />
              <Stat label="Issues" value={summary.issueOrders} warn={summary.issueOrders > 0} />
            </View>
            <View style={{ gap: 4 }}>
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Delivery progress · {Math.round(summary.deliveryProgressPercent)}%</Text>
              <ProgressBar percent={summary.deliveryProgressPercent} height={8} />
            </View>
          </>
        ) : (
          <Skeleton height={120} />
        )}
      </Section>

      <Section title="Actions">
        <View style={styles.actionRow}>
          {acts.markPreparing ? <ActionButton title="Mark Preparing" size="sm" fullWidth={false} leftIconName="restaurant-outline" onPress={() => setConfirm({ kind: "preparing" })} /> : null}
          {acts.markOutForDelivery ? <ActionButton title="Out for Delivery" size="sm" fullWidth={false} leftIconName="bicycle-outline" onPress={() => setConfirm({ kind: "outForDelivery" })} /> : null}
          {acts.notifyPending ? <ActionButton title="Notify Pending" variant="secondary" size="sm" fullWidth={false} leftIconName="notifications-outline" onPress={() => setConfirm({ kind: "notifyPending" })} /> : null}
          {acts.extendDelivery ? <ActionButton title="Extend Delivery" variant="secondary" size="sm" fullWidth={false} leftIconName="calendar-outline" onPress={() => setExtendOpen(true)} /> : null}
          {acts.broadcast ? <ActionButton title="Broadcast" variant="secondary" size="sm" fullWidth={false} leftIconName="megaphone-outline" onPress={() => setBroadcastOpen(true)} /> : null}
          {acts.edit ? <ActionButton title="Edit Deal" variant="secondary" size="sm" fullWidth={false} leftIconName="create-outline" onPress={() => router.push(dealRoutes.edit(deal.id))} /> : null}
          <ActionButton title="Ratings" variant="outline" size="sm" fullWidth={false} leftIconName="star-outline" onPress={() => setRatingsOpen(true)} />
          {acts.history ? <ActionButton title="History" variant="outline" size="sm" fullWidth={false} leftIconName="time-outline" onPress={() => setHistoryOpen(true)} /> : null}
          {acts.cancelDeal ? <ActionButton title="Cancel Deal" variant="danger" size="sm" fullWidth={false} onPress={() => setPrompt({ kind: "cancelDeal" })} /> : null}
        </View>
      </Section>

      <Text style={[t.typography.h5, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>Participants</Text>
      <View style={[styles.search, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
        <Ionicons name="search-outline" size={18} color={t.colors.secondaryText} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search by buyer name"
          placeholderTextColor={t.colors.secondaryText}
          autoCorrect={false}
          accessibilityLabel="Search participants"
          style={{ flex: 1, height: 42, color: t.colors.text, fontSize: 15 }}
        />
        {text ? <Ionicons name="close-circle" size={18} color={t.colors.secondaryText} onPress={() => setText("")} /> : null}
      </View>
    </View>
  );

  const loading = list.status === "loading" || (list.status === "idle" && !orders.length);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.white }}>
      <DealsHeader title="Manage Deal" onBack={goBack} />
      <FlatList
        data={loading ? [] : orders}
        keyExtractor={(o) => String(o.id)}
        ListHeaderComponent={
          <View>
            {header}
            <ChipRow chips={chips} selected={status} onSelect={setSelectedChip} />
          </View>
        }
        renderItem={({ item }) => (
          <ParticipantRow
            order={item}
            unit={deal.unitLabel}
            actions={manageOrderActions(deal, item)}
            selected={selection.includes(item.id)}
            onToggle={() => toggle(item.id)}
            onCancel={() => setPrompt({ kind: "cancelOrder", order: item })}
            onDelivered={() => setConfirm({ kind: "delivered", order: item })}
            onRefused={() => setPrompt({ kind: "refused", order: item })}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <DealSkeletonList count={2} />
          ) : list.status === "error" ? (
            <ListError message={list.error ?? "Couldn't load participants."} onRetry={retry} />
          ) : (
            <ListEmpty icon="people-outline" title={q ? "No participants match" : "No participants yet"} subtitle={q ? "Try a different name." : status === "all" ? "Orders placed on this deal will appear here." : "No orders match this filter."} />
          )
        }
        ListFooterComponent={<ListFooter loadingMore={list.loadingMore} error={list.status === "ready" ? list.error : null} onRetry={more} />}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={refreshAll} tintColor={t.colors.brandDark} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: (selectedIds.length ? 84 : 16) + insets.bottom, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      />

      {selectedIds.length > 0 ? (
        <View style={[styles.bulkBar, { backgroundColor: t.colors.white, borderColor: t.colors.border, paddingBottom: insets.bottom + 12 }]}>
          <Text style={[t.typography.body, { color: t.colors.text, flex: 1 }]}>{selectedIds.length} selected</Text>
          <ActionButton title="Clear" variant="outline" size="sm" fullWidth={false} onPress={() => setSelection([])} />
          <ActionButton title="Mark Delivered" size="sm" fullWidth={false} onPress={() => setConfirm({ kind: "bulk", ids: selectedIds })} />
        </View>
      ) : null}

      {confirmCopy ? (
        <ConfirmSheet visible={!!confirm} title={confirmCopy.title} message={confirmCopy.message} confirmText={confirmCopy.confirmText} onClose={() => setConfirm(null)} onConfirm={doConfirm} />
      ) : null}
      {promptCopy ? (
        <ReasonPrompt
          visible={!!prompt}
          title={promptCopy.title}
          message={promptCopy.message}
          label={promptCopy.label}
          confirmText={promptCopy.confirmText}
          danger={promptCopy.danger}
          onClose={() => setPrompt(null)}
          onSubmit={doPrompt}
        />
      ) : null}
      <BroadcastModal
        visible={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        onSubmit={async (body) => {
          const ok = await runManage(deal.id, "broadcast", () => dealsApi.broadcast(deal.id, body));
          if (ok) showToast("Broadcast sent", "success");
        }}
      />
      <ExtendDeliveryModal
        visible={extendOpen}
        originalDate={deal.originalDeliveryDate}
        currentDate={deal.estimatedDeliveryDate}
        onClose={() => setExtendOpen(false)}
        onSubmit={async (body) => {
          const ok = await runManage(deal.id, "extend", () => dealsApi.extendDelivery(deal.id, body));
          if (ok) showToast("Delivery date extended", "success");
        }}
      />
      <HistorySheet dealId={deal.id} visible={historyOpen} onClose={() => setHistoryOpen(false)} />
      <RatingsSheet dealId={deal.id} visible={ratingsOpen} onClose={() => setRatingsOpen(false)} />
    </View>
  );
}

function Stat({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.stat}>
      <View style={[styles.statTile, { backgroundColor: t.colors.white, borderColor: warn ? t.colors.warning : t.colors.border }]}>
      <Text style={[t.typography.h5, { color: warn ? t.colors.warning : t.colors.text, fontFamily: "Roboto_700Bold" }]}>{value}</Text>
      <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{label}</Text>
      </View>
    </View>
  );
}

function ParticipantRow({
  order,
  unit,
  actions,
  selected,
  onToggle,
  onCancel,
  onDelivered,
  onRefused,
}: {
  order: DealOrder;
  unit: string;
  actions: ReturnType<typeof manageOrderActions>;
  selected: boolean;
  onToggle: () => void;
  onCancel: () => void;
  onDelivered: () => void;
  onRefused: () => void;
}) {
  const t = useTheme();
  const ui = orderStatusUi(order.status, order.statusLabel);
  const phone = order.buyer?.phone;
  return (
    <View style={[styles.row, { borderColor: selected ? t.colors.brandDark : t.isDark ? t.colors.border : "#EBEEF2", backgroundColor: t.colors.surface }]}>
      <View style={styles.rowTop}>
        {actions.selectable ? (
          <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={`Select ${order.buyer?.name ?? "order"}`}>
            <Ionicons name={selected ? "checkbox" : "square-outline"} size={22} color={selected ? t.colors.brandDark : t.colors.secondaryText} />
          </Pressable>
        ) : null}
        <UserAvatar uri={order.buyer?.photoUrl} name={order.buyer?.name} userId={order.buyer?.id} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]} numberOfLines={1}>
            {order.buyer?.name || "Buyer"}
          </Text>
          <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
            {order.quantity} {unit} · {formatMoney(order.total, { fixed: true })}
          </Text>
        </View>
        <Pill label={ui.label} tone={ui.tone} />
      </View>
      {order.deliveryAddress?.text ? (
        <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
          <Ionicons name="location-outline" size={13} /> {order.deliveryAddress.text}
        </Text>
      ) : null}
      {phone ? (
        <Pressable onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})} accessibilityRole="link" accessibilityLabel={`Call ${order.buyer?.name ?? "buyer"}`}>
          <Text style={[t.typography.small, { color: t.colors.brand, fontFamily: "Roboto_700Bold" }]}>
            <Ionicons name="call-outline" size={13} /> {phone}
          </Text>
        </Pressable>
      ) : null}
      {order.rating ? <Stars value={order.rating.stars} size={14} /> : null}
      {actions.cancel || actions.delivered || actions.refused ? (
        <View style={styles.actionRow}>
          {actions.delivered ? <ActionButton title="Delivered" size="sm" fullWidth={false} onPress={onDelivered} /> : null}
          {actions.refused ? <ActionButton title="Refused" variant="outline" size="sm" fullWidth={false} onPress={onRefused} /> : null}
          {actions.cancel ? <ActionButton title="Cancel Order" variant="danger" size="sm" fullWidth={false} onPress={onCancel} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function HistorySheet({ dealId, visible, onClose }: { dealId: number; visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const [items, setItems] = useState<DealHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await dealsApi.getHistory(dealId));
    } catch (e) {
      setError(dealErrorMessage(e, "Couldn't load history"));
    }
  }, [dealId]);
  useEffect(() => {
    if (visible) {
      setItems(null);
      void load();
    }
  }, [visible, load]);
  return (
    <FormSheetModal visible={visible} onClose={onClose} title="Action history" compactHeader fullHeight>
      <View style={{ gap: 12, paddingTop: 8 }}>
        {error ? <ListError message={error} onRetry={load} /> : null}
        {!error && items === null ? <ActivityIndicator color={t.colors.brandDark} style={{ marginTop: 24 }} /> : null}
        {!error && items?.length === 0 ? <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>No actions recorded yet.</Text> : null}
        {items?.map((h) => (
          <View key={h.id} style={{ gap: 2, borderBottomWidth: 1, borderBottomColor: t.colors.border, paddingBottom: 10 }}>
            <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{humanize(h.action)}</Text>
            {h.fromStatus || h.toStatus ? (
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
                {humanize(h.fromStatus)}
                {h.fromStatus && h.toStatus ? " → " : ""}
                {humanize(h.toStatus)}
              </Text>
            ) : null}
            {h.reason ? <Text style={[t.typography.small, { color: t.colors.text }]}>{h.reason}</Text> : null}
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
              {[h.actorName, new Date(h.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })].filter(Boolean).join(" · ")}
            </Text>
          </View>
        ))}
      </View>
    </FormSheetModal>
  );
}

function RatingsSheet({ dealId, visible, onClose }: { dealId: number; visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const [data, setData] = useState<DealRatingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await dealsApi.getRatings(dealId, { limit: 50 }));
    } catch (e) {
      setError(dealErrorMessage(e, "Couldn't load ratings"));
    }
  }, [dealId]);
  useEffect(() => {
    if (visible) {
      setData(null);
      void load();
    }
  }, [visible, load]);
  return (
    <FormSheetModal visible={visible} onClose={onClose} title="Ratings" compactHeader fullHeight>
      <View style={{ gap: 12, paddingTop: 8 }}>
        {error ? <InlineError message={error} /> : null}
        {!error && data === null ? <ActivityIndicator color={t.colors.brandDark} style={{ marginTop: 24 }} /> : null}
        {data?.summary ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Stars value={data.summary.average} size={20} />
            <Text style={[t.typography.body, { color: t.colors.text }]}>
              {data.summary.average.toFixed(1)} · {data.summary.count} {data.summary.count === 1 ? "rating" : "ratings"}
            </Text>
          </View>
        ) : null}
        {data && !data.items.length ? <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>No ratings yet.</Text> : null}
        {data?.items.map((r, i) => (
          <View key={`${r.createdAt}-${i}`} style={{ gap: 2, borderBottomWidth: 1, borderBottomColor: t.colors.border, paddingBottom: 10 }}>
            <Stars value={r.stars} size={14} />
            {r.feedback ? <Text style={[t.typography.body, { color: t.colors.text }]}>{r.feedback}</Text> : null}
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{r.buyerName}</Text>
          </View>
        ))}
      </View>
    </FormSheetModal>
  );
}

const humanize = (s?: string | null) => (s ? s.replace(/[_-]+/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "");

const styles = StyleSheet.create({
  statGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  stat: { width: "33.33%", paddingRight: 8 },
  statTile: { borderWidth: 1, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10 },
  hero: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  heroTop: { flexDirection: "row", gap: 12, alignItems: "center" },
  heroThumb: { width: 72, height: 72, borderRadius: 14, overflow: "hidden" },
  heroMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  row: { marginHorizontal: 16, marginBottom: 12, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  bulkBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
});
