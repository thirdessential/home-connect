import { useTheme } from "@/theme/theme";
import type { CropOption, CropRatioKey } from "@/types/imageUpload.type";
import * as ImageManipulator from "expo-image-manipulator";
import { memo, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const HEADER_H = 56;
const FOOTER_H = 112;
const PAD = 16;
const MIN_FRAME = 80;
const MAX_ZOOM = 6;
const LABEL: Record<CropOption, string> = { free: "All", "1:1": "1:1", "4:3": "4:3", "4:5": "4:5", "16:9": "16:9", "9:16": "9:16" };

type Rect = { x: number; y: number; w: number; h: number };

/** Keeps the image covering the crop frame and within sane zoom. Pure — runs on JS or UI thread. */
function clampImg(s: number, tx: number, ty: number, f: Rect, bw: number, bh: number, sw: number, sh: number) {
  "worklet";
  const sMin = Math.max(f.w / bw, f.h / bh);
  const ns = Math.min(Math.max(s, sMin), Math.max(sMin, MAX_ZOOM));
  const halfW = (bw * ns) / 2;
  const halfH = (bh * ns) / 2;
  const cx = sw / 2;
  const cy = sh / 2;
  const ncx = Math.min(Math.max(cx + tx, f.x + f.w - halfW), f.x + halfW);
  const ncy = Math.min(Math.max(cy + ty, f.y + f.h - halfH), f.y + halfH);
  return { s: ns, tx: ncx - cx, ty: ncy - cy };
}

function ratioValue(k: Exclude<CropOption, "free">) {
  const [w, h] = k.split(":").map(Number);
  return w / h;
}

function fixedFrame(k: Exclude<CropOption, "free">, sw: number, sh: number): Rect {
  const r = ratioValue(k);
  const w = Math.min(sw - PAD * 2, (sh - PAD * 2) * r);
  const h = w / r;
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}

type Props = {
  visible: boolean;
  uri: string;
  width: number;
  height: number;
  /** One entry = locked ratio (no selector, no resize). */
  ratios: CropOption[];
  initial: CropOption;
  quality: number;
  maxDimension: number;
  onCancel: () => void;
  onDone: (r: { uri: string; width: number; height: number; ratio: CropRatioKey }) => void;
};

function Corner({ at, fx, fy, fw, fh, apply }: { at: "tl" | "tr" | "bl" | "br"; fx: any; fy: any; fw: any; fh: any; apply: (f: Rect) => void }) {
  const start = useSharedValue<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const g = Gesture.Pan()
    .onStart(() => {
      start.value = { x: fx.value, y: fy.value, w: fw.value, h: fh.value };
    })
    .onUpdate((e) => {
      const s0 = start.value;
      let x0 = s0.x;
      let y0 = s0.y;
      let x1 = s0.x + s0.w;
      let y1 = s0.y + s0.h;
      if (at === "tl" || at === "bl") x0 = Math.min(Math.max(s0.x + e.translationX, 0), x1 - MIN_FRAME);
      else x1 = Math.max(Math.min(s0.x + s0.w + e.translationX, 1e5), x0 + MIN_FRAME);
      if (at === "tl" || at === "tr") y0 = Math.min(Math.max(s0.y + e.translationY, 0), y1 - MIN_FRAME);
      else y1 = Math.max(Math.min(s0.y + s0.h + e.translationY, 1e5), y0 + MIN_FRAME);
      apply({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    });
  const style = useAnimatedStyle(() => ({
    left: (at === "tl" || at === "bl" ? fx.value : fx.value + fw.value) - 22,
    top: (at === "tl" || at === "tr" ? fy.value : fy.value + fh.value) - 22,
  }));
  return (
    <GestureDetector gesture={g}>
      <Animated.View style={[styles.handle, style]}>
        <View style={[styles.corner, at[0] === "t" ? { top: 18 } : { bottom: 18 }, at[1] === "l" ? { left: 18 } : { right: 18 }]} />
      </Animated.View>
    </GestureDetector>
  );
}

function CropScreen({ visible, uri, width: iw, height: ih, ratios, initial, quality, maxDimension, onCancel, onDone }: Props) {
  const t = useTheme();
  const { width: sw, height: wh } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sh = Math.max(200, wh - insets.top - insets.bottom - HEADER_H - FOOTER_H);
  const locked = ratios.length === 1;
  const [sel, setSel] = useState<CropOption>(initial);
  const [busy, setBusy] = useState(false);

  // Base (contain) size of the image on the stage.
  const b = Math.min(sw / iw, sh / ih);
  const bw = iw * b;
  const bh = ih * b;

  const first = useMemo<Rect>(() => {
    if (initial === "free") {
      const k = Math.min((sw - PAD * 2) / bw, (sh - PAD * 2) / bh, 1);
      const w = bw * k;
      const h = bh * k;
      return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
    }
    return fixedFrame(initial, sw, sh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fx = useSharedValue(first.x);
  const fy = useSharedValue(first.y);
  const fw = useSharedValue(first.w);
  const fh = useSharedValue(first.h);
  const c0 = clampImg(0, 0, 0, first, bw, bh, sw, sh);
  const s = useSharedValue(c0.s);
  const tx = useSharedValue(c0.tx);
  const ty = useSharedValue(c0.ty);

  const frame = (): Rect => {
    "worklet";
    return { x: fx.value, y: fy.value, w: fw.value, h: fh.value };
  };

  // Frame edited live (free mode): resize and keep the image covering it.
  const applyFrame = useCallback(
    (f: Rect) => {
      "worklet";
      fx.value = f.x;
      fy.value = f.y;
      fw.value = f.w;
      fh.value = f.h;
      const c = clampImg(s.value, tx.value, ty.value, f, bw, bh, sw, sh);
      s.value = c.s;
      tx.value = c.tx;
      ty.value = c.ty;
    },
    [fx, fy, fw, fh, s, tx, ty, bw, bh, sw, sh],
  );

  const pickRatio = useCallback(
    (k: CropOption) => {
      setSel(k);
      if (k === "free") return; // keep the current frame, now resizable
      const f = fixedFrame(k, sw, sh);
      const c = clampImg(s.value, tx.value, ty.value, f, bw, bh, sw, sh);
      const cfg = { duration: 220 };
      fx.value = withTiming(f.x, cfg);
      fy.value = withTiming(f.y, cfg);
      fw.value = withTiming(f.w, cfg);
      fh.value = withTiming(f.h, cfg);
      s.value = withTiming(c.s, cfg);
      tx.value = withTiming(c.tx, cfg);
      ty.value = withTiming(c.ty, cfg);
    },
    [sw, sh, bw, bh, fx, fy, fw, fh, s, tx, ty],
  );

  const startT = useSharedValue({ s: 1, x: 0, y: 0 });
  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .onStart(() => {
        startT.value = { s: s.value, x: tx.value, y: ty.value };
      })
      .onUpdate((e) => {
        const c = clampImg(s.value, startT.value.x + e.translationX, startT.value.y + e.translationY, frame(), bw, bh, sw, sh);
        tx.value = c.tx;
        ty.value = c.ty;
      });
    const pinch = Gesture.Pinch()
      .onStart(() => {
        startT.value = { s: s.value, x: tx.value, y: ty.value };
      })
      .onUpdate((e) => {
        const ns = startT.value.s * e.scale;
        const k = ns / startT.value.s;
        const px = e.focalX - sw / 2;
        const py = e.focalY - sh / 2;
        const c = clampImg(ns, px + (startT.value.x - px) * k, py + (startT.value.y - py) * k, frame(), bw, bh, sw, sh);
        s.value = c.s;
        tx.value = c.tx;
        ty.value = c.ty;
      });
    return Gesture.Simultaneous(pan, pinch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bw, bh, sw, sh]);

  const imgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: s.value }],
  }));
  const frameStyle = useAnimatedStyle(() => ({ left: fx.value, top: fy.value, width: fw.value, height: fh.value }));
  const dimTop = useAnimatedStyle(() => ({ height: fy.value }));
  const dimBottom = useAnimatedStyle(() => ({ top: fy.value + fh.value }));
  const dimLeft = useAnimatedStyle(() => ({ top: fy.value, height: fh.value, width: fx.value }));
  const dimRight = useAnimatedStyle(() => ({ top: fy.value, height: fh.value, left: fx.value + fw.value }));

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const f = frame();
      const disp = b * s.value; // display px per image px
      const left = sw / 2 + tx.value - (bw * s.value) / 2;
      const top = sh / 2 + ty.value - (bh * s.value) / 2;
      const originX = Math.max(0, Math.round((f.x - left) / disp));
      const originY = Math.max(0, Math.round((f.y - top) / disp));
      const width = Math.max(1, Math.min(iw - originX, Math.round(f.w / disp)));
      const height = Math.max(1, Math.min(ih - originY, Math.round(f.h / disp)));
      const actions: ImageManipulator.Action[] = [{ crop: { originX, originY, width, height } }];
      // Cap the longest edge only when larger; never upscale, aspect preserved.
      if (Math.max(width, height) > maxDimension) {
        actions.push(width >= height ? { resize: { width: maxDimension } } : { resize: { height: maxDimension } });
      }
      const out = await ImageManipulator.manipulateAsync(uri, actions, { compress: quality, format: ImageManipulator.SaveFormat.JPEG });
      const r = out.width / out.height;
      const ratio = (["1:1", "4:3", "4:5", "16:9", "9:16"] as CropRatioKey[]).reduce((best, k) =>
        Math.abs(ratioValue(k) - r) < Math.abs(ratioValue(best) - r) ? k : best, "1:1" as CropRatioKey);
      onDone({ uri: out.uri, width: out.width, height: out.height, ratio });
    } catch {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <GestureHandlerRootView style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <Pressable onPress={onCancel} hitSlop={10} disabled={busy}>
            <Text style={styles.headerBtn}>Cancel</Text>
          </Pressable>
          <Text style={styles.title}>Crop</Text>
          <Pressable onPress={confirm} hitSlop={10} disabled={busy}>
            {busy ? <ActivityIndicator color={t.colors.brand} /> : <Text style={[styles.headerBtn, { color: t.colors.brand }]}>Done</Text>}
          </Pressable>
        </View>

        <GestureDetector gesture={gesture}>
          <View style={{ width: sw, height: sh, overflow: "hidden" }}>
            <Animated.View style={[{ position: "absolute", left: (sw - bw) / 2, top: (sh - bh) / 2, width: bw, height: bh }, imgStyle]}>
              <Image source={{ uri }} style={{ width: bw, height: bh }} resizeMode="stretch" />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.dim, { top: 0, left: 0, right: 0 }, dimTop]} />
            <Animated.View pointerEvents="none" style={[styles.dim, { left: 0, right: 0, bottom: 0 }, dimBottom]} />
            <Animated.View pointerEvents="none" style={[styles.dim, { left: 0 }, dimLeft]} />
            <Animated.View pointerEvents="none" style={[styles.dim, { right: 0 }, dimRight]} />
            <Animated.View pointerEvents="none" style={[styles.frame, frameStyle]} />
            {sel === "free" && !locked ? (
              <>
                {(["tl", "tr", "bl", "br"] as const).map((c) => (
                  <Corner key={c} at={c} fx={fx} fy={fy} fw={fw} fh={fh} apply={applyFrame as any} />
                ))}
              </>
            ) : null}
          </View>
        </GestureDetector>

        <View style={styles.footer}>
          {locked ? (
            <Text style={styles.hint}>{LABEL[ratios[0]]} · pinch to zoom, drag to reposition</Text>
          ) : (
            <View style={styles.chips}>
              {ratios.map((k) => {
                const on = k === sel;
                return (
                  <Pressable
                    key={k}
                    onPress={() => pickRatio(k)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.chip, on ? { backgroundColor: t.colors.brand, borderColor: t.colors.brand } : null]}
                  >
                    <Text style={[styles.chipText, on ? { color: t.colors.onBrand, fontFamily: "Roboto_700Bold" } : null]}>{LABEL[k]}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export default memo(CropScreen);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  header: { height: HEADER_H, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  headerBtn: { color: "#fff", fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  title: { color: "#fff", fontSize: 18, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  dim: { position: "absolute", backgroundColor: "rgba(0,0,0,0.6)" },
  frame: { position: "absolute", borderWidth: 1.5, borderColor: "#fff" },
  handle: { position: "absolute", width: 44, height: 44 },
  corner: { position: "absolute", width: 8, height: 8, backgroundColor: "#fff", borderRadius: 4 },
  footer: { height: FOOTER_H, justifyContent: "center", alignItems: "center", paddingHorizontal: 16 },
  chips: { flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "center" },
  chip: { paddingHorizontal: 18, height: 40, minWidth: 64, borderRadius: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.45)", alignItems: "center", justifyContent: "center" },
  chipText: { color: "#fff", fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  hint: { color: "rgba(255,255,255,0.7)", fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
});
