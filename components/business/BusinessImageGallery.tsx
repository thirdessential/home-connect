import RobustImage from "@/components/UI/RobustImage";
import { NOT_AVAILABLE } from "@/lib/businessProfile";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useRef, useState } from "react";
import {
  FlatList,
  type LayoutChangeEvent,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MUTED = "#94A3B8";

interface GalleryProps {
  images: string[];
  /** "Within Society" etc.; null renders the muted "Not available" badge. */
  badge: string | null;
  onOpenViewer: (index: number) => void;
}

/** Full-width swipeable hero: counter, arrows, dots, location badge. Tap a slide to open the full-screen viewer. */
export const BusinessImageGallery = memo(function BusinessImageGallery({ images, badge, onOpenViewer }: GalleryProps) {
  const t = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const [width, setWidth] = useState(winWidth);
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<string>>(null);
  const height = Math.round(width / 1.55);
  const many = images.length > 1;

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setWidth(w);
  }, []);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const i = Math.round(e.nativeEvent.contentOffset.x / (width || 1));
      setIndex((prev) => (prev === i ? prev : Math.max(0, Math.min(images.length - 1, i))));
    },
    [width, images.length],
  );

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = Math.max(0, Math.min(images.length - 1, index + dir));
      if (next === index) return;
      listRef.current?.scrollToIndex({ index: next, animated: true });
      setIndex(next);
    },
    [index, images.length],
  );

  const renderItem = useCallback(
    ({ item, index: i }: { item: string; index: number }) => (
      <Pressable onPress={() => onOpenViewer(i)} accessibilityRole="imagebutton" accessibilityLabel={`Open photo ${i + 1}`}>
        <RobustImage uri={item} style={{ width, height }} fallbackIcon="storefront-outline" fallbackBackgroundColor={t.colors.surfaceAlt} />
      </Pressable>
    ),
    [width, height, onOpenViewer, t.colors.surfaceAlt],
  );

  const getItemLayout = useCallback((_: unknown, i: number) => ({ length: width, offset: width * i, index: i }), [width]);

  const badgeEl = (
    <View style={styles.badge}>
      {badge ? <View style={[styles.badgeDot, { backgroundColor: t.colors.brand }]} /> : null}
      <Text style={[styles.badgeText, { color: badge ? t.colors.brandDark : MUTED }]} numberOfLines={1}>
        {badge ?? NOT_AVAILABLE}
      </Text>
    </View>
  );

  if (images.length === 0) {
    return (
      <View onLayout={onLayout} style={[styles.empty, { height, backgroundColor: t.colors.surfaceAlt }]}>
        <Ionicons name="storefront-outline" size={56} color="#CBD5E1" />
        <Text style={[styles.emptyText, { color: MUTED }]}>{NOT_AVAILABLE}</Text>
        <View style={styles.badgeWrap}>{badgeEl}</View>
      </View>
    );
  }

  return (
    <View onLayout={onLayout} style={{ height, backgroundColor: t.colors.surfaceAlt }}>
      <FlatList
        ref={listRef}
        data={images}
        keyExtractor={(u, i) => `${i}:${u}`}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={getItemLayout}
        onMomentumScrollEnd={onMomentumEnd}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews
        extraData={width}
      />

      <View style={styles.counter} pointerEvents="none">
        <Text style={styles.counterText}>
          {index + 1} / {images.length}
        </Text>
      </View>
      <View style={styles.badgeWrap} pointerEvents="none">
        {badgeEl}
      </View>

      {many && index > 0 ? (
        <Pressable onPress={() => go(-1)} style={[styles.arrow, { left: 12 }]} hitSlop={8} accessibilityLabel="Previous photo">
          <Ionicons name="chevron-back" size={20} color="#fff" />
        </Pressable>
      ) : null}
      {many && index < images.length - 1 ? (
        <Pressable onPress={() => go(1)} style={[styles.arrow, { right: 12 }]} hitSlop={8} accessibilityLabel="Next photo">
          <Ionicons name="chevron-forward" size={20} color="#fff" />
        </Pressable>
      ) : null}

      {many ? (
        <View style={styles.dots} pointerEvents="none">
          {images.slice(0, 8).map((_, i) => (
            <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
});

interface ViewerProps {
  images: string[];
  /** null = closed */
  index: number | null;
  onClose: () => void;
}

/** Full-screen, swipeable photo viewer. */
export const ImageViewerModal = memo(function ImageViewerModal({ images, index, onClose }: ViewerProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index ?? 0);
  const visible = index !== null && images.length > 0;

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / (width || 1))),
    [width],
  );

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent onShow={() => setCurrent(index ?? 0)}>
      <View style={styles.viewer}>
        {visible ? (
          <FlatList
            data={images}
            keyExtractor={(u, i) => `${i}:${u}`}
            horizontal
            pagingEnabled
            initialScrollIndex={Math.min(index ?? 0, images.length - 1)}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onMomentumEnd}
            windowSize={3}
            renderItem={({ item }) => (
              <RobustImage uri={item} resizeMode="contain" style={{ width, height }} fallbackIcon="image-outline" fallbackBackgroundColor="#000" />
            )}
          />
        ) : null}
        <View style={[styles.viewerBar, { top: insets.top + 8 }]} pointerEvents="box-none">
          <Text style={styles.counterText}>
            {Math.min(current, Math.max(images.length - 1, 0)) + 1} / {images.length}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.viewerClose} accessibilityLabel="Close gallery">
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  empty: { alignItems: "center", justifyContent: "center", gap: 6 },
  emptyText: { fontSize: 13, letterSpacing: 0.25 },
  counter: {
    position: "absolute",
    top: 14,
    left: 14,
    backgroundColor: "rgba(15,23,42,0.55)",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  counterText: { color: "#fff", fontFamily: "Roboto_700Bold", fontSize: 14, letterSpacing: 0.25 },
  badgeWrap: { position: "absolute", top: 14, right: 14 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(21,128,61,0.25)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: 190,
  },
  badgeDot: { width: 8, height: 8, borderRadius: 4 },
  badgeText: { fontFamily: "Roboto_700Bold", fontSize: 13, letterSpacing: 0.25 },
  arrow: {
    position: "absolute",
    top: "50%",
    marginTop: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(71,85,105,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  dots: { position: "absolute", right: 14, bottom: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.6)" },
  dotActive: { width: 24, backgroundColor: "#fff" },
  viewer: { flex: 1, backgroundColor: "#000" },
  viewerBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  viewerClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
});
