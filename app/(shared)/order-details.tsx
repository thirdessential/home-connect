// Order Details (Wholesale Deals): one of the viewer's own orders. Reached from My Orders / Deal Details /
// notifications. Only the explicit "View Deal" button opens the deal. Ownership is enforced by the server
// (GET /api/deals/my-orders/:orderId answers 404 for anyone else's order).

import { DealMenuSheet } from "@/components/deals/DealModals";
import { ListError } from "@/components/deals/ListStates";
import { DealsHeader, IconButton, InfoRow, Pill, Section, Stars } from "@/components/deals/Primitives";
import ActionButton from "@/components/inputs/ActionButton";
import Skeleton from "@/components/UI/Skeleton";
import UserAvatar from "@/components/UI/UserAvatar";
import { useDealActions } from "@/hooks/useDealActions";
import { dealErrorMessage, parseDealError } from "@/lib/dealErrors";
import { formatYmd } from "@/lib/dealForm";
import { formatMoney } from "@/lib/dealMoney";
import { dealRoutes } from "@/lib/dealRoutes";
import { dealsApi } from "@/lib/dealsApi";
import type { DealMenuAction, DealMenuItem } from "@/lib/dealUi";
import { orderStatusUi } from "@/lib/dealUi";
import { useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import type { DealCardData, DealOrder, DealOrderStatus } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const STEPS: { key: DealOrderStatus; label: string }[] = [
  { key: "placed", label: "Order placed" },
  { key: "confirmed", label: "Confirmed" },
  { key: "preparing", label: "Preparing" },
  { key: "out_for_delivery", label: "Out for delivery" },
  { key: "delivered", label: "Delivered" },
];
const ISSUE_STATUSES: DealOrderStatus[] = ["delivery_refused", "disputed", "pending_resolution"];

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

type Load = { status: "loading" | "ready" | "error" | "notfound"; order: DealOrder | null; deal: DealCardData | null; error?: string };

export default function OrderDetailsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const actions = useDealActions();
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const id = /^\d+$/.test(String(orderId ?? "")) ? String(orderId) : null;
  const [state, setState] = useState<Load>({ status: "loading", order: null, deal: null });
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (!id || inFlight.current) return;
    inFlight.current = true;
    try {
      const r = await dealsApi.getMyOrderById(id);
      setState({ status: "ready", order: r.order, deal: r.deal });
    } catch (e) {
      const err = parseDealError(e);
      // Keep what is on screen on a transient failure; only an empty screen shows the error.
      setState((s) => (err.status === 404 ? { status: "notfound", order: null, deal: null } : s.order ? s : { status: "error", order: null, deal: null, error: dealErrorMessage(e, "Couldn't load this order.") }));
    } finally {
      inFlight.current = false;
    }
  }, [id]);

  // Fresh data every time the screen is focused (coming back from the deal, after cancel / rating / delivery).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  // A cancel / rating / issue report goes through the shared store: refetch when its copy of this deal changes.
  const storeOrder = useDealsStore((s) => (state.deal ? s.details[String(state.deal.id)]?.myOrder ?? null : null));
  useEffect(() => {
    if (storeOrder && state.order && (storeOrder.status !== state.order.status || storeOrder.rating?.stars !== state.order.rating?.stars)) void load();
  }, [storeOrder, state.order, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace(dealRoutes.myOrders)), []);
  const { order, deal } = state;
  const viewDeal = useCallback(() => order && router.push(dealRoutes.details(order.dealId)), [order]);

  if (!id || state.status === "notfound" || state.status === "error") {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Order Details" onBack={goBack} />
        {state.status === "error" ? (
          <ListError message={state.error ?? "Couldn't load this order."} onRetry={() => void load()} />
        ) : (
          <View style={styles.center}>
            <Ionicons name="alert-circle-outline" size={56} color={t.colors.secondaryText} />
            <Text style={[t.typography.h5, { color: t.colors.text, fontFamily: "Roboto_700Bold", marginTop: 12 }]}>Order not available</Text>
            <Text style={[t.typography.body, { color: t.colors.secondaryText, textAlign: "center", marginTop: 4 }]}>This order doesn&apos;t exist or isn&apos;t yours.</Text>
          </View>
        )}
      </View>
    );
  }
  if (!order || !deal) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Order Details" onBack={goBack} />
        <View style={{ padding: 16, gap: 14 }} accessibilityLabel="Loading order">
          <Skeleton height={90} borderRadius={16} />
          <Skeleton height={160} borderRadius={16} />
          <Skeleton height={120} borderRadius={16} />
        </View>
      </View>
    );
  }

  const ui = orderStatusUi(order.status, order.statusLabel);
  const cancelled = order.status === "cancelled";
  const issue = ISSUE_STATUSES.includes(order.status);
  const reached = STEPS.findIndex((s) => s.key === order.status);
  const revised = deal.deliveryExtensionCount > 0;

  const items: DealMenuItem[] = [
    { action: "viewDeal", label: "View Deal", icon: "pricetag-outline" },
    { action: "share", label: "Share Deal", icon: "share-social-outline" },
  ];
  if (order.canReportIssue) items.push({ action: "reportIssue", label: "Report Delivery Issue", icon: "alert-circle-outline" });
  if (order.canCancel) items.push({ action: "cancelParticipation", label: "Cancel Order", icon: "close-circle-outline", danger: true });
  const onMenuSelect = (item: DealMenuItem) => {
    setMenuOpen(false);
    const action: DealMenuAction = item.action;
    setTimeout(() => {
      if (action === "viewDeal") viewDeal();
      else if (action === "share") actions.openShare(deal);
      else if (action === "reportIssue") actions.reportIssue(deal);
      else if (action === "cancelParticipation") actions.cancelParticipation(deal);
    }, 250);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.white }}>
      <DealsHeader title="Order Details" onBack={goBack} right={<IconButton icon="ellipsis-vertical" label="More options" onPress={() => setMenuOpen(true)} />} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.brandDark} />}
      >
        <Section>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.small, { color: t.colors.secondaryText }]}>Order ID</Text>
              <Text style={[t.typography.h5, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>#{order.id}</Text>
            </View>
            <Pill label={ui.label} tone={ui.tone} />
          </View>
          <InfoRow icon="calendar-outline" label="Placed on" value={fmtDate(order.orderedAt)} />
        </Section>

        <Section title="Deal">
          <View style={styles.dealRow}>
            {deal.thumbnail ? (
              <Image source={{ uri: deal.thumbnail }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={[styles.thumb, { backgroundColor: t.colors.brandWeak, alignItems: "center", justifyContent: "center" }]}>
                <Ionicons name="pricetag-outline" size={24} color={t.colors.brandDark} />
              </View>
            )}
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[t.typography.h5, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]} numberOfLines={2}>
                {deal.title}
              </Text>
              <View style={styles.creator}>
                <UserAvatar uri={deal.creator.photoUrl} name={deal.creator.name} userId={deal.creator.id} size={22} />
                <Text style={[styles.small, { color: t.colors.secondaryText, flex: 1 }]} numberOfLines={1}>
                  {deal.creator.name}
                </Text>
              </View>
            </View>
          </View>
        </Section>

        <Section title="Order summary">
          <InfoRow label="Quantity" value={`${order.quantity} ${deal.unitLabel}`} />
          <InfoRow label="Market price" value={`${formatMoney(order.marketPrice, { fixed: true })} / ${deal.unitLabel}`} />
          <InfoRow label="Deal price" value={`${formatMoney(order.unitPrice, { fixed: true })} / ${deal.unitLabel}`} />
          {Number(order.savings) > 0 ? <InfoRow label="Total savings" value={formatMoney(order.savings, { fixed: true })} valueColor={t.colors.brand} /> : null}
          <InfoRow label="Total payable" value={formatMoney(order.total, { fixed: true })} valueColor={t.colors.brandDark} />
          <InfoRow icon="cash-outline" label="Payment" value="Cash on Delivery" />
        </Section>

        <Section title="Delivery">
          <InfoRow icon="home-outline" label="Delivery" value="Doorstep delivery" />
          <InfoRow icon="location-outline" label="Delivery address" value={order.deliveryAddress?.text || null} />
          <InfoRow icon="calendar-outline" label={revised ? "Revised delivery date" : "Estimated delivery date"} value={formatYmd(deal.estimatedDeliveryDate)} />
          {revised ? <InfoRow label="Originally planned" value={formatYmd(deal.originalDeliveryDate)} /> : null}
          {order.deliveredAt ? <InfoRow icon="checkmark-circle-outline" label="Delivered on" value={fmtDate(order.deliveredAt)} /> : null}
          {!cancelled ? (
            <View style={{ marginTop: 6, gap: 10 }} accessibilityLabel={`Delivery progress: ${ui.delivery}`}>
              {issue ? (
                <Pill label={ui.delivery} tone="warning" icon="alert-circle" />
              ) : (
                STEPS.map((step, i) => {
                  const done = i <= reached;
                  return (
                    <View key={step.key} style={styles.step}>
                      <Ionicons name={done ? "checkmark-circle" : "ellipse-outline"} size={20} color={done ? t.colors.brand : t.colors.border} />
                      <Text style={[styles.stepText, { color: done ? t.colors.text : t.colors.secondaryText, fontFamily: i === reached ? "Roboto_700Bold" : "Roboto_400Regular" }]}>{step.label}</Text>
                    </View>
                  );
                })
              )}
            </View>
          ) : null}
        </Section>

        {cancelled ? (
          <Section title="Cancellation">
            <InfoRow icon="close-circle-outline" label="Reason" value={order.cancelReason || "No reason given"} />
            <InfoRow label="Cancelled on" value={fmtDate(order.cancelledAt)} />
            <InfoRow label="Cancelled by" value={order.cancelledBy === "buyer" ? "You" : order.cancelledBy ? "Seller / admin" : null} />
          </Section>
        ) : null}

        {order.status === "delivered" ? (
          <Section title="Your rating">
            {order.rating ? (
              <View style={{ gap: 6 }}>
                <Stars value={order.rating.stars} size={20} />
                {order.rating.feedback ? <Text style={[t.typography.body, { color: t.colors.text }]}>{order.rating.feedback}</Text> : null}
              </View>
            ) : order.canRate ? (
              <ActionButton title="Rate Seller" variant="secondary" size="sm" fullWidth={false} onPress={() => actions.rate(deal, order)} />
            ) : null}
          </Section>
        ) : null}

        {order.canReportIssue ? <ActionButton title="Report Delivery Issue" variant="outline" size="md" fullWidth onPress={() => actions.reportIssue(deal)} /> : null}
        <ActionButton title="View Deal" size="lg" fullWidth onPress={viewDeal} containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }} />
      </ScrollView>
      <DealMenuSheet visible={menuOpen} items={items} onClose={() => setMenuOpen(false)} onSelect={onMenuSelect} />
      {actions.element}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dealRow: { flexDirection: "row", gap: 12 },
  thumb: { width: 72, height: 72, borderRadius: 12 },
  creator: { flexDirection: "row", alignItems: "center", gap: 6 },
  small: { fontSize: 12, lineHeight: 18, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  step: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepText: { fontSize: 14, letterSpacing: 0.25 },
});
