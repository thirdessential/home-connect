// Compact "My Deals" row. Mirrors the Events list row (thumbnail, title + status badge, meta lines, chevron) and
// shows the joined count as `ordered/max Joined` from the server's DealCard. Tapping opens the deal's management
// dashboard (the server re-checks ownership/permissions there).

import { Pill } from "@/components/deals/Primitives";
import { formatYmd } from "@/lib/dealForm";
import { dealStatusUi } from "@/lib/dealUi";
import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { useTheme } from "@/theme/theme";
import type { DealCardData } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { memo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = { deal: DealCardData; onPress: (deal: DealCardData) => void };

function MyDealRow({ deal, onPress }: Props) {
  const t = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const status = dealStatusUi(deal.status, deal.statusLabel);
  const cover = deal.thumbnail && failed !== deal.thumbnail ? deal.thumbnail : null;
  const joined = `${deal.orderedUnits ?? 0}/${deal.maxUnits ?? 0} Joined`;
  return (
    <TouchableOpacity
      style={[styles.row, { backgroundColor: t.colors.surface, borderColor: t.colors.border }]}
      onPress={() => onPress(deal)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${deal.title}, ${status.label}, ${joined}. Open deal management`}
    >
      {cover ? (
        <Image source={{ uri: cover, cacheKey: stableImageCacheKey(cover) }} style={styles.thumb} contentFit="cover" onError={() => setFailed(cover)} />
      ) : (
        <View style={[styles.thumb, styles.thumbFallback, { backgroundColor: t.colors.white }]}>
          <Ionicons name="pricetags-outline" size={22} color={t.colors.textSecondary} />
        </View>
      )}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text style={[styles.title, { color: t.colors.textPrimary }]} numberOfLines={1}>
            {deal.title || "Untitled deal"}
          </Text>
          <Pill label={status.label} tone={status.tone} />
        </View>
        {deal.orderDeadlineDate ? (
          <Text style={[styles.meta, { color: t.colors.textSecondary }]} numberOfLines={1}>
            Order by {formatYmd(deal.orderDeadlineDate)}
          </Text>
        ) : null}
        <Text style={[styles.meta, { color: t.colors.textSecondary }]} numberOfLines={1}>
          {joined} • {deal.buyerCount ?? 0} {deal.buyerCount === 1 ? "buyer" : "buyers"}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={t.colors.textSecondary} />
    </TouchableOpacity>
  );
}

export default memo(MyDealRow);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginBottom: 10, padding: 12, borderWidth: 1, borderRadius: 14 },
  thumb: { width: 64, height: 64, borderRadius: 12, overflow: "hidden" },
  thumbFallback: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, gap: 2 },
  titleLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  meta: { fontSize: 12.5, lineHeight: 18, letterSpacing: 0.2, fontFamily: "Roboto_400Regular" },
});
