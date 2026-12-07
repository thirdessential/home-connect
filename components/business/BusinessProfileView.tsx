import { useToast } from "@/components/common/Toast";
import RobustImage from "@/components/UI/RobustImage";
import {
  NOT_AVAILABLE,
  businessTypeTag,
  clean,
  deliveryLabel,
  dialable,
  galleryImages,
  isVerified,
  locationBadge,
  locationTag,
  logoImage,
  mapsUrl,
  primaryPhone,
  ratingSummary,
  registrationTag,
  societyNameOf,
  socialLinks,
  splitNumbers,
  whatsappNumber,
} from "@/lib/businessProfile";
import { formatDateComment } from "@/lib/dateTime";
import { openExternalUrl } from "@/lib/links";
import { callUser, copyText, sendWhatsAppMessage } from "@/lib/utils";
import { useTheme } from "@/theme/theme";
import type { Review } from "@/types/common.type";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { memo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { BusinessImageGallery } from "./BusinessImageGallery";

const MUTED = "#94A3B8";
const AMBER = "#F59E0B";
const RESTRICTED = "Register to view";

type IconName = keyof typeof Ionicons.glyphMap;

interface Props {
  business: Record<string, any>;
  reviews: Review[];
  /** Guests: contact details and street address are withheld. */
  restricted: boolean;
  rateDisabled: boolean;
  onRate: () => void;
  /** The viewer already rated this business: the Rate buttons read "Edit". */
  hasReview?: boolean;
  onOpenViewer: (index: number) => void;
}

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

const Card = memo(function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={[s.card, { backgroundColor: t.colors.surface, borderColor: t.colors.border }]}>
      <View style={s.cardHead}>
        <Text style={s.cardTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
});

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={s.row}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={i <= Math.round(value) ? "star" : "star-outline"} size={size} color={AMBER} />
      ))}
    </View>
  );
}

