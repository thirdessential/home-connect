// Loading / error / empty / footer pieces shared by the paged deal lists.

import EmptyState from "@/components/common/EmptyState";
import ActionButton from "@/components/inputs/ActionButton";
import Skeleton from "@/components/UI/Skeleton";
import { useTheme } from "@/theme/theme";
import type { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

/** Placeholder cards while the first page loads (never shown for background refreshes). */
export const DealSkeletonList = memo(function DealSkeletonList({ count = 3 }: { count?: number }) {
  const t = useTheme();
  return (
    <View accessibilityLabel="Loading deals" style={{ paddingTop: 4 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, overflow: "hidden", backgroundColor: t.colors.surface }}>
          <Skeleton height={170} borderRadius={0} />
          <View style={{ padding: 16, gap: 10 }}>
            <Skeleton width="50%" height={14} />
            <Skeleton width="85%" height={20} />
            <Skeleton width="45%" height={24} />
            <Skeleton height={44} />
            <Skeleton height={6} borderRadius={999} />
            <Skeleton height={42} borderRadius={12} />
          </View>
        </View>
      ))}
    </View>
  );
});

export function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: 32, gap: 12 }}>
      <Text style={[t.typography.h5, { color: t.colors.text, textAlign: "center", fontFamily: "Roboto_700Bold" }]}>Couldn&apos;t load</Text>
      <Text style={[t.typography.body, { color: t.colors.secondaryText, textAlign: "center" }]}>{message}</Text>
      <ActionButton title="Try again" onPress={onRetry} size="md" fullWidth={false} leftIconName="refresh" />
    </View>
  );
}

export function ListEmpty({ icon, title, subtitle }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string }) {
  return <EmptyState icon={icon} title={title} subtitle={subtitle} containerStyle={{ paddingVertical: 48 }} />;
}

/** Footer of a paged list: spinner while loading more, or an inline retry if the next page failed. */
export function ListFooter({ loadingMore, error, onRetry }: { loadingMore: boolean; error: string | null; onRetry: () => void }) {
  const t = useTheme();
  if (loadingMore) return <ActivityIndicator style={{ marginVertical: 20 }} color={t.colors.brandDark} />;
  if (error)
    return (
      <Pressable onPress={onRetry} accessibilityRole="button" style={{ alignItems: "center", paddingVertical: 20 }}>
        <Text style={{ color: t.colors.error, fontSize: 14 }}>{error} Tap to retry.</Text>
      </Pressable>
    );
  return <View style={{ height: 12 }} />;
}

/** Horizontal filter chips (green when selected, grey otherwise), with an optional count badge. */
export const ChipRow = memo(function ChipRow({
  chips,
  selected,
  onSelect,
}: {
  chips: { key: string; label: string; count?: number }[];
  selected: string;
  onSelect: (key: string) => void;
}) {
  const t = useTheme();
  return (
    // flexGrow/flexShrink 0: a horizontal ScrollView otherwise stretches vertically inside a column layout
    // (the clipped / oversized tab bar) and squeezes the list below it.
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 8, alignItems: "center" }}
      keyboardShouldPersistTaps="handled"
    >
      {chips.map((c) => {
        const on = c.key === selected;
        return (
          <Pressable
            key={c.key}
            onPress={() => onSelect(c.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              height: 34,
              justifyContent: "center",
              paddingHorizontal: 14,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: on ? t.colors.brandDark : t.colors.border,
              backgroundColor: on ? t.colors.brandWeak : t.colors.surfaceAlt,
            }}
          >
            <Text numberOfLines={1} style={{ color: on ? t.colors.brandDark : t.colors.text, fontSize: 14, letterSpacing: 0.25, fontFamily: on ? "Roboto_700Bold" : "Roboto_400Regular" }}>
              {c.label}
              {typeof c.count === "number" && c.count > 0 ? ` (${c.count})` : ""}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});
