import { useEffect, useRef, type ReactNode } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";

/** UI-thread "pop" when `liked` flips to true (small dip on unlike). Wraps any heart icon. */
export default function HeartBounce({ liked, children }: { liked: boolean; children: ReactNode }) {
  const scale = useSharedValue(1);
  const prev = useRef(liked);
  useEffect(() => {
    if (prev.current === liked) return;
    prev.current = liked;
    scale.value = liked
      ? withSequence(withTiming(1.35, { duration: 90 }), withSpring(1, { damping: 8, stiffness: 260 }))
      : withSequence(withTiming(0.85, { duration: 70 }), withSpring(1, { damping: 12, stiffness: 300 }));
  }, [liked, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
