// One order in "My Orders": product, creator, order id, quantity, deal price, total payable, order date,
// delivery date and status. Tapping the card opens Order Details (never the deal directly); cancel / report /
// share live in the three-dots menu, which cannot trigger the card tap.

import { formatYmd } from "@/lib/dealForm";
import { formatMoney } from "@/lib/dealMoney";
import { orderStatusUi } from "@/lib/dealUi";
import { useTheme } from "@/theme/theme";
import type { DealCardData, DealOrder } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ActionButton from "@/components/inputs/ActionButton";
import { Pill, Stars } from "./Primitives";

type Props = {
  order: DealOrder;
  deal: DealCardData;
  onOpen: (order: DealOrder) => void;
  onMenu: (deal: DealCardData) => void;
  onRate: (deal: DealCardData, order: DealOrder) => void;
};

const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

function OrderRow({ order, deal, onOpen, onMenu, onRate }: Props) {
  const t = useTheme();
  const ui = orderStatusUi(order.status, order.statusLabel);
  const cancelled = order.status === "cancelled";
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onOpen(order)}
      accessibilityRole="button"
      accessibilityLabel={`${deal.title}, order ${order.id}, ${ui.label}. Open order details`}
      style={[styles.card, { backgroundColor: t.colors.surface, borderColor: t.isDark ? t.colors.border : "#EBEEF2" }]}
    >
      <View style={styles.top}>
        {deal.thumbnail ? (
          <Image source={{ uri: deal.thumbnail }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, { backgroundColor: t.colors.brandWeak, alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="pricetag-outline" size={22} color={t.colors.brandDark} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.titleLine}>
            <Text style={[styles.title, { color: t.colors.text }]} numberOfLines={2}>
              {deal.title}
            </Text>
            {/* The menu keeps cancel / report / share; it is a separate touch target from the card. */}
            <TouchableOpacity onPress={() => onMenu(deal)} hitSlop={10} accessibilityRole="button" accessibilityLabel="More options">
              <Ionicons name="ellipsis-vertical" size={18} color={t.colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.meta, { color: t.colors.secondaryText }]} numberOfLines={1}>
            Order ID #{order.id}
          </Text>
          <View style={styles.statusLine}>
            <Pill label={ui.label} tone={ui.tone} />
            <Text style={[styles.total, { color: t.colors.text }]}>{formatMoney(order.total, { fixed: true })}</Text>
          </View>
        </View>
      </View>

      {/* 2x2 info grid: one light background, equal columns, small icons (no per-cell borders). */}
      <View style={[styles.grid, { backgroundColor: t.isDark ? t.colors.surfaceAlt : "#F6F7F9" }]}>
        <View style={styles.gridRow}>
          <Cell icon="calendar-outline" label="Order Date" value={fmtDate(order.orderedAt)} />
          <Cell icon="cube-outline" label="Quantity" value={`${order.quantity} ${deal.unitLabel}`} />
        </View>
        <View style={styles.gridRow}>
          <Cell icon="pricetag-outline" label="Deal Price" value={formatMoney(order.unitPrice, { fixed: true })} sub={`per ${deal.unitLabel}`} />
          {cancelled ? (
            order.cancelledAt ? <Cell icon="close-circle-outline" label="Cancelled On" value={fmtDate(order.cancelledAt)} /> : <View style={styles.cell} />
          ) : (
            <Cell icon="bicycle-outline" label="Est. Delivery" value={formatYmd(deal.estimatedDeliveryDate)} accent />
          )}
        </View>
      </View>

      {cancelled && order.cancelReason ? (
        <Text style={[styles.reason, { color: "#B91C1C" }]} numberOfLines={3}>
          Reason: {order.cancelReason}
        </Text>
      ) : null}
      {order.rating ? (
        <View style={[styles.line, { marginTop: 8 }]}>
          <Text style={[styles.meta, { color: t.colors.secondaryText }]}>Your rating</Text>
          <Stars value={order.rating.stars} size={16} />
        </View>
      ) : null}

      {order.canRate ? (
        <View style={{ marginTop: 10 }}>
          <ActionButton title="Rate Seller" variant="primary" size="sm" fullWidth onPress={() => onRate(deal, order)} />
        </View>
      ) : null}

      <TouchableOpacity
        onPress={() => onOpen(order)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="View Order Details"
        style={[styles.detailsBtn, { borderColor: t.colors.brandDark }]}
      >
        <Text style={[styles.detailsText, { color: t.colors.brandDark }]}>View Order Details</Text>
        <Ionicons name="arrow-forward" size={16} color={t.colors.brandDark} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

function Cell({ icon, label, value, sub, accent }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; sub?: string; accent?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.cell}>
      <Ionicons name={icon} size={16} color={accent ? t.colors.brandDark : t.colors.secondaryText} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.meta, { color: t.colors.secondaryText }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.cellValue, { color: accent ? t.colors.brandDark : t.colors.text }]} numberOfLines={2}>
          {value}
        </Text>
        {sub ? (
          <Text style={[styles.meta, { color: t.colors.secondaryText }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default memo(OrderRow);

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 10, padding: 12, borderWidth: 1, borderRadius: 14, shadowColor: "#0F172A", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  top: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  thumb: { width: 60, height: 60, borderRadius: 12, overflow: "hidden" },
  titleLine: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  title: { flex: 1, fontSize: 15, lineHeight: 20, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  statusLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 4 },
  total: { fontSize: 16, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  meta: { fontSize: 12.5, lineHeight: 18, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  grid: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 10, marginTop: 10, rowGap: 10 },
  gridRow: { flexDirection: "row", gap: 10 },
  cell: { flex: 1, flexDirection: "row", gap: 6, minWidth: 0 },
  cellValue: { fontSize: 13, lineHeight: 18, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  reason: { fontSize: 12.5, lineHeight: 18, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", marginTop: 8 },
  detailsBtn: { height: 38, borderRadius: 10, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10 },
  detailsText: { fontSize: 13.5, letterSpacing: 0.3, fontFamily: "Roboto_700Bold" },
  line: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
});
