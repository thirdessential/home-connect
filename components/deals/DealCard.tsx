// Deal card used by Deals Home and My Deals. Layout follows the approved reference card: 16:9 photo with the
// status badge (top-left), three-dots (top-right), creator + posted time + "Within Society" over the bottom
// gradient; then title, description, one compact price row, deadline / delivery rows, order progress with a
// Minimum Goal marker, a full-width CTA and the shared Like / Comment / Share footer. Presentation only: every
// label and CTA state comes from the server's DealCard through lib/dealUi, and every action is a callback.

import FeedCard from "@/components/home/FeedCard";
import UserAvatar from "@/components/UI/UserAvatar";
import { formatPostTime } from "@/lib/dateTime";
import { formatYmd } from "@/lib/dealForm";
import { formatMoney, formatPercent } from "@/lib/dealMoney";
import FeedActions from "@/components/home/FeedActions";
import { dealShareBody, dealShareLink } from "@/lib/dealShareText";
import { dealCta, dealStatusUi, deadlineCountdown } from "@/lib/dealUi";
import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { useTheme } from "@/theme/theme";
import type { DealCardData } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useCallback, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = {
  deal: DealCardData;
  onOpen: (deal: DealCardData) => void;
  onMenu: (deal: DealCardData) => void;
  onManage: (deal: DealCardData) => void;
  onViewOrder: (deal: DealCardData) => void;
  onLike: (deal: DealCardData) => void;
  onComment: (deal: DealCardData) => void;
  /** Extra content under the progress block. */
  footer?: ReactNode;
  /** Hides the CTA button (the host screen renders its own actions). */
  hideCta?: boolean;
};

const AMBER = "#F59E0B";
const DOT: Record<string, string> = { success: "#16A34A", info: "#2563EB", warning: AMBER, danger: "#DC2626", neutral: "#64748B" };
const cents = (v: string) => Math.round(Number(v) * 100);

/** Thin progress bar: amber until the Minimum Goal is reached, green after; a marker sits at the goal. */
function GoalBar({ ordered, min, max, active }: { ordered: number; min: number; max: number; active: boolean }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const frac = (n: number) => (max > 0 ? Math.min(1, Math.max(0, n / max)) : 0);
  const fill = !active ? "#94A3B8" : ordered >= min ? t.colors.brand : AMBER;
  const LABEL_W = 64;
  // Centre the "Min" label under the marker, but keep it clear of the "0" and "Max" labels.
  const labelLeft = Math.min(Math.max(frac(min) * w - LABEL_W / 2, 14), Math.max(14, w - LABEL_W - 30));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View style={[styles.track, { backgroundColor: t.isDark ? t.colors.border : "#E5E7EB" }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max, now: Math.min(ordered, max) }}>
        <View style={{ width: `${frac(ordered) * 100}%`, height: "100%", borderRadius: 999, backgroundColor: fill }} />
        <View style={[styles.marker, { left: `${frac(min) * 100}%`, backgroundColor: t.isDark ? t.colors.textPrimary : "#0F172A" }]} />
      </View>
      <View style={styles.scale}>
        <Text style={[styles.tiny, { color: t.colors.secondaryText }]}>0</Text>
        <Text style={[styles.tiny, styles.minLabel, { left: labelLeft, width: LABEL_W, color: t.colors.text }]} numberOfLines={1}>
          ▲ Min {min}
        </Text>
        <Text style={[styles.tiny, { color: t.colors.secondaryText }]}>Max {max}</Text>
      </View>
    </View>
  );
}

