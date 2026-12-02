import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import {
  Animated,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type FormSheetModalProps = {
  visible: boolean;
  onClose: () => void;

  // Header
  title: string;
  subtitle?: string;

  // Body
  children: ReactNode;
  scroll?: boolean; // default true
  contentContainerStyle?: StyleProp<ViewStyle>;

  // Footer (optional actions like Cancel/Save)
  footer?: ReactNode;

  // Behavior
  dismissOnBackdrop?: boolean; // default true
  /** Left-aligned title + close button in one tight row. */
  compactHeader?: boolean;
  /** Sheet fills almost the whole screen (e.g. comments) instead of max 80%. */
  fullHeight?: boolean;
  /** Opt-in: shows a drag handle and lets the user swipe the sheet down to dismiss it. */
  showHandle?: boolean;
  /** Fired once the sheet is on screen (after the slide-in). */
  onShow?: () => void;
};

type PanHandlers = ReturnType<typeof PanResponder.create>["panHandlers"];

/** Sheet container that follows a downward drag on its handle/header zone and
 * dismisses past a threshold. Rendered inside the Modal, so it remounts (and
 * the offset resets) every time the sheet opens. */
function SwipeDismissPanel({
  onClose,
  style,
  children,
}: {
  onClose: () => void;
  style: StyleProp<ViewStyle>;
  children: (panHandlers: PanHandlers) => ReactNode;
}) {
  const [translateY] = useState(() => new Animated.Value(0));
  const { height } = useWindowDimensions();

  const panResponder = useMemo(() => {
    const snapBack = () =>
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 100 || g.vy > 0.8) {
          Animated.timing(translateY, { toValue: height, duration: 180, useNativeDriver: true }).start(onClose);
        } else {
          snapBack();
        }
      },
      onPanResponderTerminate: snapBack,
    });
  }, [translateY, height, onClose]);

  return (
    <Animated.View style={[style, { transform: [{ translateY }] }]}>
      {children(panResponder.panHandlers)}
    </Animated.View>
  );
}

export default function FormSheetModal({
  visible,
  onClose: onCloseProp,
  title,
  subtitle,
  children,
  scroll = true,
  contentContainerStyle,
  footer,
  dismissOnBackdrop = true,
  compactHeader = false,
  fullHeight = false,
  showHandle = false,
  onShow,
}: FormSheetModalProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Every close path (X, backdrop, swipe, Android back) blurs the focused input first, in the same
  // tap. If the sheet is unmounted while the input still has focus, the keyboard hides only after
  // the Modal window is gone: a second tap, a stuck keyboard-sized gap, or a frozen half-open sheet.
  const onClose = useCallback(() => {
    Keyboard.dismiss();
    onCloseProp();
  }, [onCloseProp]);

  useEffect(() => {
    // iOS reports the keyboard BEFORE it animates (Will*), Android only after (Did*). Using Did* on
    // iOS kept the nav-bar inset (+16) stacked on the keyboard padding for the whole animation, then
    // snapped it away — the blank gap above the keyboard and the layout jump.
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvt, () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const Header = compactHeader ? (
    <View style={styles.compactHeaderRow}>
      <Text style={[styles.compactTitle, { color: t.colors.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <TouchableOpacity
        onPress={onClose}
        hitSlop={8}
        style={styles.compactClose}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Ionicons name="close" size={22} color={t.colors.textSecondary} />
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.headerRow}>
      {/* Spacer to keep title centered relative to close icon */}
      <View style={{ width: 24, height: 24 }} />

      <View style={{ flex: 1, alignItems: "center" }}>
        <Text style={[t.typography.modalTitle, { color: t.colors.textPrimary }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={{
              ...t.typography.body,
              color: t.colors.textSecondary,
            }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      <TouchableOpacity
        onPress={onClose}
        // The icon is 24px; the slop brings the touch target to >= 44px without changing layout.
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Ionicons name="close" size={24} color={t.colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );

  const Body = scroll ? (
    <ScrollView
      contentContainerStyle={[{ flexGrow: 1 }, contentContainerStyle]}
      scrollEnabled={true}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      bounces={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[fullHeight && { flex: 1 }, contentContainerStyle]}>{children}</View>
  );

  const containerStyle = [
    styles.modalContainer,
    {
      backgroundColor: t.colors.surface,
      // Keyboard open: the sheet already sits above it, so the nav-bar/home-indicator
      // inset would only waste space between the input and the keyboard.
      paddingBottom: keyboardOpen ? 8 : insets.bottom + 16,
      ...(fullHeight ? { height: "92%" as const, paddingTop: 16 } : { maxHeight: "80%" as const }),
      ...(showHandle ? { paddingTop: 8 } : null),
    },
  ];

  const sheetContent = (panHandlers?: PanHandlers) => (
    <>
      {showHandle ? (
        <View {...panHandlers}>
          <View style={styles.handleZone}>
            <View style={[styles.handle, { backgroundColor: t.colors.textSecondary }]} />
          </View>
          {Header}
        </View>
      ) : (
        Header
      )}
      {Body}
      {footer ? <View style={styles.footerContainer}>{footer}</View> : null}
    </>
  );

  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      onShow={onShow}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : keyboardOpen ? "height" : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
        {/* <TouchableWithoutFeedback onPress={Keyboard.dismiss}> */}
          <View style={styles.modalBackdrop}>
            <TouchableOpacity
              style={styles.backdropTouchable}
              activeOpacity={1}
              onPress={dismissOnBackdrop ? onClose : undefined}
            />
            {showHandle ? (
              <SwipeDismissPanel onClose={onClose} style={containerStyle}>
                {sheetContent}
              </SwipeDismissPanel>
            ) : (
              <View style={containerStyle}>{sheetContent()}</View>
            )}
          </View>
        {/* </TouchableWithoutFeedback> */}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  backdropTouchable: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    width: "100%",
  },
  handleZone: { alignItems: "center", paddingTop: 4, paddingBottom: 10 },
  handle: { width: 40, height: 4, borderRadius: 2, opacity: 0.35 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  compactHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  compactTitle: { flex: 1, fontSize: 18, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" }, // = typography.modalTitle
  compactClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  footerContainer: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.08)",
  },
});
