import { TERRACE_COLORS } from "@/assets/constants/auth.constant";
import { useLocationStore } from "@/store/useLocationStore";
import { getHeight, getWidth } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useState } from "react";
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useToast } from "@/components/common/Toast";

const STATUS_NOTE: Record<string, string> = {
  failed: "Couldn't detect your location",
  disabled: "Turn on GPS to detect your location",
};

/**
 * Compact location row for Select Society. Renders instantly from store state — it never waits
 * for GPS. Without a location it shows only the manual-entry option (no GPS card); manual entry is
 * always reachable, including while detection is running.
 */
function LocationCard() {
  const { showToast } = useToast();
  const status = useLocationStore((s) => s.status);
  const source = useLocationStore((s) => s.source);
  const location = useLocationStore((s) => s.location);
  const geocoding = useLocationStore((s) => s.geocoding);
  const setManualFromQuery = useLocationStore((s) => s.setManualFromQuery);
  const retry = useLocationStore((s) => s.retry);

  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  const submit = useCallback(async () => {
    const q = text.trim();
    if (!q) return;
    Keyboard.dismiss();
    const ok = await setManualFromQuery(q);
    if (ok) {
      setEditing(false);
      setText("");
    } else {
      showToast("Couldn't find that place. Try an area, city or pincode.", "error");
    }
  }, [text, setManualFromQuery, showToast]);

  const hasLocation = !!location;
  const title = source === "manual" ? "Selected location" : "Your location";
  const note = STATUS_NOTE[status];

  return (
    <View style={styles.card}>
      {hasLocation || status === "detecting" ? (
        <View style={styles.row}>
          <View style={styles.pin}>
            <Ionicons name="location" size={getWidth(18)} color={TERRACE_COLORS.orange} />
          </View>
          <View style={styles.textWrap}>
            <Text style={styles.title}>{title}</Text>
            {hasLocation ? (
              <Text style={styles.address} numberOfLines={2}>
                {location!.address || "Current location"}
              </Text>
            ) : (
              <View style={styles.detectRow}>
                <ActivityIndicator size="small" color={TERRACE_COLORS.orange} />
                <Text style={styles.muted}>Detecting your location…</Text>
              </View>
            )}
          </View>
          <TouchableOpacity hitSlop={8} onPress={() => setEditing((v) => !v)} style={styles.change}>
            <Text style={styles.changeText}>{editing ? "Cancel" : "Change"}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity activeOpacity={0.7} onPress={() => setEditing((v) => !v)} style={styles.row}>
          <View style={styles.pin}>
            <Ionicons name="search" size={getWidth(18)} color={TERRACE_COLORS.orange} />
          </View>
          <View style={styles.textWrap}>
            <Text style={styles.title}>Enter location manually</Text>
            <Text style={styles.muted} numberOfLines={1}>
              {note ?? "Search your area to find societies near you"}
            </Text>
          </View>
          <Ionicons name={editing ? "chevron-up" : "chevron-down"} size={getWidth(18)} color={TERRACE_COLORS.textMuted} />
        </TouchableOpacity>
      )}

      {editing && (
        <View style={styles.editRow}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Area, city or pincode"
            placeholderTextColor={TERRACE_COLORS.textMuted}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={submit}
            style={styles.input}
          />
          <TouchableOpacity
            onPress={submit}
            disabled={!text.trim() || geocoding}
            style={[styles.searchBtn, (!text.trim() || geocoding) && { opacity: 0.5 }]}
          >
            {geocoding ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.searchText}>Search</Text>}
          </TouchableOpacity>
        </View>
      )}

      {!editing && (status === "failed" || status === "disabled") && hasLocation === false ? (
        <TouchableOpacity onPress={retry} hitSlop={6} style={styles.retry}>
          <Text style={styles.changeText}>Try detecting again</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export default memo(LocationCard);

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: TERRACE_COLORS.inputBorder,
    borderRadius: getWidth(14),
    backgroundColor: "#fff",
    paddingHorizontal: getWidth(12),
    paddingVertical: getHeight(10),
    marginTop: getHeight(12),
  },
  row: { flexDirection: "row", alignItems: "center", gap: getWidth(10) },
  pin: {
    width: getWidth(34),
    height: getWidth(34),
    borderRadius: getWidth(17),
    backgroundColor: TERRACE_COLORS.greenTint,
    alignItems: "center",
    justifyContent: "center",
  },
  textWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: TERRACE_COLORS.textMuted },
  address: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: TERRACE_COLORS.textDark, marginTop: 1 },
  muted: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, color: TERRACE_COLORS.textMuted },
  detectRow: { flexDirection: "row", alignItems: "center", gap: getWidth(8), marginTop: 2 },
  change: { paddingVertical: 4, paddingHorizontal: 4 },
  changeText: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: TERRACE_COLORS.orange },
  retry: { alignSelf: "flex-start", marginTop: getHeight(6), marginLeft: getWidth(44) },
  editRow: { flexDirection: "row", alignItems: "center", gap: getWidth(8), marginTop: getHeight(10) },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: TERRACE_COLORS.inputBorder,
    borderRadius: getWidth(10),
    paddingHorizontal: getWidth(12),
    paddingVertical: getHeight(8),
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    color: TERRACE_COLORS.textDark,
  },
  searchBtn: {
    minWidth: getWidth(74),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: TERRACE_COLORS.orange,
    borderRadius: getWidth(10),
    paddingHorizontal: getWidth(12),
    paddingVertical: getHeight(9),
  },
  searchText: { color: "#fff", fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
});
