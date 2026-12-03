// Deal Details: gallery, description, creator, price & stock progress, ordering availability, the
// viewer's own order (rate / report issue; edit and cancel live in the three-dots menu), delivery & cancellation
// info, delivery-extension history and trust guarantees. Everything comes from GET /api/deals/:id.

import { Pill, ProgressBar, Section, DealsHeader, IconButton, InfoRow, Stars } from "@/components/deals/Primitives";
import { ListError } from "@/components/deals/ListStates";
import LinkText from "@/components/UI/LinkText";
import UserAvatar from "@/components/UI/UserAvatar";
import Skeleton from "@/components/UI/Skeleton";
import ImageViewerModal from "@/components/UI/ImageViewerModal";
import ActionButton from "@/components/inputs/ActionButton";
import { useDealActions } from "@/hooks/useDealActions";
import { formatYmd } from "@/lib/dealForm";
import { dealRoutes } from "@/lib/dealRoutes";
import { formatMoney, formatPercent } from "@/lib/dealMoney";
import { dealCta, dealIndicators, dealProgress, dealStatusUi, deadlineCountdown, isActiveOrder, orderStatusUi, trustBadges } from "@/lib/dealUi";
import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { selectDeal, selectDetailMeta, useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ROLE_LABEL: Record<string, string> = { resident: "Resident", business: "Business", admin: "Admin", super_admin: "Admin" };

export default function DealDetailsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { dealId } = useLocalSearchParams<{ dealId?: string }>();
  const id = Array.isArray(dealId) ? dealId[0] : dealId;

  const deal = useDealsStore(selectDeal(id));
  const meta = useDealsStore(selectDetailMeta(id));
  const loadDeal = useDealsStore((s) => s.loadDeal);
  const actions = useDealActions();

  const [heroIndex, setHeroIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [footerH, setFooterH] = useState(96);

  useEffect(() => {
    if (id) void loadDeal(id);
  }, [id, loadDeal]);

  // Back from another screen (order sheet, manage page...): quietly re-read so numbers are current.
  useFocusEffect(
    useCallback(() => {
      if (id && useDealsStore.getState().details[id]) void useDealsStore.getState().loadDeal(id, { silent: true });
    }, [id]),
  );

  const onRefresh = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    await loadDeal(id, { silent: true });
    setRefreshing(false);
  }, [id, loadDeal]);

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace(dealRoutes.home)), []);

  if (!id || (!deal && (meta.notFound || meta.error))) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Deal Details" onBack={goBack} />
        {meta.notFound || !id ? (
          <View style={styles.center}>
            <Ionicons name="alert-circle-outline" size={56} color={t.colors.secondaryText} />
            <Text style={[t.typography.h5, { color: t.colors.text, fontFamily: "Roboto_700Bold", marginTop: 12 }]}>Deal not available</Text>
            <Text style={[t.typography.body, { color: t.colors.secondaryText, textAlign: "center", marginTop: 4 }]}>
              This deal may have been removed or isn&apos;t available to your account.
            </Text>
          </View>
        ) : (
          <ListError message={meta.error ?? "Couldn't load this deal."} onRetry={() => id && void loadDeal(id)} />
        )}
      </View>
    );
  }

  if (!deal) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Deal Details" onBack={goBack} />
        <View style={{ padding: 16, gap: 14 }} accessibilityLabel="Loading deal">
          <Skeleton height={190} borderRadius={16} />
          <Skeleton width="80%" height={26} />
          <Skeleton height={60} />
          <Skeleton height={120} borderRadius={16} />
        </View>
      </View>
    );
  }

  const status = dealStatusUi(deal.status, deal.statusLabel);
  const indicators = dealIndicators(deal);
  const cta = dealCta(deal);
  const progress = dealProgress(deal);
  const active = deal.status === "OPEN";
  const gallery = deal.images.filter(Boolean).slice(0, 5);
  const myOrder = isActiveOrder(deal.myOrder) ? deal.myOrder : null;
  const orderUi = myOrder ? orderStatusUi(myOrder.status, myOrder.statusLabel) : null;
  const discount = formatPercent(deal.discountPercent);
  const countdown = deadlineCountdown(deal);
  const trust = trustBadges(deal.trust);
  const needsMore = Math.max(0, deal.minGoal - deal.orderedUnits);
  const showFooterCta = !(cta.kind === "view_order" && myOrder);
  // Creator management lives in the three-dots menu and Manage Deal, never as buttons on this page.
  const hasFooter = cta.kind !== "manage";

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.white }}>
      <DealsHeader
        title="Deal Details"
        onBack={goBack}
        right={
          <>
            <IconButton icon="share-outline" label="Share deal" onPress={() => actions.openShare(deal)} />
            <IconButton icon="ellipsis-vertical" label="More options" onPress={() => actions.openMenu(deal)} />
          </>
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: (hasFooter ? footerH : 0) + insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.brandDark} />}
      >
        {/* Gallery */}
        <View style={[styles.hero, { backgroundColor: t.colors.surfaceAlt, width: width - 32, height: ((width - 32) * 9) / 16 }]}>
          {gallery.length > 0 ? (
            <>
              <FlatList
                data={gallery}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                keyExtractor={(u, i) => `${u}-${i}`}
                onMomentumScrollEnd={(ev) => setHeroIndex(Math.round(ev.nativeEvent.contentOffset.x / (width - 32)))}
                renderItem={({ item, index }) => (
                  <Pressable onPress={() => setViewer(index)}>
                    <Image
                      source={{ uri: item, cacheKey: stableImageCacheKey(item) }}
                      style={{ width: width - 32, height: ((width - 32) * 9) / 16 }}
                      contentFit="cover"
                      transition={150}
                    />
                  </Pressable>
                )}
              />
              {gallery.length > 1 ? (
                <View style={styles.dots} pointerEvents="none">
                  {gallery.map((_, i) => (
                    <View key={i} style={[styles.dot, i === heroIndex && { width: 18, backgroundColor: t.colors.brand }]} />
                  ))}
                </View>
              ) : null}
            </>
          ) : (
            <LinearGradient colors={[t.colors.brand, t.colors.brandDark]} style={[StyleSheet.absoluteFill, styles.center]}>
              <Ionicons name="pricetag-outline" size={56} color={t.colors.onBrand} />
            </LinearGradient>
          )}
        </View>

        {/* Title block */}
        <View style={{ gap: 8 }}>
          <View style={styles.pillRow}>
            <Pill label={status.label} tone={status.tone} />
            {indicators.map((i) => (
              <Pill key={i.key} label={i.label} tone={i.tone} icon={i.key === "goalMet" ? "checkmark-circle" : "alert-circle"} />
            ))}
          </View>
          <Text style={[t.typography.h3, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{deal.title}</Text>
          <View style={styles.priceRow}>
            <Text style={[styles.price, { color: t.colors.brandDark }]}>{formatMoney(deal.dealPrice)}</Text>
            <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>/ {deal.unitLabel}</Text>
            <Text style={[t.typography.body, { color: t.colors.secondaryText, textDecorationLine: "line-through" }]}>{formatMoney(deal.marketPrice)}</Text>
            {discount ? <Pill label={`${discount} off`} tone="success" /> : null}
          </View>
          {!!deal.description && (
            <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>
              <LinkText text={deal.description} linkColor={t.colors.brand} />
            </Text>
          )}
        </View>

        {/* Creator */}
        <View style={styles.creatorRow}>
          <UserAvatar uri={deal.creator.photoUrl} name={deal.creator.name} userId={deal.creator.id} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Proposed by</Text>
            <Text style={[t.typography.h5, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]} numberOfLines={1}>
              {deal.creator.name}
            </Text>
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
              {ROLE_LABEL[deal.creator.role] ?? "Neighbour"}
              {deal.society?.name ? ` · ${deal.society.name}` : ""}
            </Text>
          </View>
          {deal.creator.rating ? (
            <View style={{ alignItems: "flex-end", gap: 2 }}>
              <Stars value={deal.creator.rating.average} size={14} />
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
                {deal.creator.rating.average.toFixed(1)} ({deal.creator.rating.count})
              </Text>
            </View>
          ) : null}
        </View>

        {/* Progress */}
        <Section title="Deal progress">
          <View style={styles.statsRow}>
            <Stat label="Min goal" value={`${deal.minGoal}`} />
            <Stat label="Ordered" value={`${deal.orderedUnits}`} />
            <Stat label="Remaining" value={`${deal.remainingUnits}`} emphasis={deal.remainingUnits > 0} />
          </View>
          <ProgressBar percent={progress} active={active} height={8} />
          <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
            {deal.flags.goalMet
              ? "Minimum goal reached."
              : `${needsMore} more ${needsMore === 1 ? "unit" : "units"} needed to reach the goal.`}{" "}
            Goal and cap count units, not buyers ({deal.buyerCount} {deal.buyerCount === 1 ? "buyer" : "buyers"} so far).
          </Text>
        </Section>

        {/* Ordering availability */}
        <Section title="Ordering">
          <InfoRow icon="time-outline" label="Order deadline" value={`${formatYmd(deal.orderDeadlineDate)}${countdown && active ? ` · ${countdown}` : ""}`} />
          <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Orders close at the end of the day (11:59 PM IST).</Text>
          {deal.viewer.canOrder ? (
            <Text style={[t.typography.body, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>You can order this deal.</Text>
          ) : (
            <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>{cta.kind === "blocked" ? cta.reason : "Ordering isn't available right now."}</Text>
          )}
        </Section>

        {/* My order */}
        {myOrder && orderUi ? (
          <Section title="Your order">
            <View style={styles.rowBetween}>
              <Pill label={orderUi.label} tone={orderUi.tone} />
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{orderUi.delivery}</Text>
            </View>
            <InfoRow label="Quantity" value={`${myOrder.quantity} × ${deal.unitLabel} at ${formatMoney(myOrder.unitPrice)}`} />
            <InfoRow label="Total payable (Cash on Delivery)" value={formatMoney(myOrder.total, { fixed: true })} valueColor={t.colors.brandDark} />
            {Number(myOrder.savings) > 0 ? <InfoRow label="You save" value={formatMoney(myOrder.savings, { fixed: true })} /> : null}
            <InfoRow icon="location-outline" label="Delivery address" value={myOrder.deliveryAddress?.text || null} />
            {myOrder.rating ? (
              <View style={{ gap: 4 }}>
                <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Your rating</Text>
                <Stars value={myOrder.rating.stars} size={18} />
                {myOrder.rating.feedback ? <Text style={[t.typography.body, { color: t.colors.text }]}>{myOrder.rating.feedback}</Text> : null}
              </View>
            ) : null}
            <View style={styles.actionRow}>
              {myOrder.canEditQuantity && deal.viewer.canOrder ? <ActionButton title="Edit Order" variant="secondary" size="sm" fullWidth={false} onPress={() => actions.startOrder(deal)} /> : null}
              {myOrder.canRate ? <ActionButton title="Rate Seller" variant="secondary" size="sm" fullWidth={false} onPress={() => actions.rate(deal, myOrder)} /> : null}
              {myOrder.canReportIssue ? <ActionButton title="Report Issue" variant="outline" size="sm" fullWidth={false} onPress={() => actions.reportIssue(deal)} /> : null}
            </View>
          </Section>
        ) : null}

        {/* Delivery */}
        <Section title="Delivery">
          <InfoRow icon="calendar-outline" label="Estimated delivery" value={formatYmd(deal.estimatedDeliveryDate)} />
          {deal.deliveryExtensionCount > 0 ? <InfoRow label="Originally planned" value={formatYmd(deal.originalDeliveryDate)} /> : null}
          <InfoRow icon="home-outline" label="Delivery" value="Doorstep delivery · Cash on Delivery" />
          <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
            You can cancel your participation only before the deal is confirmed. After that, orders are fulfilled by the seller.
          </Text>
          {deal.flags.deliveryOverdue ? <Pill label="Delivery overdue" tone="warning" icon="time-outline" /> : null}
        </Section>

        {deal.status === "CANCELLED" && deal.cancellation ? (
          <Section title="Cancellation">
            <InfoRow icon="close-circle-outline" label="Reason" value={deal.cancellation.reason || "No reason given"} />
            <InfoRow label="Cancelled on" value={deal.cancellation.cancelledAt ? new Date(deal.cancellation.cancelledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null} />
          </Section>
        ) : null}

        {deal.extensions?.length ? (
          <Section title="Delivery date changes">
            {deal.extensions.map((e, i) => (
              <View key={`${e.createdAt}-${i}`} style={{ gap: 2 }}>
                <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>
                  {formatYmd(e.previousDate)} → {formatYmd(e.newDate)}
                </Text>
                <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{e.reason}</Text>
              </View>
            ))}
          </Section>
        ) : null}

        {/* Trust */}
        <Section title="Trust guarantees">
          {trust.map((b) => (
            <View key={b.key} style={styles.trustRow}>
              <Ionicons name={b.icon as keyof typeof Ionicons.glyphMap} size={20} color={t.colors.brandDark} />
              <Text style={[t.typography.body, { color: t.colors.text, flex: 1 }]}>{b.label}</Text>
              <Ionicons name="checkmark-circle" size={18} color={t.colors.brand} />
            </View>
          ))}
        </Section>

        {deal.ratingsSummary ? (
          <Section title="Seller ratings on this deal">
            <View style={styles.rowBetween}>
              <Stars value={deal.ratingsSummary.average} size={18} />
              <Text style={[t.typography.body, { color: t.colors.text }]}>
                {deal.ratingsSummary.average.toFixed(1)} · {deal.ratingsSummary.count} {deal.ratingsSummary.count === 1 ? "rating" : "ratings"}
              </Text>
            </View>
          </Section>
        ) : null}
      </ScrollView>

      {/* Footer CTA */}
      {hasFooter ? (
      <View
        onLayout={(e) => setFooterH(e.nativeEvent.layout.height)}
        style={[styles.footer, { backgroundColor: t.colors.white, borderColor: t.colors.border, paddingBottom: insets.bottom + 12 }]}
      >
        {showFooterCta ? (
          <ActionButton
            title={cta.label}
            onPress={() => {
              if (cta.kind === "order" || cta.kind === "edit_order") actions.startOrder(deal);
              else if (cta.kind === "view_order") actions.openMyOrder(deal);
            }}
            disabled={cta.disabled}
            size="lg"
            fullWidth
            containerStyle={cta.disabled ? undefined : { backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }}
          />
        ) : (
          <ActionButton title="View My Order" variant="outline" size="lg" fullWidth onPress={() => actions.openMyOrder(deal)} />
        )}
        {cta.kind === "blocked" ? (
          <View style={{ gap: 6, marginTop: 6 }}>
            <Text style={[t.typography.small, { color: t.colors.secondaryText, textAlign: "center" }]}>{cta.reason}</Text>
            {deal.viewer.orderBlockCode === "NO_DELIVERY_ADDRESS" ? (
              <ActionButton title="Complete Profile" variant="outline" size="sm" fullWidth={false} onPress={() => router.push(dealRoutes.editProfile)} />
            ) : null}
          </View>
        ) : null}
      </View>
      ) : null}

      <ImageViewerModal images={gallery} initialIndex={viewer ?? 0} visible={viewer !== null} onClose={() => setViewer(null)} />
      {actions.element}
    </View>
  );
}

function Stat({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[t.typography.h4, { color: emphasis ? t.colors.brandDark : t.colors.text, fontFamily: "Roboto_700Bold" }]}>{value}</Text>
      <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  hero: { borderRadius: 16, overflow: "hidden" },
  dots: { position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.7)" },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, rowGap: 4 },
  price: { fontSize: 26, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  creatorRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statsRow: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 10, backgroundColor: "rgba(148,163,184,0.12)" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
});
