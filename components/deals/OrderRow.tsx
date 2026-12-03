// One order in "My Orders": product, creator, order id, quantity, deal price, total payable, order date,
// delivery date and status. Tapping the card opens Order Details (never the deal directly); cancel / report /
// share live in the three-dots menu, which cannot trigger the card tap.

import UserAvatar from "@/components/UI/UserAvatar";
import FeedCard from "@/components/home/FeedCard";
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
  return (
    <FeedCard onPress={() => onOpen(order)}>
      <View style={styles.top}>
        {deal.thumbnail ? (
          <Image source={{ uri: deal.thumbnail }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, { backgroundColor: t.colors.brandWeak, alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="pricetag-outline" size={22} color={t.colors.brandDark} />
          </View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.title, { color: t.colors.text }]} numberOfLines={2}>
            {deal.title}
          </Text>
          <View style={styles.creator}>
            <UserAvatar uri={deal.creator.photoUrl} name={deal.creator.name} userId={deal.creator.id} size={20} />
            <Text style={[styles.meta, { color: t.colors.secondaryText, flex: 1 }]} numberOfLines={1}>
              {deal.creator.name}
            </Text>
          </View>
          <Pill label={ui.label} tone={ui.tone} />
        </View>
        <TouchableOpacity onPress={() => onMenu(deal)} hitSlop={8} accessibilityRole="button" accessibilityLabel="More options">
          <Ionicons name="ellipsis-vertical" size={18} color={t.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View style={[styles.grid, { backgroundColor: t.colors.surfaceAlt }]}>
        <Cell label="Order ID" value={`#${order.id}`} />
        <Cell label="Order date" value={fmtDate(order.orderedAt)} />
        <Cell label="Quantity" value={`${order.quantity} ${deal.unitLabel}`} />
        <Cell label="Deal price" value={`${formatMoney(order.unitPrice, { fixed: true })} / ${deal.unitLabel}`} />
        <Cell label="Total payable" value={formatMoney(order.total, { fixed: true })} strong />
        <Cell label="Estimated delivery" value={formatYmd(deal.estimatedDeliveryDate)} />
      </View>

      {order.rating ? (
        <View style={styles.rated}>
          <Text style={[styles.meta, { color: t.colors.secondaryText }]}>Your rating</Text>
          <Stars value={order.rating.stars} size={16} />
        </View>
      ) : null}

      {order.canRate ? (
        <View style={styles.actions}>
          <ActionButton title="Rate Seller" variant="secondary" size="sm" fullWidth={false} onPress={() => onRate(deal, order)} />
        </View>
      ) : null}
    </FeedCard>
  );
}

function Cell({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.cell}>
      <Text style={[styles.meta, { color: t.colors.secondaryText }]}>{label}</Text>
      <Text style={[styles.value, { color: strong ? t.colors.brandDark : t.colors.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

export default memo(OrderRow);

const styles = StyleSheet.create({
  top: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  title: { fontSize: 16, lineHeight: 22, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  creator: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { fontSize: 12, lineHeight: 18, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  grid: { flexDirection: "row", flexWrap: "wrap", borderRadius: 12, padding: 10, rowGap: 10 },
  cell: { width: "50%", paddingRight: 8 },
  value: { fontSize: 14, lineHeight: 20, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  rated: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
