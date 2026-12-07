// Order Details (Wholesale Deals): one of the viewer's own orders. Reached from My Orders / Deal Details /
// notifications. Only the explicit "View Deal" button opens the deal. Ownership is enforced by the server
// (GET /api/deals/my-orders/:orderId answers 404 for anyone else's order).

import { DealMenuSheet } from "@/components/deals/DealModals";
import { ListError } from "@/components/deals/ListStates";
import { DealsHeader, IconButton, Pill, Section, Stars } from "@/components/deals/Primitives";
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

/** Aligned label / value line (label column on the left, value beside it); renders nothing for an empty value. */
function Row({ label, value, color, bold }: { label: string; value?: string | null; color?: string; bold?: boolean }) {
  const t = useTheme();
  if (value === undefined || value === null || value === "") return null;
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { color: t.colors.secondaryText }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: color ?? t.colors.text, fontFamily: bold ? "Roboto_700Bold" : "Roboto_400Regular" }]}>{value}</Text>
    </View>
  );
}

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
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.brandDark} />}
      >
        <Section>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.small, { color: t.colors.secondaryText }]}>Order ID</Text>
              <Text style={[styles.value, { color: t.colors.text }]}>#{order.id}</Text>
            </View>
            {order.orderedAt ? (
              <View style={{ alignItems: "flex-end" }}>
                <Text style={[styles.small, { color: t.colors.secondaryText }]}>Order Date</Text>
                <Text style={[styles.value, { color: t.colors.text }]}>{fmtDate(order.orderedAt)}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.rowBetween}>
            <Text style={[styles.small, { color: t.colors.secondaryText }]}>Status</Text>
            <Pill label={ui.label} tone={ui.tone} />
          </View>
        </Section>

        <Section title="Product">
          <View style={styles.dealRow}>
            {deal.thumbnail ? (
              <Image source={{ uri: deal.thumbnail }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={[styles.thumb, { backgroundColor: t.colors.brandWeak, alignItems: "center", justifyContent: "center" }]}>
                <Ionicons name="pricetag-outline" size={24} color={t.colors.brandDark} />
              </View>
            )}
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.productTitle, { color: t.colors.text }]} numberOfLines={2}>
                {deal.title}
              </Text>
              <Text style={[styles.small, { color: t.colors.secondaryText }]} numberOfLines={1}>
                {order.quantity} {deal.unitLabel} × {formatMoney(order.unitPrice, { fixed: true })}
              </Text>
              <Text style={[styles.price, { color: t.colors.brandDark }]}>{formatMoney(order.total, { fixed: true })}</Text>
              <View style={styles.creator}>
                <UserAvatar uri={deal.creator.photoUrl} name={deal.creator.name} userId={deal.creator.id} size={18} />
                <Text style={[styles.small, { color: t.colors.secondaryText, flex: 1 }]} numberOfLines={1}>
                  {deal.creator.name}
                </Text>
              </View>
            </View>
          </View>
        </Section>

        <Section title="Order summary">
          <Row label="Quantity" value={`${order.quantity} ${deal.unitLabel}`} />
          <Row label="Market price" value={`${formatMoney(order.marketPrice, { fixed: true })} / ${deal.unitLabel}`} />
          <Row label="Deal price" value={`${formatMoney(order.unitPrice, { fixed: true })} / ${deal.unitLabel}`} />
          {Number(order.savings) > 0 ? <Row label="Total savings" value={formatMoney(order.savings, { fixed: true })} color={t.colors.brand} /> : null}
          <Row label="Total payable" value={formatMoney(order.total, { fixed: true })} color={t.colors.brandDark} bold />
          <Row label="Payment" value="Cash on Delivery" />
        </Section>

        <Section title="Delivery">
          <Row label="Delivery" value="Doorstep delivery" />
          <Row label="Address" value={order.deliveryAddress?.text || null} />
          <Row label={revised ? "Revised date" : "Est. delivery"} value={formatYmd(deal.estimatedDeliveryDate)} />
          {revised ? <Row label="Originally" value={formatYmd(deal.originalDeliveryDate)} /> : null}
          {order.deliveredAt ? <Row label="Delivered on" value={fmtDate(order.deliveredAt)} /> : null}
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
            <Row label="Reason" value={order.cancelReason || "No reason given"} />
            <Row label="Cancelled on" value={fmtDate(order.cancelledAt)} />
            <Row label="Cancelled by" value={order.cancelledBy === "buyer" ? "You" : order.cancelledBy ? "Seller / admin" : null} />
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
      </ScrollView>
      {/* Bottom bar: the existing order total and the existing "View Deal" action. */}
      <View style={[styles.bottomBar, { backgroundColor: t.colors.white, borderTopColor: t.colors.border, paddingBottom: insets.bottom + 12 }]}>
        <View>
          <Text style={[styles.small, { color: t.colors.secondaryText }]}>Total payable</Text>
          <Text style={[styles.totalText, { color: t.colors.text }]}>{formatMoney(order.total, { fixed: true })}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <ActionButton title="View Deal" size="md" fullWidth onPress={viewDeal} containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }} />
        </View>
      </View>
      <DealMenuSheet visible={menuOpen} items={items} onClose={() => setMenuOpen(false)} onSelect={onMenuSelect} />
      {actions.element}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dealRow: { flexDirection: "row", gap: 12 },
  thumb: { width: 84, height: 84, borderRadius: 12, overflow: "hidden" },
  value: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", marginTop: 2 },
  productTitle: { fontSize: 15, lineHeight: 21, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  price: { fontSize: 17, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  rowLabel: { width: 108, fontSize: 13, lineHeight: 19, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  rowValue: { flex: 1, flexShrink: 1, fontSize: 14, lineHeight: 19, letterSpacing: 0.25 },
  bottomBar: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  totalText: { fontSize: 18, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  creator: { flexDirection: "row", alignItems: "center", gap: 6 },
  small: { fontSize: 12, lineHeight: 18, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  step: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepText: { fontSize: 14, letterSpacing: 0.25 },
});
