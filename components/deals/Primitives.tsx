// Small shared building blocks for the Wholesale Deals screens (header, pills, progress, rows).
// Visual language follows the Events screens: green brand accents, rounded cards, theme tokens only.

import type { Tone } from "@/lib/dealUi";
import { manropeFamily } from "@/theme/fonts";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ThemeT = ReturnType<typeof useTheme>;

export function toneColors(t: ThemeT, tone: Tone): { bg: string; fg: string } {
  switch (tone) {
    case "success":
      return { bg: t.colors.brandWeak, fg: t.colors.brandDark };
    case "info":
      return { bg: t.isDark ? "rgba(59,130,246,0.18)" : "#EFF6FF", fg: t.isDark ? "#93C5FD" : "#1D4ED8" };
    case "warning":
      return { bg: t.isDark ? "rgba(245,158,11,0.18)" : "#FEF3C7", fg: t.isDark ? "#FBBF24" : "#92400E" };
    case "danger":
      return { bg: t.isDark ? "rgba(220,38,38,0.18)" : "#FEE2E2", fg: t.isDark ? "#FCA5A5" : "#B91C1C" };
    default:
      return { bg: t.isDark ? "#334155" : "#E2E8F0", fg: t.isDark ? "#E2E8F0" : "#334155" };
  }
}

/** Rounded status / indicator pill (Active, Goal Met, Sold Out, Delivered, ...). */
export const Pill = memo(function Pill({ label, tone = "neutral", icon, style }: { label: string; tone?: Tone; icon?: keyof typeof Ionicons.glyphMap; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const c = toneColors(t, tone);
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }, style]} accessibilityLabel={label}>
      {icon ? <Ionicons name={icon} size={12} color={c.fg} /> : null}
      <Text style={[styles.pillText, { color: c.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
});

/** Screen header used by every deals page: back, centred title, optional right actions. */
export function DealsHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8, backgroundColor: t.colors.surface }]}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Go back" style={[styles.headerBtn, { backgroundColor: t.colors.surfaceAlt }]}>
        <Ionicons name="arrow-back" size={20} color={t.colors.text} />
      </Pressable>
      <Text numberOfLines={1} style={[styles.headerTitle, { color: t.colors.brandDark }]}>
        {title}
      </Text>
      <View style={styles.headerRight}>{right ?? <View style={styles.headerBtn} />}</View>
    </View>
  );
}

export function IconButton({ icon, onPress, label }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={[styles.headerBtn, { backgroundColor: t.colors.surfaceAlt }]}>
      <Ionicons name={icon} size={20} color={t.colors.text} />
    </Pressable>
  );
}

/** Progress track + fill (value 0..100). */
export const ProgressBar = memo(function ProgressBar({ percent, active = true, height = 6 }: { percent: number; active?: boolean; height?: number }) {
  const t = useTheme();
  const pct = Math.min(100, Math.max(0, percent));
  return (
    <View style={[styles.track, { height, backgroundColor: t.colors.surfaceAlt }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <View style={{ width: `${pct}%`, height, borderRadius: 999, backgroundColor: active ? t.colors.brand : "#94A3B8" }} />
    </View>
  );
});

export function Section({ title, children, style }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: t.colors.surface, borderColor: t.isDark ? t.colors.border : "#EBEEF2" }, style]}>
      {title ? <Text style={[styles.sectionTitle, { color: t.colors.brandDark }]}>{title}</Text> : null}
      {children}
    </View>
  );
}

/** Label + value line. Renders nothing when the value is empty, so optional data never shows blanks. */
export function InfoRow({ icon, label, value, valueColor }: { icon?: keyof typeof Ionicons.glyphMap; label: string; value?: string | null; valueColor?: string }) {
  const t = useTheme();
  if (value === undefined || value === null || value === "") return null;
  return (
    <View style={styles.infoRow}>
      {icon ? <Ionicons name={icon} size={18} color={t.colors.secondaryText} style={{ marginTop: 2 }} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.infoLabel, { color: t.colors.secondaryText }]}>{label}</Text>
        <Text style={[styles.infoValue, { color: valueColor ?? t.colors.text }]}>{value}</Text>
      </View>
    </View>
  );
}

export function FieldError({ message }: { message?: string }) {
  const t = useTheme();
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: t.colors.error, fontSize: 12, letterSpacing: 0.25, marginTop: -(t.spacing.l - 4), marginBottom: t.spacing.m }}>
      {message}
    </Text>
  );
}

/** Same as FieldError but without the negative margin (for use outside GlobalInput). */
export function InlineError({ message }: { message?: string | null }) {
  const t = useTheme();
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: t.colors.error, fontSize: 12, letterSpacing: 0.25, marginTop: 4 }}>
      {message}
    </Text>
  );
}

/** +/- stepper for integer values. */
export function QuantityStepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  const t = useTheme();
  const canDec = value > min;
  const canInc = value < max;
  return (
    <View style={styles.stepper}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label}`} disabled={!canDec} onPress={() => onChange(value - 1)} style={[styles.stepBtn, !canDec && { opacity: 0.35 }]}>
        <Text style={[styles.stepText, { color: t.colors.text }]}>−</Text>
      </Pressable>
      <Text style={[t.typography.h4, { color: t.colors.text, minWidth: 56, textAlign: "center" }]} accessibilityLabel={`${label}: ${value}`}>
        {value}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label}`} disabled={!canInc} onPress={() => onChange(value + 1)} style={[styles.stepBtn, !canInc && { opacity: 0.35 }]}>
        <Text style={[styles.stepText, { color: t.colors.text }]}>+</Text>
      </Pressable>
    </View>
  );
}

/** 1-5 star display or picker. */
export function Stars({ value, onChange, size = 28 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = (
          <Ionicons name={n <= Math.round(value) ? "star" : "star-outline"} size={size} color={n <= Math.round(value) ? "#F59E0B" : t.colors.secondaryText} />
        );
        return onChange ? (
          <Pressable key={n} onPress={() => onChange(n)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`}>
            {icon}
          </Pressable>
        ) : (
          <View key={n}>{icon}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 11, lineHeight: 16, letterSpacing: 0.4, fontFamily: "Roboto_700Bold", textTransform: "uppercase" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  headerBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, textAlign: "center", fontFamily: manropeFamily("800"), fontSize: 18, letterSpacing: 0.25 },
  headerRight: { flexDirection: "row", gap: 8, minWidth: 36, justifyContent: "flex-end" },
  track: { width: "100%", borderRadius: 999, overflow: "hidden" },
  section: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 13, letterSpacing: 0.5, fontFamily: "Roboto_700Bold", textTransform: "uppercase" },
  infoRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  infoLabel: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  infoValue: { fontSize: 15, letterSpacing: 0.25, lineHeight: 22, fontFamily: "Roboto_700Bold" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 20, fontFamily: "Roboto_700Bold" },
});
