import { stableImageCacheKey } from "@/lib/imageCacheKey";
import { buildShareUrl } from "@/lib/links";
import { useTheme } from "@/theme/theme";
import { HomeFeedItem } from "@/types/homeFeed.type";
import { Image } from "expo-image";
import { memo, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import ImageViewerModal from "../UI/ImageViewerModal";
import ExpandableText from "./ExpandableText";
import FeedActions from "./FeedActions";
import FeedCard from "./FeedCard";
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
  const [aspect, setAspect] = useState(1.25);
  const [viewerOpen, setViewerOpen] = useState(false);

  return (
    <FeedCard
      footer={
        item.canInteract !== false ? (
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
        ) : undefined
      }
    >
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
        <>
          <Pressable onPress={() => setViewerOpen(true)} accessibilityRole="imagebutton">
            <Image
              source={{ uri: item.image, cacheKey: stableImageCacheKey(item.image) }}
              style={[styles.image, { aspectRatio: aspect, backgroundColor: t.colors.surfaceAlt }]}
              contentFit="contain"
              cachePolicy="memory-disk"
              recyclingKey={item.id}
              transition={150}
              onLoad={(e) => {
                const { width, height } = e.source;
                if (width > 0 && height > 0) setAspect(Math.min(Math.max(width / height, 0.5), 2.5));
              }}
            />
          </Pressable>
          <ImageViewerModal
            images={[item.image]}
            visible={viewerOpen}
            onClose={() => setViewerOpen(false)}
          />
        </>
      )}

    </FeedCard>
  );
}

export default memo(PostFeedCard);

const styles = StyleSheet.create({
  title: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", marginBottom: -8 },
  body: { fontSize: 15, letterSpacing: 0.25, lineHeight: 22.5, fontFamily: "Roboto_400Regular", },
  image: { width: "100%", borderRadius: 8 },
});