function Chip({ icon, text, tone, muted }: { icon: IconName; text: string; tone: "green" | "grey" | "blue"; muted?: boolean }) {
  const t = useTheme();
  const palette = {
    green: { bg: t.colors.brandWeak, border: "#BBF7D0", fg: t.colors.brandDark },
    grey: { bg: t.colors.surfaceAlt, border: t.colors.border, fg: t.colors.textPrimary },
    blue: { bg: "#EAF0FE", border: "#C7D7FB", fg: "#1D4ED8" },
  }[tone];
  const fg = muted ? MUTED : palette.fg;
  return (
    <View style={[s.chip, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Ionicons name={icon} size={16} color={fg} />
      <Text style={[s.chipText, { color: fg }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

/** Quick action: icon + label side by side. Disabled = explicit muted-grey style (never just faded), and never fires. */
function ActionButton({
  icon,
  label,
  onPress,
  disabled,
  variant,
  weight,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled: boolean;
  variant: "primary" | "soft" | "plain";
  /** Relative width; every button uses flexBasis 0 so the row always splits the full width. */
  weight: number;
}) {
  const t = useTheme();
  const look = disabled
    ? { bg: t.colors.surfaceAlt, border: t.colors.border, fg: MUTED, icon: MUTED }
    : {
        primary: { bg: t.colors.brandDark, border: t.colors.brandDark, fg: "#fff", icon: "#fff" },
        soft: { bg: t.colors.brandWeak, border: "#BBF7D0", fg: t.colors.brandDark, icon: t.colors.brandDark },
        plain: { bg: t.colors.surfaceAlt, border: t.colors.border, fg: t.colors.textPrimary, icon: t.colors.brandDark },
      }[variant];
  return (
    // Static style on purpose: a `Pressable` style *function* is dropped by the NativeWind JSX interop in this app,
    // which left the buttons unstyled (no background, icon above label, content-sized, WhatsApp white-on-white).
    <TouchableOpacity
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[s.action, { flexGrow: weight, backgroundColor: look.bg, borderColor: look.border }]}
    >
      <View style={s.actionInner}>
        <Ionicons name={icon} size={18} color={look.icon} />
        <Text style={[s.actionText, { color: look.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {label}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function ContactRow({
  icon,
  tone,
  label,
  value,
  muted,
  actionLabel,
  onAction,
  disabled,
  last,
}: {
  icon: IconName;
  tone: "grey" | "green";
  label: string;
  value: string;
  muted: boolean;
  actionLabel: string;
  onAction: () => void;
  disabled: boolean;
  last?: boolean;
}) {
  const t = useTheme();
  const green = tone === "green";
  return (
    <View style={[s.contactRow, !last && { borderBottomColor: t.colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={[s.iconBox, { backgroundColor: green ? t.colors.brandWeak : t.colors.surfaceAlt }]}>
        <Ionicons name={icon} size={20} color={green ? t.colors.brandDark : t.colors.textSecondary} />
      </View>
      <View style={s.flex}>
        <Text style={[s.contactLabel, { color: MUTED }]}>{label}</Text>
        <Text style={[s.contactValue, { color: muted ? MUTED : t.colors.textPrimary }]} numberOfLines={2}>
          {value}
        </Text>
      </View>
      <Pressable
        onPress={onAction}
        disabled={disabled}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        style={[
          s.pill,
          { backgroundColor: actionLabel === "Copy" ? t.colors.surfaceAlt : t.colors.brandWeak, opacity: disabled ? 0.4 : 1 },
        ]}
      >
        <Text style={[s.pillText, { color: actionLabel === "Copy" ? t.colors.textSecondary : t.colors.brandDark }]}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

/** Decorative map tile (no map SDK in the app) — the button opens the real location in Google Maps. */
const MapPreview = memo(function MapPreview({ label, onPress, disabled }: { label: string | null; onPress: () => void; disabled: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Open in Google Maps"
      style={[s.map, { backgroundColor: t.isDark ? t.colors.surfaceAlt : "#EEF2F7", borderColor: t.colors.border, opacity: disabled ? 0.55 : 1 }]}
    >
      {[1, 2, 3, 4, 5, 6, 7].map((i) => (
        <View key={`v${i}`} style={[s.gridV, { left: `${i * 12.5}%` }]} />
      ))}
      {[1, 2, 3].map((i) => (
        <View key={`h${i}`} style={[s.gridH, { top: `${i * 25}%` }]} />
      ))}
      <View style={s.park} />
      <View style={s.road} />
      <View style={s.pinWrap}>
        {label ? (
          <View style={s.mapLabel}>
            <View style={[s.dot8, { backgroundColor: t.colors.brand }]} />
            <Text style={s.mapLabelText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        ) : null}
        <View style={[s.pin, { backgroundColor: t.colors.brandDark }]}>
          <Ionicons name="location" size={18} color="#fff" />
        </View>
      </View>
      <View style={s.mapCta}>
        <Text style={s.mapCtaText}>Open Google Maps</Text>
        <Ionicons name="open-outline" size={16} color="#0F172A" />
      </View>
    </Pressable>
  );
});

// ---------------------------------------------------------------------------
// Screen body
// ---------------------------------------------------------------------------

export default function BusinessProfileView({ business, reviews, restricted, rateDisabled, onRate, hasReview = false, onOpenViewer }: Props) {
  const t = useTheme();
  const { showToast } = useToast();
  const [showAllReviews, setShowAllReviews] = useState(false);

  // The React Compiler memoizes these; manual useMemo/useCallback is deliberately avoided here.
  const images = galleryImages(business);
  const logo = logoImage(business);
  const rating = ratingSummary(business, reviews);
  const social = socialLinks(business);

  const title = clean(business.title) ?? clean(business.business_name);
  const category = clean(business.category);
  const description = clean(business.description);
  const address = clean(business.completeAddress);
  const societyName = societyNameOf(business);
  const phone = primaryPhone(business);
  const alternates = splitNumbers(business.alternativeMobile ?? business.alternative_mobile);
  const email = clean(business.email) ?? clean(business.business_email);
  const waNumber = whatsappNumber(phone);
  const dial = dialable(phone);
  const directions = mapsUrl(business, "directions");
  const place = mapsUrl(business, "place");
  const delivery = deliveryLabel(business);
  const locTag = locationTag(business);
  const typeTag = businessTypeTag(business);
  const regTag = registrationTag(business);
  const verified = isVerified(business);

  // ---- actions ----
  const doCall = () => {
    if (dial) callUser(dial);
  };
  const doWhatsApp = () => {
    if (waNumber) sendWhatsAppMessage({ phone: waNumber, message: title ? `Hi, I found ${title} on MyTerrace.` : undefined });
  };
  const doDirections = () => {
    if (directions) openExternalUrl(directions);
  };
  const doPlace = () => {
    if (place) openExternalUrl(place);
  };
  const doCopy = async (text: string) => {
    if (await copyText(text)) showToast("Copied to clipboard", "success");
  };
  const open = (url: string | null) => {
    if (url) openExternalUrl(url);
  };

  const lockedOrNA = (v: string | null) => (restricted ? RESTRICTED : (v ?? NOT_AVAILABLE));
  const contactDisabled = restricted;

  const shownReviews = showAllReviews ? reviews : reviews.slice(0, 3);
  const bg = t.isDark ? t.colors.background : "#F8FAFC";

  return (
    <View>
      <BusinessImageGallery images={images} badge={locationBadge(business)} onOpenViewer={onOpenViewer} />

      {/* ---------------- Overview ---------------- */}
      <View style={[s.overview, { backgroundColor: t.colors.surface }]}>
        <View style={s.overviewTop}>
          <View style={[s.logo, { backgroundColor: t.colors.surface }]}>
            <RobustImage
              uri={logo ?? undefined}
              style={s.logoImg}
              fallbackIcon="storefront-outline"
              fallbackBackgroundColor={t.colors.brandWeak}
            />
          </View>
          <View style={s.rateRow}>
            {rating.available ? (
              <View style={s.ratingPill}>
                <Ionicons name="star" size={15} color={AMBER} />
                <Text style={s.ratingPillText} numberOfLines={1}>
                  {rating.average.toFixed(1)} <Text style={s.ratingPillCount}>({rating.count})</Text>
                </Text>
              </View>
            ) : null}
            <Pressable
              onPress={onRate}
              disabled={rateDisabled}
              accessibilityRole="button"
              style={[s.rateBtn, { backgroundColor: t.colors.surfaceAlt, opacity: rateDisabled ? 0.45 : 1 }]}
            >
              <Ionicons name="star-outline" size={15} color={t.colors.brandDark} />
              <Text style={[s.rateBtnText, { color: t.colors.textPrimary }]}>{hasReview ? "Edit" : "Rate"}</Text>
            </Pressable>
          </View>
        </View>

        <View style={s.nameRow}>
          <Text style={[s.name, { color: title ? t.colors.textPrimary : MUTED }]} numberOfLines={3}>
            {title ?? NOT_AVAILABLE}
          </Text>
          {verified ? <MaterialCommunityIcons name="check-decagram" size={24} color={t.colors.brandDark} /> : null}
        </View>
        <Text style={[s.category, { color: category ? t.colors.brandDark : MUTED, fontFamily: category ? "Roboto_700Bold" : "Roboto_400Regular" }]}>
          {category ?? NOT_AVAILABLE}
        </Text>

        <View style={s.chips}>
          <Chip icon="location-outline" tone="green" text={locTag ?? NOT_AVAILABLE} muted={!locTag} />
          <Chip icon="home-outline" tone="grey" text={typeTag ?? NOT_AVAILABLE} muted={!typeTag} />
          {regTag ? <Chip icon="shield-checkmark-outline" tone="blue" text={regTag} /> : null}
        </View>

        <View style={s.actions}>
          <ActionButton icon="chatbubble-outline" label="WhatsApp" variant="primary" weight={1.2} onPress={doWhatsApp} disabled={contactDisabled || !waNumber} />
          <ActionButton icon="call-outline" label="Call" variant="soft" weight={0.85} onPress={doCall} disabled={contactDisabled || !dial} />
          <ActionButton icon="navigate-outline" label="Directions" variant="plain" weight={1.15} onPress={doDirections} disabled={!directions || restricted} />
        </View>
      </View>

      <View style={[s.body, { backgroundColor: bg }]}>
        {/* ---------------- About ---------------- */}
        <Card
          title="About Business"
          right={<Text style={[s.cardMeta, { color: delivery ? t.colors.brandDark : MUTED }]}>{delivery ?? "Delivery: Not available"}</Text>}
        >
          <Text style={[s.body15, { color: description ? t.colors.textPrimary : MUTED }]}>{description ?? NOT_AVAILABLE}</Text>

          <View style={[s.hr, { backgroundColor: t.colors.border }]} />

          <View style={s.photosHead}>
            <Text style={[s.photosTitle, { color: t.colors.textSecondary }]}>Photos ({images.length})</Text>
            {images.length > 0 ? (
              <Pressable onPress={() => onOpenViewer(0)} hitSlop={8}>
                <Text style={[s.link, { color: t.colors.brandDark }]}>View all</Text>
              </Pressable>
            ) : null}
          </View>
          {images.length > 0 ? (
            <View style={s.thumbs}>
              {images.slice(0, 5).map((uri, i) => {
                const extra = i === 4 ? images.length - 5 : 0;
                return (
                  <Pressable key={`${i}:${uri}`} style={s.thumbCell} onPress={() => onOpenViewer(i)} accessibilityLabel={`Open photo ${i + 1}`}>
                    <RobustImage uri={uri} style={s.thumb} fallbackIcon="image-outline" fallbackBackgroundColor={t.colors.surfaceAlt} />
                    {extra > 0 ? (
                      <View style={s.thumbMore}>
                        <Text style={s.thumbMoreText}>+{extra}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text style={[s.body15, { color: MUTED }]}>{NOT_AVAILABLE}</Text>
          )}
        </Card>

        {/* ---------------- Location ---------------- */}
        <Card
          title="Location & Directions"
          right={
            <View style={[s.badgePill, { backgroundColor: t.colors.brandWeak, borderColor: "#BBF7D0" }]}>
              <Text style={[s.badgePillText, { color: locationBadge(business) ? t.colors.brandDark : MUTED }]}>
                {locationBadge(business) ?? NOT_AVAILABLE}
              </Text>
            </View>
          }
        >
          <View style={s.addressRow}>
            <View style={[s.iconBox, { backgroundColor: t.colors.brandWeak }]}>
              <Ionicons name="location-outline" size={22} color={t.colors.brandDark} />
            </View>
            <View style={s.flex}>
              <Text style={[s.address, { color: restricted || !address ? MUTED : t.colors.textPrimary }]}>{lockedOrNA(address)}</Text>
              {societyName && !restricted ? <Text style={[s.addressSub, { color: t.colors.textSecondary }]}>{societyName}</Text> : null}
            </View>
          </View>
          <MapPreview label={restricted ? null : (societyName ?? clean(business.location))} onPress={doPlace} disabled={!place || restricted} />
        </Card>

        {/* ---------------- Contact & Social ---------------- */}
        <Card title="Contact & Social">
          <ContactRow
            icon="call-outline"
            tone="grey"
            label="Primary Phone"
            value={lockedOrNA(phone)}
            muted={restricted || !phone}
            actionLabel="Call"
            onAction={doCall}
            disabled={contactDisabled || !dial}
          />
          <ContactRow
            icon="phone-portrait-outline"
            tone="grey"
            label="Alternate Numbers"
            value={lockedOrNA(alternates.length ? alternates.join(" · ") : null)}
            muted={restricted || alternates.length === 0}
            actionLabel="Copy"
            onAction={() => doCopy(alternates.join(", "))}
            disabled={contactDisabled || alternates.length === 0}
          />
          <ContactRow
            icon="chatbubble-outline"
            tone="green"
            label="WhatsApp Orders"
            value={lockedOrNA(waNumber ? phone : null)}
            muted={restricted || !waNumber}
            actionLabel="Chat"
            onAction={doWhatsApp}
            disabled={contactDisabled || !waNumber}
          />
          <ContactRow
            icon="mail-outline"
            tone="grey"
            label="Email"
            value={lockedOrNA(email)}
            muted={restricted || !email}
            actionLabel="Copy"
            onAction={() => email && doCopy(email)}
            disabled={contactDisabled || !email}
            last
          />

          <View style={[s.socialRow, { borderTopColor: t.colors.border }]}>
            <Text style={[s.socialLabel, { color: MUTED }]}>Social Links</Text>
            <View style={s.socialChips}>
              <Pressable
                onPress={() => open(social.instagram)}
                disabled={!social.instagram}
                style={[s.social, { backgroundColor: t.colors.surfaceAlt, borderColor: t.colors.border, opacity: social.instagram ? 1 : 0.45 }]}
                accessibilityLabel="Instagram"
              >
                <Ionicons name="logo-instagram" size={18} color="#D6249F" />
                <Text style={[s.socialText, { color: t.colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Instagram</Text>
              </Pressable>
              <Pressable
                onPress={() => open(social.facebook)}
                disabled={!social.facebook}
                style={[s.social, { backgroundColor: t.colors.surfaceAlt, borderColor: t.colors.border, opacity: social.facebook ? 1 : 0.45 }]}
                accessibilityLabel="Facebook"
              >
                <Ionicons name="logo-facebook" size={18} color="#1877F2" />
                <Text style={[s.socialText, { color: t.colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Facebook</Text>
              </Pressable>
              <Pressable
                onPress={() => open(social.youtube)}
                disabled={!social.youtube}
                style={[s.social, { backgroundColor: t.colors.surfaceAlt, borderColor: t.colors.border, opacity: social.youtube ? 1 : 0.45 }]}
                accessibilityLabel="YouTube"
              >
                <Ionicons name="logo-youtube" size={18} color="#FF0000" />
                <Text style={[s.socialText, { color: t.colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>YouTube</Text>
              </Pressable>
              <Pressable
                onPress={() => open(social.website)}
                disabled={!social.website}
                style={[s.socialIcon, { backgroundColor: t.colors.brandWeak, opacity: social.website ? 1 : 0.45 }]}
                accessibilityLabel="Website"
              >
                <Ionicons name="globe-outline" size={20} color={t.colors.brandDark} />
              </Pressable>
            </View>
          </View>
          {!social.instagram && !social.facebook && !social.youtube && !social.website ? (
            <Text style={[s.socialNA, { color: MUTED }]}>{NOT_AVAILABLE}</Text>
          ) : null}
        </Card>

        {/* ---------------- Ratings ---------------- */}
        <Card
          title="Neighbor Ratings"
          right={
            <Pressable
              onPress={onRate}
              disabled={rateDisabled}
              accessibilityRole="button"
              style={[s.rateCta, { backgroundColor: t.colors.brandDark, opacity: rateDisabled ? 0.45 : 1 }]}
            >
              <Ionicons name="star" size={14} color="#fff" />
              <Text style={s.rateCtaText}>{hasReview ? "Edit Review" : "Rate Business"}</Text>
            </Pressable>
          }
        >
          {/* No ratings yet: the average/distribution panel is hidden (no "Not Available" placeholder). */}
          {rating.available ? (
          <View style={[s.summary, { backgroundColor: t.colors.surfaceAlt, borderColor: t.colors.border }]}>
            <View style={s.avgCol}>
              <Text style={[s.avg, { color: t.colors.textPrimary }]}>{rating.average.toFixed(1)}</Text>
              <Stars value={rating.average} size={15} />
              <Text style={[s.avgCount, { color: t.colors.textSecondary }]}>
                {rating.count} {rating.count === 1 ? "rating" : "ratings"}
              </Text>
            </View>
            <View style={[s.vr, { backgroundColor: t.colors.border }]} />
            <View style={s.bars}>
              {[5, 4, 3, 2, 1].map((star, i) => {
                const f = rating.fractions[i];
                return (
                  <View key={star} style={s.barRow}>
                    <Text style={[s.barLabel, { color: t.colors.textSecondary }]}>{star}</Text>
                    <View style={[s.track, { backgroundColor: t.colors.border }]}>
                      {f > 0 ? <View style={[s.fill, { width: `${Math.max(f * 100, 4)}%` }]} /> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
          ) : null}

          {shownReviews.length === 0 ? (
            <Text style={[s.noReviews, { color: MUTED }]}>No reviews yet</Text>
          ) : (
            shownReviews.map((r, i) => (
              <ReviewRow key={r._id ? String(r._id) : `r${i}`} review={r} last={i === shownReviews.length - 1} />
            ))
          )}
          {reviews.length > 3 ? (
            <Pressable onPress={() => setShowAllReviews((v) => !v)} style={s.moreReviews} hitSlop={8}>
              <Text style={[s.link, { color: t.colors.brandDark }]}>{showAllReviews ? "Show less" : `View all ${reviews.length} reviews`}</Text>
            </Pressable>
          ) : null}
        </Card>
      </View>
    </View>
  );
}

const AVATAR_TINTS = [
  { bg: "#DCFCE7", fg: "#166534" },
  { bg: "#FEF3C7", fg: "#92400E" },
  { bg: "#E0ECFF", fg: "#1D4ED8" },
  { bg: "#FCE7F3", fg: "#9D174D" },
];

const ReviewRow = memo(function ReviewRow({ review, last }: { review: Review; last: boolean }) {
  const t = useTheme();
  const name = clean(review.userName) ?? "Anonymous";
  const tint = AVATAR_TINTS[(name.charCodeAt(0) || 0) % AVATAR_TINTS.length];
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  const photo = clean(review.profilePhotoUrl);
  const comment = clean(review.comment);
  return (
    <View style={[s.review, !last && { borderBottomColor: t.colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={s.reviewHead}>
        {photo ? (
          <RobustImage uri={photo} style={s.avatar} fallbackText={initials} fallbackBackgroundColor={tint.bg} />
        ) : (
          <View style={[s.avatar, { backgroundColor: tint.bg, alignItems: "center", justifyContent: "center" }]}>
            <Text style={[s.avatarText, { color: tint.fg }]}>{initials || "?"}</Text>
          </View>
        )}
        <View style={s.flex}>
          <Text style={[s.reviewName, { color: t.colors.textPrimary }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[s.reviewDate, { color: MUTED }]}>{review.createdAt ? formatDateComment(review.createdAt) : NOT_AVAILABLE}</Text>
        </View>
        <Stars value={review.rating ?? 0} />
      </View>
      <Text style={[s.reviewText, { color: comment ? t.colors.textPrimary : MUTED }]}>{comment ?? NOT_AVAILABLE}</Text>
    </View>
  );
});

const s = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 2 },

  overview: { paddingHorizontal: 16, paddingBottom: 18 },
  overviewTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  logo: {
    marginTop: -38,
    width: 76,
    height: 76,
    borderRadius: 22,
    padding: 4,
    elevation: 3,
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  logoImg: { width: 68, height: 68, borderRadius: 18, overflow: "hidden" },
  rateRow: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingTop: 12, flexShrink: 1 },
  ratingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFF8E1",
    borderColor: "#F6E3A1",
    borderWidth: 1,
    borderRadius: 17,
    paddingHorizontal: 12,
    height: 34,
  },
  ratingPillText: { fontFamily: "Roboto_700Bold", fontSize: 14, color: "#92400E", letterSpacing: 0.25 },
  ratingPillCount: { fontFamily: "Roboto_400Regular", color: "#B45309" },
  rateBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 17, paddingHorizontal: 14, height: 34 },
  rateBtnText: { fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25 },

  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  name: { flexShrink: 1, fontFamily: "Roboto_700Bold", fontSize: 24, lineHeight: 30, letterSpacing: 0 },
  category: { fontSize: 16, marginTop: 4, letterSpacing: 0.25 },

  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, height: 38, maxWidth: "100%" },
  chipText: { fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25, flexShrink: 1 },

  actions: { flexDirection: "row", flexWrap: "nowrap", gap: 8, marginTop: 16 },
  action: { flexShrink: 1, flexBasis: 0, minWidth: 0, height: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  actionInner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, maxWidth: "100%" },
  actionText: { flexShrink: 1, fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.2 },

  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 28, gap: 14 },
  card: { borderRadius: 22, borderWidth: 1, padding: 16 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 },
  cardTitle: { fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 1, textTransform: "uppercase", color: "#64748B", flexShrink: 1 },
  cardMeta: { fontFamily: "Roboto_700Bold", fontSize: 13, letterSpacing: 0.25, flexShrink: 1, textAlign: "right" },
  body15: { fontSize: 16, lineHeight: 25, letterSpacing: 0.15 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: 14 },
  photosHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  photosTitle: { fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25 },
  link: { fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25 },
  thumbs: { flexDirection: "row", gap: 8 },
  thumbCell: { flex: 1, aspectRatio: 1 },
  thumb: { width: "100%", height: "100%", borderRadius: 14, overflow: "hidden" },
  thumbMore: { ...StyleSheet.absoluteFill, borderRadius: 14, backgroundColor: "rgba(15,23,42,0.55)", alignItems: "center", justifyContent: "center" },
  thumbMoreText: { color: "#fff", fontFamily: "Roboto_700Bold", fontSize: 15 },

  badgePill: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  badgePillText: { fontFamily: "Roboto_700Bold", fontSize: 13, letterSpacing: 0.25 },
  addressRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  iconBox: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  address: { fontFamily: "Roboto_700Bold", fontSize: 16, lineHeight: 23, letterSpacing: 0.15 },
  addressSub: { fontSize: 15, lineHeight: 22, marginTop: 2 },

  map: { height: 124, borderRadius: 16, borderWidth: 1, overflow: "hidden", marginTop: 14 },
  gridV: { position: "absolute", top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: "rgba(148,163,184,0.45)" },
  gridH: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(148,163,184,0.45)" },
  park: { position: "absolute", left: 0, top: 8, width: "32%", height: "55%", backgroundColor: "#D7F5E1", borderBottomRightRadius: 14 },
  road: { position: "absolute", left: -20, right: -20, top: "62%", height: 6, backgroundColor: "rgba(203,213,225,0.9)", transform: [{ rotate: "-6deg" }] },
  pinWrap: { position: "absolute", left: 0, right: 0, top: 12, alignItems: "center" },
  mapLabel: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, maxWidth: "80%", elevation: 2 },
  mapLabelText: { fontFamily: "Roboto_700Bold", fontSize: 13, color: "#0F172A", flexShrink: 1 },
  dot8: { width: 8, height: 8, borderRadius: 4 },
  pin: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center", marginTop: 8, elevation: 3 },
  mapCta: { position: "absolute", right: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, elevation: 2 },
  mapCtaText: { fontFamily: "Roboto_700Bold", fontSize: 14, color: "#0F172A" },

  contactRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  contactLabel: { fontSize: 14, letterSpacing: 0.25 },
  contactValue: { fontFamily: "Roboto_700Bold", fontSize: 16, lineHeight: 22, marginTop: 1, letterSpacing: 0.15 },
  pill: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  pillText: { fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25 },
  socialRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, marginTop: 4 },
  socialLabel: { fontSize: 14, lineHeight: 20, marginBottom: 10 },
  socialChips: { flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: 8 },
  social: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, height: 42 },
  socialText: { flexShrink: 1, fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.2 },
  socialIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  socialNA: { fontSize: 13, marginTop: 8 },

  rateCta: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 18, paddingHorizontal: 14, height: 38 },
  rateCtaText: { color: "#fff", fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25 },
  summary: { flexDirection: "row", alignItems: "center", borderRadius: 18, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 12, marginBottom: 6 },
  avgCol: { width: 112, alignItems: "center", gap: 4 },
  avg: { fontFamily: "Roboto_700Bold", fontSize: 38, lineHeight: 44 },
  avgCount: { fontSize: 14, letterSpacing: 0.25 },
  avgNA: { fontSize: 14, textAlign: "center" },
  vr: { width: StyleSheet.hairlineWidth, alignSelf: "stretch", marginHorizontal: 10 },
  bars: { flex: 1, gap: 8 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  barLabel: { width: 12, fontSize: 14, textAlign: "center" },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: "#FBBF24" },
  noReviews: { fontSize: 15, textAlign: "center", paddingVertical: 18 },
  moreReviews: { alignItems: "center", paddingTop: 12 },

  review: { paddingVertical: 14 },
  reviewHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, overflow: "hidden" },
  avatarText: { fontFamily: "Roboto_700Bold", fontSize: 16 },
  reviewName: { fontFamily: "Roboto_700Bold", fontSize: 16, letterSpacing: 0.15 },
  reviewDate: { fontSize: 13, marginTop: 1 },
  reviewText: { fontSize: 15, lineHeight: 22, marginTop: 10, letterSpacing: 0.15 },
});
