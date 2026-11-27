import { Card } from "@/components/UI/Card";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export interface StatsCardProps {
  title: string;
  value: string | number;
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  isSelected?: boolean;
  type?: "pending" | "approved";
  /** Accent color for the icon, value and (when selected) border. */
  color?: string;
  /** Tinted background for the round icon badge. */
  tint?: string;
  /** Small caption under the value. */
  caption?: string;
  /** While true, shows a spinner instead of `value` — so an in-flight fetch
   * is never mistaken for a real 0. */
  loading?: boolean;
}

const StatsCard = memo(
  ({
    title,
    value,
    icon,
    onPress,
    isSelected = false,
    type = "approved",
    color,
    tint,
    caption,
    loading = false,
  }: StatsCardProps) => {
    const theme = useTheme();

    const accent =
      color ?? (type === "pending" ? "#DC2626" : "#16A34A");
    const badgeTint = tint ?? `${accent}1A`;

    const CardContent = () => (
      <Card
        style={{
          flex: 1,
          flexGrow: 1,
          minWidth: 140,
          minHeight: 150,
          backgroundColor: theme.colors.surface,
          borderRadius: 18,
          padding: 16,
          borderWidth: isSelected ? 2 : 1,
          borderColor: isSelected ? accent : theme.colors.border,
        }}
      >
        <View style={styles.topRow}>
          <View style={[styles.badge, { backgroundColor: badgeTint }]}>
            <Ionicons name={icon} size={19} color={accent} />
          </View>
          {loading ? (
            <ActivityIndicator size="small" color={accent} />
          ) : (
            <Text style={[styles.value, { color: theme.colors.textPrimary }]}>{value}</Text>
          )}
        </View>
        <Text style={[styles.title, { color: theme.colors.textPrimary }]} numberOfLines={2}>
          {title}
        </Text>
        {caption ? (
          <Text
            style={[styles.caption, { color: theme.colors.textSecondary }]}
            numberOfLines={2}
          >
            {caption}
          </Text>
        ) : null}
      </Card>
    );

    return onPress ? (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        <CardContent />
      </TouchableOpacity>
    ) : (
      <CardContent />
    );
  },
);

StatsCard.displayName = "StatsCard";

export default StatsCard;

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  // minHeight reserves space for the max 2 lines (numberOfLines={2}) so a
  // shorter title/caption doesn't leave its card shorter than a sibling
  // whose text actually wraps.
  title: { fontSize: 15, letterSpacing: 0.25, lineHeight: 22, minHeight: 36, fontFamily: "Roboto_700Bold", marginTop: 2 },
  value: { fontSize: 26, lineHeight: 30, fontFamily: "Roboto_700Bold", letterSpacing: -0.5 },
  caption: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, lineHeight: 18, minHeight: 32, marginTop: 2 },
});
