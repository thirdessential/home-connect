import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { buildShareUrl } from "@/lib/links";
import UserAvatar from "@/components/UI/UserAvatar";
import { eventCardBadge, eventCardState, eventProgress, type EventCardBadge } from "@/lib/eventCardUi";
import { useTheme } from "@/theme/theme";
import { HomeFeedItem } from "@/types/homeFeed.type";
import { CalendarDays, ChevronRight, CircleCheck, Clock, Heart, Lock, MessageSquare, Navigation, Settings, Share2 } from "lucide-react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useCallback, useState } from "react";
import { Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useToast } from "@/components/common/Toast";
import { hapticLight } from "@/lib/haptics";
import FeedCardHeader from "./FeedCardHeader";
import { Ionicons } from "@expo/vector-icons";

// Slate-400: the "inactive" icon / progress colour (completed, ongoing, full, closed).
const MUTED = "#94A3B8";
const LIKED = "#c1121f";

type Props = {
  item: HomeFeedItem;
  onLike: () => void;
  onComment: () => void;
  onRsvp: () => void;
  onSeeAll: () => void;
  onMore: () => void;
  onOpen: () => void;
};

const MetaChip = ({ icon: Icon, label, iconColor }: { icon: any; label: string; iconColor: string }) => {
  const t = useTheme();
  return (
    <View style={styles.metaItem}>
      <Icon size={16} strokeWidth={1.75} color={iconColor} />
      <Text style={[styles.metaText, { color: t.colors.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

/** Status pill. Green/white for OPEN, light grey/slate for COMPLETED; translucent over a photo. */
const StatusPill = ({ badge, onImage }: { badge: EventCardBadge; onImage: boolean }) => {
  const t = useTheme();
  const palette = {
    brand: { bg: t.colors.brand, fg: t.colors.onBrand },
    warning: { bg: "#F59E0B", fg: "#1F1300" },
    danger: { bg: "#DC2626", fg: "#FFFFFF" },
    neutral: onImage
      ? { bg: "rgba(241,245,249,0.88)", fg: "#334155" }
      : { bg: t.isDark ? "#334155" : "#E2E8F0", fg: t.isDark ? "#E2E8F0" : "#334155" },
  }[badge.tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]} accessibilityLabel={`Status: ${badge.label}`}>
      <Text style={[styles.pillText, { color: palette.fg }]} numberOfLines={1}>
        {badge.label}
      </Text>
    </View>
  );
};

/** Category pill. The label is whatever the API sends — nothing is hardcoded per category. */
const CategoryPill = ({ label, onImage }: { label: string; onImage: boolean }) => {
  const t = useTheme();
  const style = onImage
    ? { backgroundColor: "rgba(255,255,255,0.82)", borderColor: "transparent" }
    : t.isDark
      ? { backgroundColor: "rgba(245,158,11,0.16)", borderColor: "rgba(245,158,11,0.35)" }
      : { backgroundColor: "#FEF3C7", borderColor: "#FDE68A" };
  const color = onImage ? "#334155" : t.isDark ? "#FBBF24" : "#92400E";
  return (
    <View style={[styles.categoryPill, style]}>
      <Text style={[styles.categoryText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const MoreButton = ({ onPress, onImage }: { onPress: () => void; onImage: boolean }) => {
  const t = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      style={[styles.more, onImage && styles.moreOnImage]}
      accessibilityRole="button"
      accessibilityLabel="More options"
    >
      <Ionicons name="ellipsis-vertical" size={onImage ? 16 : 18} color={onImage ? "#FFFFFF" : t.colors.textSecondary} />
    </TouchableOpacity>
  );
};

/**
 * Event card. With a photo: cover image with the status (top-left), category + ⋮ (top-right) and the
 * organizer (bottom-left) laid over it. Without one: a compact header row, no placeholder image.
 */
function EventFeedCard({ item, onLike, onComment, onRsvp, onSeeAll, onMore, onOpen }: Props) {
  const t = useTheme();
  // A photo that fails to load drops back to the compact header instead of leaving an empty box.
  // Keyed on the uri so a new image for the same card gets a fresh try.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const hasHero = !!item.image && failedUri !== item.image;
  const { show: showProgress, capacity, joined, fillPct, stillNeeded } = eventProgress(item);
  const { cta: reg, kind: ctaKind, active } = eventCardState(item, capacity > 0 ? "Join Event" : "RSVP");
  const badge = eventCardBadge(item);
  // Green only while the event is open and the viewer isn't locked out. Completed, ongoing,
  // cancelled, full and closed events render in muted slate.
  const accent = active ? t.colors.brand : MUTED;
  const titleColor = t.isDark ? t.colors.textPrimary : "#0F172A";
  const { showToast } = useToast();
  const handleShare = useCallback(async () => {
    hapticLight();
    try {
      await Share.share({
        title: item.title || "HomeConnect",
        message: [item.title, item.description, buildShareUrl("event", item.mysqlEventId, item.title), "Shared via HomeConnect"].filter(Boolean).join("\n\n"),
      });
    } catch {
      showToast("Couldn't open the share sheet. Please try again.", "error");
    }
  }, [item.title, item.description, item.mysqlEventId, showToast]);

  const primaryCta = ctaKind === "join";
  const ctaBg = primaryCta ? t.colors.brand : t.colors.surfaceAlt;
  const ctaText = primaryCta ? t.colors.onBrand : ctaKind === "locked" ? t.colors.textSecondary : t.colors.textPrimary;
  const CtaIcon =
    ctaKind === "organizer" ? Settings : ctaKind === "joined" ? CircleCheck : ctaKind === "locked" ? Lock : capacity > 0 ? ChevronRight : CircleCheck;
  const ctaIconColor = primaryCta ? t.colors.onBrand : ctaKind === "joined" && !reg.disabled ? t.colors.brand : t.colors.textSecondary;

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onOpen}
      style={[styles.card, { backgroundColor: t.colors.surface, borderColor: t.colors.border }]}
    >
      {hasHero ? (
        <View style={[styles.hero, { backgroundColor: t.colors.surfaceAlt }]}>
          <Image
            source={{ uri: item.image, cacheKey: stableImageCacheKey(item.image) }}
            style={styles.heroImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={item.id}
            transition={150}
            onError={() => setFailedUri(item.image ?? null)}
          />
          {/* Subtle bottom scrim — only enough to keep the organizer line readable. */}
          <LinearGradient
            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.62)"]}
            style={styles.scrim}
            pointerEvents="none"
          />
          <View style={styles.heroTop}>
            <View style={styles.heroTopLeft}>{!!badge && <StatusPill badge={badge} onImage />}</View>
            <View style={styles.heroTopRight}>
              {!!item.category && <CategoryPill label={item.category} onImage />}
              <MoreButton onPress={onMore} onImage />
            </View>
          </View>
          <View style={styles.heroBottom}>
            <FeedCardHeader author={item.author} meta={item.meta} isPublic={false} onImage showMore={false} />
          </View>
        </View>
      ) : (
        <View style={styles.plainHeader}>
          <View style={styles.plainAuthor}>
            <FeedCardHeader author={item.author} meta={item.meta} isPublic={false} showMore={false} />
          </View>
          <View style={styles.plainRight}>
            {!!item.category && <CategoryPill label={item.category} onImage={false} />}
            {!!badge && <StatusPill badge={badge} onImage={false} />}
            <MoreButton onPress={onMore} onImage={false} />
          </View>
        </View>
      )}

      <View style={[styles.body, !hasHero && styles.bodyPlain]}>
        <Text style={[styles.title, { color: titleColor }]} numberOfLines={2}>
          {item.title}
        </Text>

        <View style={styles.metaRow}>
          {!!item.eventDate && <MetaChip icon={CalendarDays} label={item.eventDate} iconColor={accent} />}
          {!!item.eventTime && <MetaChip icon={Clock} label={item.eventTime} iconColor={accent} />}
          {!!item.location && <MetaChip icon={Navigation} label={item.location} iconColor={accent} />}
        </View>

        {showProgress && (
          <View style={styles.progressBlock}>
            <View style={styles.progressHeader}>
              <Text style={[styles.spotsText, { color: t.colors.textSecondary }]}>
                {`${joined} spots filled`}
              </Text>
              {stillNeeded > 0 && (
                <Text style={[styles.progressHint, { color: active ? t.colors.brand : t.colors.textSecondary }]}>
                  {stillNeeded} More to Unlock
                </Text>
              )}
            </View>
            <View style={[styles.track, { backgroundColor: t.colors.surfaceAlt }]}>
              <View style={[styles.fill, { width: `${fillPct}%`, backgroundColor: accent }]} />
            </View>
          </View>
        )}

        {!!item.attendees?.length && (
          <View style={styles.attendeeRow}>
            <View style={styles.avatarStack}>
              {item.attendees.slice(0, 2).map((a, i) => (
                <UserAvatar
                  key={a.id}
                  uri={a.avatarUrl}
                  name={a.name}
                  userId={a.userId}
                  size={24}
                  style={[{ borderWidth: 2, borderColor: t.colors.surface }, i > 0 && styles.overlap]}
                />
              ))}
            </View>
            <Text
              style={[styles.attendeeText, { color: t.colors.textSecondary }]}
              numberOfLines={2}
            >
              {item.attendees.slice(0, 2).map((a) => a.name).join(", ")}
              {item.attendees.length > 2
                ? ` and ${(item.joined ?? item.attendees.length) - 2} neighbours are attending.`
                : " are attending."}
            </Text>
            <TouchableOpacity onPress={onSeeAll} hitSlop={6}>
              <Text style={[styles.seeAll, { color: t.colors.brand }]}>See all</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          onPress={onOpen}
          activeOpacity={0.85}
          disabled={reg.disabled}
          accessibilityRole="button"
          accessibilityLabel={reg.label}
          accessibilityState={{ disabled: reg.disabled }}
          style={[styles.cta, { backgroundColor: ctaBg }]}
        >
          <Text style={[styles.ctaText, { color: ctaText }]} numberOfLines={1}>
            {reg.label}
          </Text>
          <CtaIcon size={18} strokeWidth={2} color={ctaIconColor} />
        </TouchableOpacity>
      </View>

      {item.canInteract !== false && (
        <View style={[styles.footer, { borderTopColor: t.colors.border }]}>
          <TouchableOpacity
            style={[styles.action, styles.actionStart]}
            onPress={onLike}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${item.isLiked ? "Unlike" : "Like"}, ${item.likeCount} ${item.likeCount === 1 ? "like" : "likes"}`}
            accessibilityState={{ selected: item.isLiked }}
          >
            <Heart
              size={20}
              strokeWidth={1.75}
              color={item.isLiked ? LIKED : t.colors.textSecondary}
              fill={item.isLiked ? LIKED : "none"}
            />
            <Text style={[styles.actionCount, { color: t.colors.textSecondary }]}>{item.likeCount}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.action, styles.actionCenter]}
            onPress={onComment}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Comments, ${item.commentCount}`}
          >
            <MessageSquare size={20} strokeWidth={1.75} color={t.colors.textSecondary} />
            <Text style={[styles.actionCount, { color: t.colors.textSecondary }]}>{item.commentCount}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.action, styles.actionEnd]}
            onPress={handleShare}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Share"
          >
            <Share2 size={20} strokeWidth={1.75} color={t.colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}
    </TouchableOpacity>
  );
}

export default memo(EventFeedCard);

const styles = StyleSheet.create({
  // No overflow:hidden here — it would clip the iOS shadow. The hero clips its own top corners.
  card: {
    borderRadius: 16,
    marginBottom: 15,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },

  // Cover image: ~1.52 keeps the reference proportions on every width without stretching.
  hero: { width: "100%", aspectRatio: 1.52, borderTopLeftRadius: 15, borderTopRightRadius: 15, overflow: "hidden" },
  heroImage: { ...StyleSheet.absoluteFill },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" },
  heroTop: { position: "absolute", top: 12, left: 12, right: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroTopLeft: { flexShrink: 0 },
  heroTopRight: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  heroBottom: { position: "absolute", left: 12, right: 12, bottom: 12 },

  // No photo: compact header row.
  plainHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 14 },
  plainAuthor: { flex: 1, minWidth: 0 },
  plainRight: { flexShrink: 1, maxWidth: "62%", flexDirection: "row", alignItems: "center", gap: 6 },

  pill: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 11, lineHeight: 16, letterSpacing: 0.4, fontFamily: "Roboto_700Bold", textTransform: "uppercase" },
  categoryPill: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  categoryText: { fontSize: 12, lineHeight: 18, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  more: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  moreOnImage: { backgroundColor: "rgba(15,23,42,0.45)" },

  body: { padding: 16, gap: 12 },
  bodyPlain: { paddingTop: 12 },
  title: { fontSize: 18, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", lineHeight: 27 },

  metaRow: { flexDirection: "row", flexWrap: "wrap", rowGap: 6, columnGap: 14 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  metaText: { fontSize: 13, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", lineHeight: 19.5, flexShrink: 1 },

  progressBlock: { gap: 6 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 8 },
  spotsText: { fontSize: 13, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", lineHeight: 19.5 },
  progressHint: { fontSize: 13, lineHeight: 19.5, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", flexShrink: 1, textAlign: "right" },
  track: { width: "100%", height: 6, borderRadius: 999, overflow: "hidden" },
  fill: { height: 6, borderRadius: 999 },

  attendeeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatarStack: { flexDirection: "row" },
  overlap: { marginLeft: -8 },
  attendeeText: { flex: 1, fontSize: 13, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", lineHeight: 19.5 },
  seeAll: { fontSize: 12, letterSpacing: 0.25, lineHeight: 18, fontFamily: "Roboto_400Regular" },

  cta: {
    height: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  ctaText: { fontSize: 15, letterSpacing: 0.5, fontFamily: "Roboto_700Bold", textTransform: "uppercase", flexShrink: 1 },

  footer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  action: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 28 },
  actionStart: { justifyContent: "flex-start" },
  actionCenter: { justifyContent: "center" },
  actionEnd: { justifyContent: "flex-end" },
  actionCount: { fontSize: 14, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
});
