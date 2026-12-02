import { Image } from "expo-image";
import React, { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";

type Props = {
  source: React.ComponentProps<typeof Image>["source"];
  /** True while the keyboard is (about to be) open: no height, fully transparent. */
  collapsed: boolean;
};

/**
 * Bottom illustration of the Login / OTP screens.
 *
 * collapsed → height 0 + opacity 0 immediately (no animation), nothing else changes size because a spacer takes
 * its flex space and keeps the card anchored at the bottom; not collapsed → back to its full flexible height at
 * opacity 1. The image stays mounted and keeps its last full pixel size while collapsed (the zero-height wrapper
 * only clips it), so it is never re-laid-out, re-decoded or reloaded when the keyboard opens/closes.
 */
function AuthHeroImage({ source, collapsed }: Props) {
  const [fullHeight, setFullHeight] = useState(0);

  const onLayout = (e: LayoutChangeEvent) => {
    if (collapsed) return; // only the expanded height is the "original" one
    const h = Math.round(e.nativeEvent.layout.height);
    setFullHeight((cur) => (h > 0 && Math.abs(cur - h) > 1 ? h : cur));
  };

  return (
    <>
      <View
        onLayout={onLayout}
        pointerEvents="none"
        needsOffscreenAlphaCompositing
        style={[styles.wrap, collapsed ? styles.collapsed : null, { opacity: collapsed ? 0 : 1 }]}
      >
        <Image
          source={source}
          style={fullHeight > 0 ? [styles.fixed, { height: fullHeight }] : StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
          transition={0}
          cachePolicy="memory-disk"
        />
      </View>
      {collapsed ? <View style={styles.spacer} /> : null}
    </>
  );
}

export default React.memo(
  AuthHeroImage,
  (prev, next) => prev.collapsed === next.collapsed && prev.source === next.source,
);

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: 0,
    overflow: "hidden",
    backgroundColor: "#EDE7DD",
  },
  collapsed: { flexGrow: 0, flexShrink: 0, flexBasis: 0, height: 0, minHeight: 0 },
  spacer: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0 },
  fixed: { position: "absolute", top: 0, left: 0, right: 0 },
});
