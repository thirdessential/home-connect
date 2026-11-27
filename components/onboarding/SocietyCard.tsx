import { TERRACE_COLORS } from "@/assets/constants/auth.constant";
import { getHeight, getWidth } from "@/theme/theme";
import { Society } from "@/types/society.type";
import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

export type SocietyListItem = Society & { distance?: string };

// Cities repeat the locality often ("Baner, Baner, Pune"); keep each part once, in order.
const addressOf = (s: SocietyListItem) => {
  const parts = [s.locality, s.city, s.pincode].map((p) => (p ? String(p).trim() : "")).filter(Boolean);
  const seen = new Set<string>();
  const uniq = parts.filter((p) => (seen.has(p.toLowerCase()) ? false : (seen.add(p.toLowerCase()), true)));
  return uniq.length ? uniq.join(", ") : s.completeAddress?.trim() || "";
};

/**
 * Society row. Always shows a building icon (never the society image, so nothing is downloaded);
 * memoised on the item identity so unrelated list/state changes don't re-render it.
 */
function SocietyCard({
  item,
  disabled,
  onSelect,
}: {
  item: SocietyListItem;
  disabled: boolean;
  onSelect: (s: Society) => void;
}) {
  const press = useCallback(() => onSelect(item), [onSelect, item]);
  const address = addressOf(item);
  return (
    <TouchableOpacity activeOpacity={0.8} disabled={disabled} onPress={press} style={styles.card}>
      <View style={styles.iconWrap}>
        <Ionicons name="business" size={getWidth(22)} color={TERRACE_COLORS.orange} />
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {item.name}
        </Text>
        {address ? (
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={getWidth(13)} color={TERRACE_COLORS.textMuted} />
            <Text style={styles.meta} numberOfLines={1}>
              {address}
            </Text>
          </View>
        ) : null}
        {item.distance ? <Text style={styles.distance}>{item.distance}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={getWidth(18)} color={TERRACE_COLORS.textMuted} />
    </TouchableOpacity>
  );
}

export default memo(SocietyCard);

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: getWidth(12),
    backgroundColor: "#fff",
    borderRadius: getWidth(14),
    borderWidth: 1,
    borderColor: TERRACE_COLORS.inputBorder,
    paddingHorizontal: getWidth(12),
    paddingVertical: getHeight(10),
    marginBottom: getHeight(10),
  },
  iconWrap: {
    width: getWidth(44),
    height: getWidth(44),
    borderRadius: getWidth(12),
    backgroundColor: TERRACE_COLORS.greenTint,
    alignItems: "center",
    justifyContent: "center",
  },
  info: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: TERRACE_COLORS.textDark },
  metaRow: { flexDirection: "row", alignItems: "center", gap: getWidth(4), marginTop: getHeight(3) },
  meta: { flex: 1, fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, color: TERRACE_COLORS.textMuted },
  distance: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: TERRACE_COLORS.orange, marginTop: getHeight(2) },
});
