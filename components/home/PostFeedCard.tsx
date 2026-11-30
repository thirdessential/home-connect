import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { buildShareUrl } from "@/lib/links";
import { useTheme } from "@/theme/theme";
import { HomeFeedItem } from "@/types/homeFeed.type";
import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import ExpandableText from "./ExpandableText";
import FeedActions from "./FeedActions";
import FeedCardHeader from "./FeedCardHeader";

type Props = {
  item: HomeFeedItem;
  onLike: () => void;
  onComment: () => void;
  onMore: () => void;
};

/** Standard text / photo post. */
function PostFeedCard({ item, onLike, onComment, onMore }: Props) {
  const t = useTheme();

  return (
    <View style={[styles.card, { backgroundColor: t.colors.surface }]}>
      <FeedCardHeader
        author={item.author}
        meta={item.meta}
        isPublic={item.isPublic}
        badge="POSTS"
        onMorePress={onMore}
      />

      {!!item.title && (
        <Text style={[styles.title, { color: t.colors.textPrimary }]}>{item.title}</Text>
      )}

      {!!item.description && (
        <ExpandableText
          text={item.description}
          textStyle={[styles.body, { color: t.colors.textPrimary }]}
          linkColor={t.colors.brand}
        />
      )}

      {!!item.image && (
        <Image
          source={{ uri: item.image, cacheKey: stableImageCacheKey(item.image) }}
          style={[styles.image, { backgroundColor: t.colors.surfaceAlt }]}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={item.id}
          transition={150}
        />
      )}

      {item.canInteract !== false && (
      <FeedActions
        likeCount={item.likeCount}
        isLiked={item.isLiked}
        commentCount={item.commentCount}
        shareTitle={item.title || "Post from HomeConnect"}
        shareBody={item.description}
        shareUrl={buildShareUrl("post", item.id, item.title)}
        onLike={onLike}
        onComment={onComment}
      />
      )}
    </View>
  );
}

export default memo(PostFeedCard);

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 15,
    gap: 16,
    borderWidth: 1,
    borderColor: "#00000010"
  },
  title: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", marginBottom: -8 },
  body: { fontSize: 15, letterSpacing: 0.25, lineHeight: 22.5, fontFamily: "Roboto_400Regular", },
  image: { width: "100%", aspectRatio: 1.6, borderRadius: 8 },
});
