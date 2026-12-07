import { useEvent } from "expo";
import { Image } from "expo-image";
import * as SplashScreen from "expo-splash-screen";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, StatusBar, StyleSheet, View } from "react-native";
import { useAuthStore } from "@/store/useAuthStore";
import { useUserStore } from "@/store/useUserStore";

// Keep the (static) native splash up until the video's first frame is ready.
SplashScreen.preventAutoHideAsync().catch(() => {});

const VIDEO = require("../../assets/images/my-terrace-splash.mp4");
const FALLBACK_IMAGE = require("../../assets/images/splash-icon.png");

const PLAYBACK_RATE = 0.8;
const END_HOLD_MS = 300; // keep the finished logo on screen briefly
const EXIT_MS = 300;
const EXIT_SCALE = 1.15;
const FIRST_FRAME_TIMEOUT_MS = 2500; // no frame by now => treat as a failure
const STORE_WAIT_MS = 4000; // never hold the splash forever for hydration
const FALLBACK_HOLD_MS = 600;

// Cold launch only: a remount of the root layout must not replay the video.
let splashFinished = false;

const hideNative = () => SplashScreen.hideAsync().catch(() => {});

function useStoresReady() {
  const a = useAuthStore((s) => s._hasHydrated);
  const u = useUserStore((s) => s._hasHydrated);
  return a && u;
}

type PlayerProps = { onEnded: () => void; onFailed: (why: string) => void };

const VideoLayer = memo(function VideoLayer({ onEnded, onFailed }: PlayerProps) {
  const player = useVideoPlayer(VIDEO, (p) => {
    p.loop = false;
    p.muted = true;
    p.playbackRate = PLAYBACK_RATE;
    p.preservesPitch = true;
    p.play();
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const gotFrame = useRef(false);

  useEffect(() => {
    let hold: ReturnType<typeof setTimeout> | undefined;
    const end = player.addListener("playToEnd", () => {
      hold = setTimeout(onEnded, END_HOLD_MS);
    });
    return () => {
      end.remove();
      if (hold) clearTimeout(hold);
    };
  }, [player, onEnded]);

  useEffect(() => {
    if (status === "error") onFailed("player status error");
  }, [status, onFailed]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (!gotFrame.current) onFailed("first frame timeout");
    }, FIRST_FRAME_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [onFailed]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
      onFirstFrameRender={() => {
        gotFrame.current = true;
        hideNative();
      }}
    />
  );
});

export default function VideoSplash() {
  const [visible, setVisible] = useState(!splashFinished);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const storesReady = useStoresReady();
  const anim = useRef(new Animated.Value(0)).current;
  const exiting = useRef(false);

  const onEnded = useCallback(() => setEnded(true), []);
  const onFailed = useCallback((why: string) => {
    console.warn("[VideoSplash] falling back to static splash:", why);
    hideNative();
    setFailed(true);
  }, []);

  // Fallback: show the static image briefly, then continue.
  useEffect(() => {
    if (!failed) return;
    const t = setTimeout(() => setEnded(true), FALLBACK_HOLD_MS);
    return () => clearTimeout(t);
  }, [failed]);

  // Don't wait on hydration forever once playback is over.
  const [storeTimeout, setStoreTimeout] = useState(false);
  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(() => setStoreTimeout(true), STORE_WAIT_MS);
    return () => clearTimeout(t);
  }, [ended]);

  useEffect(() => {
    if (!visible || !ended || !(storesReady || storeTimeout) || exiting.current) return;
    exiting.current = true;
    Animated.timing(anim, {
      toValue: 1,
      duration: EXIT_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      splashFinished = true;
      setVisible(false); // unmounts the player and releases it
    });
  }, [visible, ended, storesReady, storeTimeout, anim]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="auto"
      style={[
        styles.root,
        {
          opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1, EXIT_SCALE] }) }],
        },
      ]}
    >
      <StatusBar hidden />
      {failed ? (
        <View style={styles.fallback}>
          <Image source={FALLBACK_IMAGE} style={styles.fallbackImg} contentFit="contain" />
        </View>
      ) : (
        <VideoLayer onEnded={onEnded} onFailed={onFailed} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#FFFFFF", zIndex: 9999, elevation: 9999 },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  fallbackImg: { width: 200, height: 200 },
});
