// "Take Action" bottom sheet for Report Details. Presentation only: the host decides which actions are valid
// (from the server-enforced transition rules) and owns the handlers, confirmations and busy state.
// Slide-in/out animation, dimmed backdrop, drag handle + swipe-to-dismiss, close button, Android back.

import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Keyboard, Modal, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type ReportSheetAction = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: "light" | "solid" | "danger" | "outline";
  onPress: () => void;
};

const MESSAGE_MAX = 500;
const GREEN = "#15803D";
const RED = "#DC2626";

export default function ReportActionSheet({
  visible,
  onClose,
  actions,
  busyKey,
  busy,
  onSubmitContact,
}: {
  visible: boolean;
  onClose: () => void;
  actions: ReportSheetAction[];
  /** Action currently running (shows a spinner on it). */
  busyKey?: string | null;
  busy: boolean;
  /** When given, a "Contact Reporter" button (always first) swaps the sheet content for a message form. Resolves true on success. */
  onSubmitContact?: (message: string) => Promise<boolean>;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [view, setView] = useState<"actions" | "contact">("actions");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [kb, setKb] = useState(0);
  const sendingRef = useRef(false);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(showEvt, (e) => setKb(e.endCoordinates?.height ?? 0));
    const b = Keyboard.addListener(hideEvt, () => setKb(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  const slide = useRef(new Animated.Value(height)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const dim = slide.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: "clamp" });

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setView("actions");
      setMessage("");
      setSendError(null);
      drag.setValue(0);
      Animated.timing(slide, { toValue: 0, duration: 260, useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(slide, { toValue: height, duration: 200, useNativeDriver: true }).start(() => setMounted(false));
    }
  }, [visible, mounted, height, slide, drag]);

  const locked = busy || sending;
  const requestClose = useCallback(() => {
    if (!locked) {
      Keyboard.dismiss();
      onClose();
    }
  }, [locked, onClose]);

  const cancelContact = () => {
    if (sending) return;
    Keyboard.dismiss();
    setView("actions");
    setMessage("");
    setSendError(null);
  };

  const submitContact = async () => {
    const text = message.trim();
    if (sendingRef.current || !onSubmitContact) return;
    if (!text) return setSendError("Please enter a message.");
    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    try {
      const ok = await onSubmitContact(text);
      if (ok) {
        setMessage("");
        Keyboard.dismiss();
        onClose();
      } else {
        setSendError("Couldn't send your message. Please try again.");
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if ((g.dy > 90 || g.vy > 0.8) && !locked) onClose();
          Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
        },
        onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(),
      }),
    [drag, locked, onClose],
  );

  // iOS Modals are not resized by the keyboard, so lift the sheet by its height. On Android the Modal window is already
  // resized above the keyboard (adjustResize): adding the keyboard height again left a blank band (and clamped the sheet).
  const sheetBottomPad = kb > 0 ? (Platform.OS === "ios" ? kb + 12 : 12) : insets.bottom + 16;

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={requestClose} statusBarTranslucent>
      <View style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(15,23,42,0.5)", opacity: dim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} accessibilityLabel="Close sheet" />
        </Animated.View>
        <Animated.View
          style={[styles.sheet, { backgroundColor: t.colors.surface, paddingBottom: sheetBottomPad, transform: [{ translateY: Animated.add(slide, drag) }] }]}
        >
          <View {...pan.panHandlers} style={styles.grab}>
            <View style={styles.handle} />
          </View>
          <Pressable onPress={requestClose} hitSlop={6} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Ionicons name="close" size={22} color="#0F172A" />
          </Pressable>

          {view === "contact" ? (
            <View>
              <Text style={[styles.title, { color: "#0F172A", marginTop: 4 }]}>Contact Reporter</Text>
              <Text style={[styles.subtitle, { color: t.colors.textSecondary }]}>This message is sent to the person who reported this content.</Text>
              <TextInput
                value={message}
                onChangeText={(v) => {
                  setMessage(v);
                  if (sendError) setSendError(null);
                }}
                placeholder="Enter your message..."
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={MESSAGE_MAX}
                editable={!sending}
                textAlignVertical="top"
                accessibilityLabel="Message to reporter"
                style={[styles.input, { color: "#0F172A", borderColor: sendError ? RED : "#CBD5E1" }]}
              />
              <View style={styles.counterRow}>
                {sendError ? <Text style={[styles.err, { flex: 1, marginTop: 0 }]}>{sendError}</Text> : <View style={{ flex: 1 }} />}
                <Text style={[styles.counter, message.length >= MESSAGE_MAX && { color: RED }]}>
                  {message.length}/{MESSAGE_MAX}
                </Text>
              </View>
              <View style={styles.formBtns}>
                <Pressable onPress={cancelContact} disabled={sending} accessibilityRole="button" accessibilityLabel="Cancel" style={[styles.btn, styles.half, { backgroundColor: "#FFFFFF", borderColor: "#86C79B", opacity: sending ? 0.55 : 1 }]}>
                  <Text style={[styles.btnText, { color: GREEN }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={submitContact}
                  disabled={sending || !message.trim()}
                  accessibilityRole="button"
                  accessibilityLabel="Submit"
                  style={[styles.btn, styles.half, { backgroundColor: GREEN, borderColor: GREEN, opacity: !message.trim() && !sending ? 0.5 : 1 }]}
                >
                  {sending ? <ActivityIndicator size="small" color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>Submit</Text>}
                </Pressable>
              </View>
            </View>
          ) : (
            <>
          <View style={styles.banner}>
              <LinearGradient colors={["#E6F7EC", "#F4FBF6"]} style={StyleSheet.absoluteFill} />
              <View style={styles.shieldWrap}>
                <Ionicons name="shield-outline" size={44} color={GREEN} />
                <Text style={styles.shieldMark}>!</Text>
              </View>
            </View>

            <Text style={[styles.title, { color: "#0F172A" }]}>Take Action</Text>
            <Text style={[styles.subtitle, { color: t.colors.textSecondary }]}>Review this report and choose an appropriate action for the reported content.</Text>

            <View style={styles.list}>
              {onSubmitContact ? (
              <TouchableOpacity
                onPress={() => setView("contact")}
                disabled={locked}
                accessibilityRole="button"
                accessibilityLabel="Contact Reporter"
                activeOpacity={0.85}
                style={[styles.btn, { backgroundColor: "#FFFFFF", borderColor: "#86C79B", opacity: locked ? 0.55 : 1 }]}
              >
                <Ionicons name="call-outline" size={20} color={GREEN} />
                <Text style={[styles.btnText, { color: GREEN }]}>Contact Reporter</Text>
              </TouchableOpacity>
            ) : null}
            {actions.map((a) => {
                const c =
                  a.tone === "solid"
                    ? { bg: GREEN, fg: "#FFFFFF", border: GREEN }
                    : a.tone === "danger"
                      ? { bg: "#FDECEC", fg: RED, border: "#FDECEC" }
                      : a.tone === "outline"
                        ? { bg: "#FFFFFF", fg: GREEN, border: "#86C79B" }
                        : { bg: "#E8F6EC", fg: "#166534", border: "#E8F6EC" };
                return (
                  <TouchableOpacity
                    key={a.key}
                    onPress={a.onPress}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={a.label}
                    accessibilityState={{ disabled: busy, busy: busyKey === a.key }}
                    activeOpacity={0.85}
                    style={[styles.btn, { backgroundColor: c.bg, borderColor: c.border, opacity: busy && busyKey !== a.key ? 0.55 : 1 }]}
                  >
                    {busyKey === a.key ? <ActivityIndicator size="small" color={c.fg} /> : <Ionicons name={a.icon} size={20} color={c.fg} />}
                    <Text style={[styles.btnText, { color: c.fg }]} numberOfLines={1}>
                      {a.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            </>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, maxHeight: "92%" },
  grab: { alignItems: "center", paddingTop: 10, paddingBottom: 22 },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: "#CBD5E1" },
  close: { position: "absolute", right: 8, top: 0, width: 38, height: 38, alignItems: "center", justifyContent: "center", zIndex: 2 },
  banner: { height: 110, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center", marginTop: 4 },
  shieldWrap: { width: 76, height: 76, borderRadius: 38, backgroundColor: "rgba(255,255,255,0.7)", alignItems: "center", justifyContent: "center" },
  shieldMark: { position: "absolute", fontSize: 18, lineHeight: 20, color: GREEN, fontFamily: "Roboto_700Bold", top: 26 },
  title: { textAlign: "center", fontSize: 22, letterSpacing: 0.2, fontFamily: "Roboto_700Bold", marginTop: 14 },
  subtitle: { textAlign: "center", fontSize: 14, lineHeight: 20, letterSpacing: 0.2, fontFamily: "Roboto_400Regular", marginTop: 6, marginBottom: 16, paddingHorizontal: 8 },
  list: { gap: 10 },
  btn: { height: 52, borderRadius: 14, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 16 },
  half: { flex: 1 },
  formBtns: { flexDirection: "row", gap: 12, marginTop: 14 },
  input: { minHeight: 120, maxHeight: 200, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 15, lineHeight: 21, fontFamily: "Roboto_400Regular" },
  counterRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  counter: { fontSize: 12, color: "#64748B", fontFamily: "Roboto_400Regular" },
  err: { color: RED, fontSize: 12.5, marginTop: 6, fontFamily: "Roboto_400Regular" },
  btnText: { fontSize: 16, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
});
