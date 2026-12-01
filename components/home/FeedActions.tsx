import { useToast } from "@/components/common/Toast";
import { hapticLight } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";
import { Heart, MessageSquare, Share2 } from "lucide-react-native";
import HeartBounce from "@/components/inputs/HeartBounce";
import { memo, useCallback } from "react";
import { Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";

const LIKED = "#c1121f";

type Props = {
  likeCount: number;
  isLiked: boolean;
  commentCount: number;
  shareTitle?: string;
  shareBody?: string;
  /** Public https://myterraceapp.com/... link appended to the shared message. */
  shareUrl?: string | null;
  onLike: () => void;
  onComment: () => void;
};

/**
 * The one Like / Comment / Share footer used by Event, Post and Poll cards, so
 * icon set, size, colour, spacing and alignment stay identical across all three.
 * Rendered by FeedCard's `footer` slot, flush with the card edges.
 */
function FeedActions({
  likeCount,
  isLiked,
  commentCount,
  shareTitle,
  shareBody,
  shareUrl,
  onLike,
  onComment,
}: Props) {
  const t = useTheme();
  const { showToast } = useToast();
  const muted = t.colors.textSecondary;

  const handleShare = useCallback(async () => {
    hapticLight();
    try {
      // Dismissing the sheet resolves normally; only a real failure throws.
      await Share.share({
        title: shareTitle || "HomeConnect",
        message: [shareTitle, shareBody, shareUrl, "Shared via HomeConnect"]
          .filter(Boolean)
          .join("\n\n"),
      });
    } catch {
      showToast("Couldn't open the share sheet. Please try again.", "error");
    }
  }, [shareTitle, shareBody, shareUrl, showToast]);

  return (
    <View style={[styles.row, { borderTopColor: t.colors.surfaceAlt }]}>
      <TouchableOpacity
        style={styles.action}
        onPress={onLike}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`${isLiked ? "Unlike" : "Like"}, ${likeCount} ${likeCount === 1 ? "like" : "likes"}`}
        accessibilityState={{ selected: isLiked }}
      >
        <HeartBounce liked={isLiked}>
          <Heart
            size={20}
            strokeWidth={1.75}
            color={isLiked ? LIKED : muted}
            fill={isLiked ? LIKED : "none"}
          />
        </HeartBounce>
        <Text style={[styles.label, { color: muted }]}>{likeCount}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.action}
        onPress={onComment}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Comments, ${commentCount}`}
      >
        <MessageSquare size={20} strokeWidth={1.75} color={muted} />
        <Text style={[styles.label, { color: muted }]}>{commentCount}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.action}
        onPress={handleShare}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Share"
      >
        <Share2 size={20} strokeWidth={1.75} color={muted} />
      </TouchableOpacity>
    </View>
  );
}

export default memo(FeedActions);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 28 },
  label: { fontSize: 14, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
});
