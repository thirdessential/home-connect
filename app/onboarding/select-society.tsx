// app/onboarding/select-society.tsx
import {
  SELECT_SOCIETY_SCREEN,
  TERRACE_COLORS,
} from "@/assets/constants/auth.constant";
import TerraceHeader from "@/components/auth/TerraceHeader";
import SocietyCard, { SocietyListItem } from "@/components/onboarding/SocietyCard";
import LocationCard from "@/components/onboarding/LocationCard";
import { useLocationStore } from "@/store/useLocationStore";
import { withDistances } from "@/lib/societyLocation";
import ErrorMessage from "@/components/common/ErrorMessage";
import { useToast } from "@/components/common/Toast";
import { useAuthStore } from "@/store/useAuthStore";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUiStore } from "@/store/useUiStore";
import { useUserStore } from "@/store/useUserStore";
import { getHeight, getWidth } from "@/theme/theme";
import { Society } from "@/types/society.type";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "@/lib/navigationGuard";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";


const keyExtractor = (item: SocietyListItem) => item._id;

export default function SelectSociety() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  // Narrow selectors — each subscribes only to the slice it needs
  const societies = useSocietyStore((s) => s.societies);
  const storeLoading = useSocietyStore((s) => s.loading);
  const storeErrorStep = useSocietyStore((s) => s.errorStep);
  const getAllSociety = useSocietyStore((s) => s.getAllSociety);
  const selectSocietyOnServer = useSocietyStore((s) => s.selectSociety);
  const setSelectedSociety = useSocietyStore((s) => s.setSelectedSociety);
  const userId = useUserStore((s) => s.user?._id);
  const setSocietySwitching = useUiStore((s) => s.setSocietySwitching);
  const clearAllStoreData = useAuthStore((s) => s.clearAllStoreData);

  const [isSelecting, setIsSelecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Ref instead of state — guards the initial fetch without triggering a re-render
  const didFetchRef = useRef(false);
  // Refs for values read inside stable callbacks — avoids stale closures with [] deps
  const isSelectingRef = useRef(false);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    if (societies.length === 0 && !didFetchRef.current) {
      didFetchRef.current = true;
      getAllSociety().catch((error) => {
        console.error("Failed to load societies:", error?.message || error);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Location resolves in the background (card shows its own state) — the list never waits on it.
  useEffect(() => {
    void useLocationStore.getState().init();
  }, []);
  const origin = useLocationStore((s) => s.location);

  // The society list needs a verified OTP, not a location — location is optional, so a skipped
  // permission must never send the user back to the location screen.
  useEffect(() => {
    if (storeErrorStep === "verify-otp") {
      router.replace("/(auth)/login");
    }
  }, [storeErrorStep, router]);

  // Manual search — works without location permission or GPS coordinates.
  const listData: SocietyListItem[] = useMemo(() => {
    const all = withDistances(societies as SocietyListItem[], origin) as SocietyListItem[];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((s) => `${s.name ?? ""} ${s.locality ?? ""}`.toLowerCase().includes(q));
  }, [societies, query, origin]);

  const handleChooseSociety = useCallback(
    async (society: Society) => {
      if (isSelectingRef.current) return;
      if (!userIdRef.current) {
        console.warn("User ID is undefined. Cannot select society.");
        router.replace("/(auth)/login");
        return;
      }
      isSelectingRef.current = true;
      setIsSelecting(true);
      setSocietySwitching(true);
      try {
        const confirmedSociety = await selectSocietyOnServer(society._id);
        if (!confirmedSociety) {
          throw new Error("Failed to select society");
        }
        clearAllStoreData();
        setSelectedSociety(confirmedSociety, confirmedSociety?.towers || []);
        router.replace("/(tabs)/home");
      } catch (error) {
        const errorMsg =
          error instanceof Error
            ? error.message
            : "An error occurred while selecting society";
        setErrorMessage(errorMsg);
        isSelectingRef.current = false;
        setIsSelecting(false);
        setSocietySwitching(false);
        setTimeout(() => setErrorMessage(null), 5000);
      }
    },
    [clearAllStoreData, router, selectSocietyOnServer, setSelectedSociety, setSocietySwitching],
  );

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const renderItem = useCallback(
    ({ item }: { item: SocietyListItem }) => (
      <SocietyCard item={item} disabled={isSelecting} onSelect={handleChooseSociety} />
    ),
    [isSelecting, handleChooseSociety],
  );

  const ListHeader = useMemo(
    () => (
      <View>
        <TerraceHeader compact onBack={goBack} />

        <Text style={styles.title}>{SELECT_SOCIETY_SCREEN.title}</Text>
        <Text style={styles.subtitle}>{SELECT_SOCIETY_SCREEN.subtitle}</Text>

        <LocationCard />

        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={getWidth(18)} color={TERRACE_COLORS.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search your society"
            placeholderTextColor={TERRACE_COLORS.textMuted}
            autoCorrect={false}
            returnKeyType="search"
            style={styles.searchInput}
          />
        </View>

        <Text style={styles.sectionLabel}>
          {SELECT_SOCIETY_SCREEN.activeSocieties}
        </Text>

        {errorMessage ? (
          <View style={styles.errorContainer}>
            <ErrorMessage
              type="unknown"
              message={errorMessage}
              showIcon
              iconName="alert-circle-outline"
            />
          </View>
        ) : null}
      </View>
    ),
    [errorMessage, goBack, query],
  );

  const ListFooter = useMemo(
    () => (
      <View>
        <TouchableOpacity
          style={styles.cantFindCard}
          activeOpacity={0.8}
          onPress={() => showToast(SELECT_SOCIETY_SCREEN.cantFindToast, "info")}
        >
          <View style={styles.cantFindShield}>
            <Ionicons
              name="shield-checkmark"
              size={getWidth(22)}
              color={TERRACE_COLORS.orange}
            />
          </View>
          <View style={styles.cantFindTextWrap}>
            <Text style={styles.cantFindTitle}>
              {SELECT_SOCIETY_SCREEN.cantFindTitle}
            </Text>
            <Text style={styles.cantFindSub}>
              {SELECT_SOCIETY_SCREEN.cantFindSub}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={getWidth(20)}
            color={TERRACE_COLORS.textMuted}
          />
        </TouchableOpacity>

        <View style={styles.footer}>
          <Ionicons
            name="lock-closed-outline"
            size={getWidth(15)}
            color={TERRACE_COLORS.textMuted}
          />
          <Text style={styles.footerText}>{SELECT_SOCIETY_SCREEN.footer}</Text>
        </View>
      </View>
    ),
    [showToast],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + getHeight(8) }]}>
      {storeLoading && societies.length === 0 ? (
        <>
          {ListHeader}
          <View style={styles.loadingContainer}>
            <ActivityIndicator color={TERRACE_COLORS.orange} />
          </View>
        </>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ListHeaderComponent={ListHeader}
          ListFooterComponent={ListFooter}
          ListEmptyComponent={EmptyState}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + getHeight(16) },
          ]}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={50}
        />
      )}

      {isSelecting ? (
        <View style={styles.fullPageLoader}>
          <ActivityIndicator size="large" color={TERRACE_COLORS.orange} />
        </View>
      ) : null}
    </View>
  );
}

