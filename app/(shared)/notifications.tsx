import { useNotificationStore } from "@/store/useNotificationStore";
import { useToast } from "@/components/common/Toast";
import { notificationRoute } from "@/lib/notificationRoute";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { memo, useCallback } from "react";
import { ActivityIndicator, Dimensions, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { SafeAreaView } from "react-native-safe-area-context";
import type { AppNotification } from "@/store/useNotificationStore";

const SCREEN_W = Dimensions.get("window").width;
const DELETE_W = 88;
const FULL_SWIPE = SCREEN_W * 0.45;
const ROW_GAP = 8;

// Whole swipe runs on the UI thread (Gesture Handler + Reanimated shared values):
// no React state updates per frame. The row slides off-screen left, then collapses
// its height + margin, so siblings glide up as part of the same motion. The store
// removal (and API call) is dispatched once the collapse has finished.
const NotificationRow = memo(function NotificationRow({
  item,
  onRead,
  onRemove,
}: {
  item: AppNotification;
  onRead: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const t = useTheme();
  const x = useSharedValue(0);
  const startX = useSharedValue(0);
  const measured = useSharedValue(0);
  const height = useSharedValue(-1); // -1 = not collapsing, natural height
  const gap = useSharedValue(ROW_GAP);
  const dismissing = useSharedValue(false);
  const id = item.id;

  const dismiss = () => {
    "worklet";
    if (dismissing.value) return;
    dismissing.value = true;
    height.value = measured.value;
    x.value = withTiming(-SCREEN_W, { duration: 200, easing: Easing.out(Easing.cubic) }, (done) => {
      if (!done) return;
      gap.value = withTiming(0, { duration: 180 });
      height.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) }, (fin) => {
        if (fin) scheduleOnRN(onRemove, id);
      });
    });
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-12, 12])
    .onStart(() => {
      startX.value = x.value;
    })
    .onUpdate((e) => {
      if (dismissing.value) return;
      // Right-to-left only: never travel right of the resting position.
      x.value = Math.min(0, startX.value + e.translationX);
    })
    .onEnd((e) => {
      if (dismissing.value) return;
      const projected = x.value + e.velocityX * 0.1;
      if (projected <= -FULL_SWIPE) dismiss();
      else if (projected <= -DELETE_W / 2) x.value = withSpring(-DELETE_W, { damping: 22, stiffness: 260, mass: 0.6 });
      else x.value = withSpring(0, { damping: 22, stiffness: 260, mass: 0.6 });
    });

  const rowStyle = useAnimatedStyle(() =>
    height.value >= 0
      ? { height: height.value, marginBottom: gap.value, opacity: height.value / Math.max(measured.value, 1) }
      : { marginBottom: gap.value },
  );
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const redStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, -x.value / 6) }));
  // Red layer + icon reveal in step with the finger.
  const deleteStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, -x.value / 24),
    transform: [{ scale: 0.8 + 0.2 * Math.min(1, -x.value / DELETE_W) }],
  }));

  return (
    <Animated.View
      onLayout={(e) => {
        if (height.value < 0) measured.value = e.nativeEvent.layout.height - ROW_GAP;
      }}
      style={[{ borderRadius: 12, overflow: "hidden" }, rowStyle]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#DC2626", borderRadius: 12 }, redStyle]} />
      <Animated.View
        style={[
          { position: "absolute", right: 0, top: 0, bottom: 0, width: DELETE_W, alignItems: "center", justifyContent: "center" },
          deleteStyle,
        ]}
      >
        <Pressable
          onPress={() => scheduleOnUI(dismiss)}
          accessibilityRole="button"
          accessibilityLabel="Delete notification"
          style={{ flex: 1, width: "100%", alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="trash-outline" size={22} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Roboto_700Bold", marginTop: 2 }}>Delete</Text>
        </Pressable>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={cardStyle}>
          <Pressable
            onPress={() => {
              if (x.value < -4) {
                x.value = withSpring(0);
                return;
              }
              onRead(id);
              // Wholesale Deals notifications open their screen (detail / manage / my orders per `data.screen`).
              if (item.data?.entityType === "deal") router.push(notificationRoute(item.data));
            }}
            style={{
              paddingVertical: 12,
              paddingHorizontal: 12,
              borderRadius: 12,
              backgroundColor: item.read ? t.colors.surface : t.colors.brandWeak,
              borderWidth: 1,
              borderColor: t.colors.border,
              flexDirection: "row",
              gap: 10,
              alignItems: "flex-start",
            }}
          >
            {!item.read && (
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors.brand, marginTop: 6 }} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: item.read ? "Roboto_400Regular" : "Roboto_700Bold", color: t.colors.textPrimary }}>{item.title}</Text>
              {!!item.body && <Text style={{ color: t.colors.textSecondary, marginTop: 2 }}>{item.body}</Text>}
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
});

export default function NotificationsScreen() {
  const t = useTheme();
  const items = useNotificationStore((s) => s.items);
  const loading = useNotificationStore((s) => s.loading);
  const error = useNotificationStore((s) => s.error);
  const fetchAll = useNotificationStore((s) => s.fetchAll);
  const markRead = useNotificationStore((s) => s.markRead);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const removeItem = useNotificationStore((s) => s.remove);
  const { showToast } = useToast();

  const handleRemove = useCallback(
    async (id: string) => {
      if (!useNotificationStore.getState().items.some((i) => i.id === id)) return; // already dismissed
      const ok = await removeItem(id); // row is already visually gone; API runs in background
      showToast(
        ok ? "Notification removed successfully" : "Unable to remove notification. Please try again.",
        ok ? "success" : "error",
      );
    },
    [removeItem, showToast],
  );

  // Backend is the source of truth — re-fetch every time this screen gains focus.
  useFocusEffect(
    useCallback(() => {
      fetchAll();
    }, [fetchAll]),
  );

  const goBack = () => router.back();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "bottom"]}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: t.colors.border,
        }}
      >
        <Pressable onPress={goBack} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={t.colors.textPrimary} />
        </Pressable>
        <Text style={{ fontSize: 18, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: t.colors.textPrimary }}>Notifications</Text>
        <Pressable onPress={markAllRead} hitSlop={12} disabled={!items.length}>
          <Text style={{ fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: items.length ? t.colors.brand : t.colors.textSecondary }}>
            Mark all
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        onRefresh={fetchAll}
        refreshing={loading}
        ListEmptyComponent={
          loading ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 }}>
              <ActivityIndicator color={t.colors.brand} />
            </View>
          ) : error ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 }}>
              <Ionicons name="alert-circle-outline" size={32} color={t.colors.textSecondary} />
              <Text style={{ marginTop: 10, color: t.colors.textSecondary }}>{error}</Text>
              <Pressable onPress={fetchAll} hitSlop={12} style={{ marginTop: 12 }}>
                <Text style={{ color: t.colors.brand, fontFamily: "Roboto_700Bold" }}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 }}>
              <Ionicons name="notifications-outline" size={32} color={t.colors.textSecondary} />
              <Text style={{ marginTop: 10, color: t.colors.textSecondary }}>No notifications yet</Text>
            </View>
          )
        }
        renderItem={({ item }) => <NotificationRow item={item} onRead={markRead} onRemove={handleRemove} />}
      />
    </SafeAreaView>
  );
}
