import { useTheme } from "@/theme/theme";
import { HomeFeedAuthor } from "@/types/homeFeed.type";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import UserAvatar from "@/components/UI/UserAvatar";
import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = {
  author: HomeFeedAuthor;
  meta: string;
  isPublic?: boolean;
  /** "EVENT" pill next to the name. */
  badge?: string;
  /** Light text for headers drawn over a photo. */
  onImage?: boolean;
  onMorePress?: () => void;
  /** Set false when the parent renders the ⋮ itself. */
  showMore?: boolean;
};

/**
 * Avatar + name + verified + EVENT badge + meta line + ⋮, shared by all four
 * card types. On a plain card the text follows the theme, so the author name
 * is never white-on-white.
 */
function FeedCardHeader({
  author,
  meta,
  isPublic = true,
  badge,
  onImage = false,
  onMorePress,
  showMore = true,
}: Props) {
  const t = useTheme();
  const nameColor = onImage ? "#FFFFFF" : t.colors.textPrimary;
  const metaColor = onImage ? "rgba(255,255,255,0.8)" : t.colors.textSecondary;
  const moreColor = onImage ? "rgba(255,255,255,0.85)" : t.colors.textSecondary;
  const verifiedColor = onImage ? "#FFFFFF" : "#2296F3";

  return (
    <View style={styles.row}>
      {author.isAnonymous ? (
        <Image
          source={{ uri: author.avatarUrl }}
          style={[styles.avatar, { borderColor: onImage ? "rgba(255,255,255,0.25)" : t.colors.border }]}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : (
        <UserAvatar
          uri={author.avatarUrl}
          name={author.name}
          userId={author.authorId}
          size={40}
          style={{ borderWidth: 1, borderColor: onImage ? "rgba(255,255,255,0.25)" : t.colors.border }}
        />
      )}

      <View style={styles.textCol}>
        <View style={styles.nameRow}>
          <Text
            style={[styles.name, { color: nameColor }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {author.name}
          </Text>
          {author.verified && (
            <MaterialIcons name="verified" size={15} color={verifiedColor} style={styles.fixed} />
          )}
          {!!badge && (
            <View style={[styles.badge, {
              backgroundColor: onImage? "#fff" : "#e5ffe2",
            }]}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          )}
        </View>

        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: metaColor }]} numberOfLines={1}>
            {meta}
          </Text>
          {isPublic && (
            <Ionicons name="globe-outline" size={11} color={metaColor} />
          )}
        </View>
      </View>

      {showMore && <TouchableOpacity
        onPress={onMorePress}
        hitSlop={8}
        style={styles.more}
        accessibilityRole="button"
        accessibilityLabel="More options"
      >
        <Ionicons name="ellipsis-vertical" size={18} color={moreColor} />
      </TouchableOpacity>}
    </View>
  );
}

export default memo(FeedCardHeader);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 1 },
  avatarFallback: { alignItems: "center", justifyContent: "center", borderWidth: 0 },
  initials: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  textCol: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", flexShrink: 1 },
  fixed: { flexShrink: 0 },
  badge: {
    flexShrink: 0,
    marginLeft: 3,
    backgroundColor: "#e5ffe2",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: {
    color: "#002114",
    fontSize: 12, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  meta: { fontSize: 12, letterSpacing: 0.25, lineHeight: 18, fontFamily: "Roboto_400Regular" , flexShrink: 1 },
  more: { paddingVertical: 4, flexShrink: 0 },
});
