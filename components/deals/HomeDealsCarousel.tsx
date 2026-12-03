// Home strip: active wholesale deals of the viewer's society (GET /api/deals?tab=active). Replaces the
// legacy `/api/wholesale-deal` carousel. Renders nothing while loading or when there is nothing to show,
// so it never leaves an empty block on Home; a tap opens the new Deal Details screen.

import { formatPercent, formatMoney } from "@/lib/dealMoney";
import { dealProgress } from "@/lib/dealUi";
import { dealRoutes } from "@/lib/dealRoutes";
import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { homeKey, selectList, useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import type { DealCardData } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { memo, useCallback, useEffect } from "react";
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { ProgressBar } from "./Primitives";

const KEY = homeKey("active", "");
const GUTTER = 11;
const GAP = 12;
const Separator = () => <View style={{ width: GAP }} />;

const Card = memo(function Card({ deal, width }: { deal: DealCardData; width: number }) {
  const t = useTheme();
  const discount = formatPercent(deal.discountPercent);
  return (
    <Pressable
      onPress={() => router.push(dealRoutes.details(deal.id))}
      accessibilityRole="button"
      accessibilityLabel={`${deal.title}, ${formatMoney(deal.dealPrice)}`}
      style={[styles.card, { width, backgroundColor: t.colors.surface, borderColor: t.isDark ? t.colors.border : "#EBEEF2" }]}
    >
      <View style={[styles.image, { backgroundColor: t.colors.brandWeak }]}>
        {deal.thumbnail ? (
          <Image source={{ uri: deal.thumbnail, cacheKey: stableImageCacheKey(deal.thumbnail) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="pricetag-outline" size={30} color={t.colors.brandDark} />
          </View>
        )}
        {discount ? (
          <View style={[styles.badge, { backgroundColor: t.colors.brand }]}>
            <Text style={[styles.badgeText, { color: t.colors.onBrand }]}>{discount} off</Text>
          </View>
        ) : null}
      </View>
      <View style={{ padding: 12, gap: 6 }}>
        <Text numberOfLines={1} style={[styles.title, { color: t.colors.text }]}>
          {deal.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <Text style={[styles.price, { color: t.colors.brandDark }]}>{formatMoney(deal.dealPrice)}</Text>
          <Text style={[styles.meta, { color: t.colors.secondaryText, textDecorationLine: "line-through" }]}>{formatMoney(deal.marketPrice)}</Text>
          <Text style={[styles.meta, { color: t.colors.secondaryText }]}>/ {deal.unitLabel}</Text>
        </View>
        <ProgressBar percent={dealProgress(deal)} />
        <Text style={[styles.meta, { color: t.colors.secondaryText }]}>
          {deal.remainingUnits} {deal.remainingUnits === 1 ? "unit" : "units"} left
        </Text>
      </View>
    </Pressable>
  );
});

export default function HomeDealsCarousel() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const list = useDealsStore(selectList<DealCardData>(KEY));
  const loadHome = useDealsStore((s) => s.loadHome);

  useEffect(() => {
    if (list.status === "idle") void loadHome("active", "", "initial");
  }, [list.status, loadHome]);

  // Same 16px gutter as the feed cards (the Home header wrapper already contributes 5px), one card width for all.
  const cardWidth = Math.round(Math.min(width * 0.7, 300));
  const renderItem = useCallback(({ item }: { item: DealCardData }) => <Card deal={item} width={cardWidth} />, [cardWidth]);
  if (!list.items.length) return null;

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={[styles.heading, { color: t.colors.textPrimary }]}>Wholesale deals</Text>
        <Pressable onPress={() => router.push(dealRoutes.home)} hitSlop={8} accessibilityRole="button" accessibilityLabel="See all deals">
          <Text style={[styles.meta, { color: t.colors.brand }]}>See all</Text>
        </Pressable>
      </View>
      <FlatList
        data={list.items.slice(0, 8)}
        keyExtractor={(d) => String(d.id)}
        renderItem={renderItem}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        snapToInterval={cardWidth + GAP}
        decelerationRate="fast"
        ItemSeparatorComponent={Separator}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, marginBottom: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: GUTTER },
  listContent: { paddingHorizontal: GUTTER },
  heading: { fontSize: 16, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden", height: 232 },
  image: { height: 110 },
  badge: { position: "absolute", top: 8, left: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontFamily: "Roboto_700Bold", letterSpacing: 0.3 },
  title: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  price: { fontSize: 18, fontFamily: "Roboto_700Bold" },
  meta: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
});
