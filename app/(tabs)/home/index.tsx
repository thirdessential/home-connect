import HomeHeader from "@/components/common/HomeHeader";
import { createTapGuard } from "@/lib/tapGuard";
import { useNotificationStore } from "@/store/useNotificationStore";
import { router } from "expo-router";
import { useCallback, useRef } from "react";
import { View } from "react-native";
import HomeScreen from "./HomeScreen";

export default function HomeIndexScreen() {
  const hasUnread = useNotificationStore((s) => s.items.some((i) => !i.read));
  // A quick double tap on the bell must not open Notifications twice.
  const bellGuard = useRef(createTapGuard()).current;
  const handleBellPress = useCallback(() => {
    if (bellGuard()) router.push("/(shared)/notifications" as any);
  }, [bellGuard]);
  return (
    <View style={{ flex: 1 }}>
      <HomeHeader hasUnread={hasUnread} onBellPress={handleBellPress} />
      <HomeScreen />
    </View>
  );
}