function DealCard({ deal, onOpen, onMenu, onManage, onViewOrder, onLike, onComment, footer, hideCta }: Props) {
  const t = useTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const status = dealStatusUi(deal.status, deal.statusLabel);
  const cta = dealCta(deal);
  const active = deal.status === "OPEN";
  const saving = Math.max(0, cents(deal.marketPrice) - cents(deal.dealPrice));
  const posted = deal.createdAt ? formatPostTime(deal.createdAt) : "";
  const hero = deal.thumbnail && failedUri !== deal.thumbnail ? deal.thumbnail : null;
  const countdown = deadlineCountdown(deal);
  const discount = formatPercent(deal.discountPercent);
  const goalMet = deal.orderedUnits >= deal.minGoal;
  const handleLike = useCallback(() => onLike(deal), [onLike, deal]);
  const handleComment = useCallback(() => onComment(deal), [onComment, deal]);

  const onCta = () => {
    if (cta.kind === "manage") onManage(deal);
    // Ordering happens on Deal Details (quantity, price, stock, deadline, delivery are all shown there).
    else if (cta.kind === "order" || cta.kind === "edit_order") onOpen(deal);
    else if (cta.kind === "view_order") onViewOrder(deal);
  };

  const statusBadge = (
    <View style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: DOT[status.tone] ?? DOT.neutral }]} />
      <Text style={styles.badgeText} numberOfLines={1}>
        {status.label}
      </Text>
    </View>
  );
  const menuBtn = (
    <TouchableOpacity onPress={() => onMenu(deal)} hitSlop={8} accessibilityRole="button" accessibilityLabel="More options" style={styles.menu}>
      <Ionicons name="ellipsis-vertical" size={16} color="#0F172A" />
    </TouchableOpacity>
  );
  const creator = (onImage: boolean) => (
    <>
      <UserAvatar uri={deal.creator.photoUrl} name={deal.creator.name} userId={deal.creator.id} size={onImage ? 36 : 32} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.creatorName, { color: onImage ? "#fff" : t.colors.text }]} numberOfLines={1}>
          {deal.creator.name}
        </Text>
        {posted ? <Text style={[styles.creatorTime, { color: onImage ? "rgba(255,255,255,0.85)" : t.colors.secondaryText }]}>{posted}</Text> : null}
      </View>
      <View style={[styles.scope, !onImage && { backgroundColor: t.colors.brandWeak }]}>
        <Text style={[styles.scopeText, !onImage && { color: t.colors.brandDark }]}>Within Society</Text>
      </View>
    </>
  );

  const ctaPrimary = cta.kind === "order" || cta.kind === "edit_order";

  return (
    <FeedCard padded={false} onPress={() => onOpen(deal)}>
      {hero ? (
        <View style={[styles.hero, { backgroundColor: t.colors.surfaceAlt }]}>
          <Image
            source={{ uri: hero, cacheKey: stableImageCacheKey(hero) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(deal.id)}
            transition={150}
            onError={() => setFailedUri(hero)}
          />
          <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.65)"]} style={styles.scrim} pointerEvents="none" />
          <View style={styles.heroTop}>
            {statusBadge}
            {menuBtn}
          </View>
          <View style={styles.heroBottom} pointerEvents="none">
            {creator(true)}
          </View>
        </View>
      ) : (
        // No product photo: same elements in a compact header (nothing is invented to fill the space).
        <View style={styles.plain}>
          <View style={styles.plainTop}>
            {statusBadge}
            {menuBtn}
          </View>
          <View style={styles.plainCreator}>{creator(false)}</View>
        </View>
      )}

      <View style={styles.body}>
        <Text style={[styles.title, { color: t.isDark ? t.colors.textPrimary : "#0F172A" }]} numberOfLines={2}>
          {deal.title}
        </Text>
        {deal.description ? (
          <Text style={[styles.desc, { color: t.colors.secondaryText }]} numberOfLines={1}>
            {deal.description}
          </Text>
        ) : null}

        <View style={[styles.priceBox, { backgroundColor: t.isDark ? t.colors.surfaceAlt : "#F0FAF4", borderColor: t.isDark ? t.colors.border : "#BFE5CC" }]}>
          <View style={styles.priceLeft}>
            <Text style={[styles.price, { color: t.colors.brandDark }]} numberOfLines={1}>
              {formatMoney(deal.dealPrice)}
            </Text>
            <Text style={[styles.mrp, { color: t.colors.secondaryText }]} numberOfLines={1}>
              {formatMoney(deal.marketPrice)}
            </Text>
          </View>
          {discount || saving > 0 ? (
            <View style={styles.priceRight}>
              {discount ? (
                <View style={[styles.discount, { backgroundColor: t.colors.brandDark }]}>
                  <Text style={styles.discountText}>{discount} OFF</Text>
                </View>
              ) : null}
              {saving > 0 ? (
                <Text style={[styles.save, { color: t.colors.brandDark }]} numberOfLines={1}>
                  Save {formatMoney(String(saving / 100))}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.rows}>
          <View style={styles.row}>
            <Ionicons name="time-outline" size={15} color={t.colors.secondaryText} />
            <Text style={[styles.rowText, { color: t.colors.text }]} numberOfLines={1}>
              {active ? `Order by ${formatYmd(deal.orderDeadlineDate)}${countdown ? ` · ${countdown}` : ""}` : `Orders closed · Delivery ${formatYmd(deal.estimatedDeliveryDate)}`}
            </Text>
          </View>
          <View style={styles.row}>
            <Ionicons name="navigate-outline" size={15} color={t.colors.secondaryText} />
            <Text style={[styles.rowText, { color: t.colors.text }]} numberOfLines={1}>
              Doorstep Delivery · Cash on Delivery
            </Text>
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <View style={styles.progressHeader}>
            <Text style={[styles.rowText, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{deal.orderedUnits} ordered</Text>
            <Text style={[styles.rowText, { color: t.colors.secondaryText }]} numberOfLines={1}>
              {deal.flags.soldOut ? (
                <Text style={{ color: AMBER, fontFamily: "Roboto_700Bold" }}>Sold out </Text>
              ) : active ? (
                <Text style={{ color: goalMet ? t.colors.brand : "#B45309", fontFamily: "Roboto_700Bold" }}>{deal.remainingUnits} remaining </Text>
              ) : null}
              (Max {deal.maxUnits})
            </Text>
          </View>
          <GoalBar ordered={deal.orderedUnits} min={deal.minGoal} max={deal.maxUnits} active={active} />
        </View>

        {footer}

        {!hideCta ? (
          <View style={{ gap: 4 }}>
            <Pressable
              onPress={onCta}
              disabled={cta.disabled}
              accessibilityRole="button"
              accessibilityLabel={cta.label}
              accessibilityState={{ disabled: cta.disabled }}
              style={[styles.cta, { backgroundColor: cta.disabled ? t.colors.surfaceAlt : ctaPrimary ? t.colors.brandDark : t.colors.brandWeak }]}
            >
              <Text style={[styles.ctaText, { color: cta.disabled ? t.colors.secondaryText : ctaPrimary ? "#FFFFFF" : t.colors.brandDark }]} numberOfLines={1}>
                {cta.label}
              </Text>
            </Pressable>
            {cta.disabled && cta.reason ? <Text style={[styles.tiny, { color: t.colors.secondaryText, textAlign: "center" }]}>{cta.reason}</Text> : null}
          </View>
        ) : null}
      </View>

      <FeedActions
        likeCount={deal.likeCount ?? 0}
        isLiked={!!deal.isLiked}
        commentCount={deal.commentCount ?? 0}
        shareTitle={deal.title}
        shareBody={dealShareBody(deal)}
        shareUrl={dealShareLink(deal)}
        onLike={handleLike}
        onComment={handleComment}
      />
    </FeedCard>
  );
}

export default memo(DealCard);

const styles = StyleSheet.create({
  hero: { width: "100%", aspectRatio: 16 / 9, borderTopLeftRadius: 15, borderTopRightRadius: 15, overflow: "hidden" },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" },
  heroTop: { position: "absolute", top: 10, left: 10, right: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroBottom: { position: "absolute", left: 12, right: 12, bottom: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  badge: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, maxWidth: "70%" },
  dot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { fontSize: 11, letterSpacing: 0.4, fontFamily: "Roboto_700Bold", color: "#0F172A", textTransform: "uppercase" },
  menu: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.95)" },
  creatorName: { fontSize: 14, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  creatorTime: { fontSize: 11, letterSpacing: 0.2, fontFamily: "Roboto_400Regular" },
  scope: { backgroundColor: "rgba(15,23,42,0.55)", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  scopeText: { color: "#fff", fontSize: 11, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  plain: { paddingHorizontal: 14, paddingTop: 12, gap: 10 },
  plainTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plainCreator: { flexDirection: "row", alignItems: "center", gap: 8 },
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, gap: 8 },
  title: { fontSize: 17, lineHeight: 23, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  desc: { fontSize: 13, lineHeight: 18, letterSpacing: 0.2, fontFamily: "Roboto_400Regular" },
  priceBox: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  priceLeft: { flexDirection: "row", alignItems: "baseline", gap: 8, flexShrink: 1 },
  priceRight: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  price: { fontSize: 24, lineHeight: 30, letterSpacing: 0.2, fontFamily: "Roboto_700Bold", flexShrink: 1 },
  mrp: { fontSize: 13, textDecorationLine: "line-through", fontFamily: "Roboto_400Regular", flexShrink: 1 },
  discount: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  discountText: { color: "#fff", fontSize: 11, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  save: { fontSize: 12, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  rows: { gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowText: { fontSize: 12.5, lineHeight: 18, letterSpacing: 0.2, fontFamily: "Roboto_400Regular", flexShrink: 1 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  track: { height: 5, borderRadius: 999, overflow: "visible", justifyContent: "center" },
  marker: { position: "absolute", width: 2, height: 13, top: -4, marginLeft: -1, borderRadius: 1 },
  scale: { flexDirection: "row", justifyContent: "space-between", marginTop: 6, height: 14 },
  minLabel: { position: "absolute", top: 0, textAlign: "center", fontFamily: "Roboto_700Bold" },
  tiny: { fontSize: 11, lineHeight: 14, letterSpacing: 0.2, fontFamily: "Roboto_400Regular" },
  cta: { height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  ctaText: { fontSize: 14, letterSpacing: 0.6, fontFamily: "Roboto_700Bold", textTransform: "uppercase" },
});