const EmptyState = memo(function EmptyState() {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyStateText}>No societies found.</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: TERRACE_COLORS.screenBg,
  },
  listContent: {
    paddingHorizontal: getWidth(20),
  },
  title: {
    fontSize: getWidth(28),
    fontFamily: "Roboto_700Bold",
    color: TERRACE_COLORS.textDark,
    textAlign: "center",
    marginTop: getHeight(18),
  },
  subtitle: {
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    lineHeight: 22.5,
    color: TERRACE_COLORS.textMuted,
    textAlign: "center",
    marginTop: getHeight(8),
    paddingHorizontal: getWidth(20),
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: getWidth(8),
    borderWidth: 1,
    borderColor: TERRACE_COLORS.inputBorder,
    borderRadius: getWidth(12),
    paddingHorizontal: getWidth(12),
    paddingVertical: getHeight(8),
    marginTop: getHeight(10),
    backgroundColor: "#fff",
  },
  searchInput: {
    flex: 1,
    padding: 0,
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    color: TERRACE_COLORS.textDark,
  },
  sectionLabel: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: TERRACE_COLORS.textDark,
    marginTop: getHeight(24),
    marginBottom: getHeight(12),
  },
  cantFindCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: TERRACE_COLORS.green + 10 ,
    borderRadius: getWidth(16),
    padding: getWidth(16),
    marginTop: getHeight(6),
  },
  cantFindShield: {
    width: getWidth(44),
    height: getWidth(44),
    borderRadius: getWidth(22),
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: getWidth(12),
  },
  cantFindTextWrap: {
    flex: 1,
  },
  cantFindTitle: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: TERRACE_COLORS.textDark,
  },
  cantFindSub: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
    marginTop: getHeight(2),
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: getHeight(22),
  },
  footerText: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
    marginLeft: getWidth(8),
  },
  errorContainer: {
    marginBottom: getHeight(12),
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  fullPageLoader: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    marginTop: getHeight(24),
  },
  emptyStateText: {
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
  },
});
