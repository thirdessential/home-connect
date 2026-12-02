import { useBottomNavInset } from "@/hooks/useBottomNavInset";
import { BUSINESS_LIMITS } from "@/assets/constants/common.constant";
import { PRODUCTS_CONSTANTS } from "@/assets/constants/products.constant";
import { verificationStatus } from "@/assets/enums/common.enum";
import { useVerificationStatus } from "@/hooks/useVerificationStatus";
import ProductCarousel from "@/components/business/ProductCarousel";
import AdminDashboardButton from "@/components/home/AdminDashboardButton";
import FeedList from "@/components/home/FeedList";
import HomeFilterChips, { HomeFeedFilter } from "@/components/UI/HomeFilterChips";
import { filterHomeFeed, useHomeFeed } from "@/hooks/useHomeFeed";
import InfoBanner from "@/components/UI/InfoBanner";
import Skeleton from "@/components/UI/Skeleton";
import WelcomeVerificationCard from "@/components/UI/WelcomeVerificationCard";
import { usePermissions } from "@/hooks/usePermissions";
import { useAdminStore } from "@/store/useAdminStore";
import { useBusinessRegistrationStore } from "@/store/useBusinessRegistrationStore";
import { useProductStore } from "@/store/useBusinessStore";
import { useDailyHelperStore } from "@/store/useDailyHelper";
import { useFeedsStore } from "@/store/useFeedsStore";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUserStore } from "@/store/useUserStore";
import { useWholesaleDealStore } from "@/store/useWholesaleDealStore";
import { useTheme } from "@/theme/theme";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useToast } from "@/components/common/Toast";
import { checkInternetConnection, onlineState } from "@/lib/connectivity";

const handlePressProductItem = () => {};

function HomeScreen() {
  const t = useTheme();
  const navInset = useBottomNavInset();
  const { showToast } = useToast();
  const userId = useUserStore((state) => state.user?._id);
  const selectedSocietyId = useSocietyStore((state) => state.selectedSociety?._id);
  // Refresh user/business status on every Home focus. Feed loading is handled
  // once below so the focus effect cannot race it with a duplicate API call.
  // No connectivity pre-probe: the fetch itself fails quietly when offline, and
  // a false "offline" from the probe must never block the verification sync.
  // (App-resume refresh lives once at the root layout, not here.)
  useFocusEffect(
    useCallback(() => {
      Promise.allSettled([refreshCurrentUser(), loadCurrentBusiness()]).then(() =>
        setVerificationChecked(true),
      );
    }, [userId, selectedSocietyId]),
  );
  // Android hardware back on Home: first press warns, second press (within
  // 2s) exits the app. iOS has no hardware back key, so this is a no-op there.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;
      let lastPress = 0;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        const now = Date.now();
        if (now - lastPress < 2000) {
          BackHandler.exitApp();
          return true;
        }
        lastPress = now;
        showToast("Press back again to exit", "info");
        return true;
      });
      return () => sub.remove();
    }, [showToast]),
  );
  const userVerification = useUserStore(
    (state) => state.user?.isAddressVerified,
  );
  const verificationSubmittedAt = useUserStore(
    (state) => state.user?.residentVerification?.submittedAt,
  );
  const pendingBusinessCount = useUserStore(
    (state) => state.user?.pendingBusinessCount,
  );
  const businessStatus = useUserStore((state) => state.user?.businessStatus);
  const refreshCurrentUser = useUserStore((state) => state.refreshCurrentUser);
  // MySQL business registrations live in their own store, not on user.businessStatus.
  const mysqlBusinessStatus = useBusinessRegistrationStore((state) => state.business?.business_status);
  const loadCurrentBusiness = useBusinessRegistrationStore((state) => state.loadCurrent);
  const activeDeals = useWholesaleDealStore((state) => state.activeDeals);
  const wholesaleDealsLoading = useWholesaleDealStore((state) => state.loading);
  const { hasRole, hasAnyRole } = usePermissions();
  const getAllDealsBySocietyId = useWholesaleDealStore(
    (state) => state.getAllDealsBySocietyId,
  );
  const loadMoreFeeds = useFeedsStore((s) => s.loadMoreFeeds);
  const feedsHasMore = useFeedsStore((s) => s.feedsHasMore);
  const { focusId, focusType, focusNonce } = useLocalSearchParams<{ focusId?: string; focusType?: string; focusNonce?: string }>();
  const focus = useMemo(
    () =>
      focusId && (focusType === "POST" || focusType === "POLL" || focusType === "EVENT")
        ? { id: String(focusId), type: focusType as "POST" | "POLL" | "EVENT", nonce: focusNonce }
        : null,
    [focusId, focusType, focusNonce],
  );
  const loadingMoreFeeds = useFeedsStore((s) => s.loadingMoreFeeds);
  const fetchFeedsBySociety = useFeedsStore(
    (state) => state.fetchFeedsBySociety,
  );
  const fetchBusinessBySocietyId = useProductStore(
    (state) => state.fetchBusinessBySocietyId,
  );
  const getAllApprovedDailyServices = useDailyHelperStore(
    (state) => state.getAllApprovedDailyServices,
  );
  const updateExpiredDeals = useWholesaleDealStore(
    (state) => state.updateExpiredDeals,
  );
  // Feeds the pending-count badge on the admin FAB — admins only.
  const getAllPendingContent = useAdminStore(
    (state) => state.getAllPendingContent,
  );

  // Role only changes to "resident" once an admin approves — so a submitted-
  // but-still-pending user is still technically a "guest" role-wise. Use the
  // actual submission timestamp to tell "never submitted" apart from
  // "awaiting admin review".
  const hasSubmittedVerification = !!verificationSubmittedAt;
  const rejectedUser = userVerification?.status === verificationStatus.REJECTED;
  const pendingReview =
    hasSubmittedVerification && userVerification?.status === verificationStatus.PENDING;
  const hasExcessPendingBusinesses =
    (pendingBusinessCount ?? 0) >= BUSINESS_LIMITS.MAX_BUSINESSES_PER_USER;
  // A submitted business (pending admin review) counts as "already submitted",
  // so Home must stop nudging the user to verify.
  const hasPendingBusiness =
    businessStatus?.status === verificationStatus.PENDING ||
    mysqlBusinessStatus === "pending" ||
    (pendingBusinessCount ?? 0) > 0;

  // Memoize admin check so it's a stable boolean, not a new function call each render
  const isAdmin = useMemo(
    () => hasAnyRole([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
    [hasAnyRole],
  );

  // Backend approval wins over the cached auth role: an approved resident or
  // business is never treated as a guest, even if roles haven't refreshed yet.
  const { isVerifiedAccount } = useVerificationStatus();
  const isGuest = useMemo(
    () => hasRole(UserRole.GUEST) && !isVerifiedAccount,
    [hasRole, isVerifiedAccount],
  );

  // "Unknown" is not "unverified": until the latest user state has been fetched
  // this session (or the attempt failed, e.g. offline), keep the CTA hidden so a
  // stale cached status can't flash "Verify Now".
  const [verificationChecked, setVerificationChecked] = useState(false);

  // Drives the top banner, floating FAB and bottom lock strip — anyone who
  // isn't yet an approved resident/business/admin sees the verification chrome.
  const showVerificationChrome =
    verificationChecked && !isAdmin && !isVerifiedAccount && (isGuest || !!userVerification);

  // Start in loading state to avoid a one-render "No Posts Yet" flash before
  // the persisted feed store or the first network result is available.
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedFilter, setFeedFilter] = useState<HomeFeedFilter>("all");
  const hasCachedFeeds = useFeedsStore((state) =>
    !!selectedSocietyId && state.isCacheValid(selectedSocietyId),
  );

  // Single consolidated fetch — Promise.allSettled waits for all, uses successes, ignores failures
  const fetchAllData = useCallback(async (sid: string, force = false) => {
    await Promise.allSettled([
      updateExpiredDeals(sid),
      fetchFeedsBySociety(sid, force),
      getAllDealsBySocietyId(sid),
      fetchBusinessBySocietyId(sid),
      getAllApprovedDailyServices(sid),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pending-request count behind the admin FAB badge. Kept out of fetchAllData
  // so the request only ever fires for admins, and re-runs on its own if roles
  // arrive after mount (initSession can refresh them a moment later).
  useEffect(() => {
    if (!isAdmin || !selectedSocietyId) return;
    getAllPendingContent(selectedSocietyId).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, selectedSocietyId]);

  // Pull-to-refresh. The feed is the only thing the spinner waits for; the
  // connectivity probe runs alongside it (not before it) and only cuts the
  // spinner short — with a toast — when the device is really offline. Deals,
  // businesses, daily services and the admin badge refresh in the background
  // and update their own stores as they land. Cached content stays on screen
  // throughout.
  const refreshInFlight = useRef(false);
  const onRefresh = useCallback(async () => {
    if (!userId || !selectedSocietyId || refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    let offline = false;
    checkInternetConnection().then((online) => {
      if (online) return;
      offline = true;
      setRefreshing(false);
      refreshInFlight.current = false;
      showToast("No Internet Connection", "warning");
    });
    try {
      // Re-sync verification state too, so approval changes show on pull-to-refresh.
      refreshCurrentUser().catch(() => {});
      loadCurrentBusiness().catch(() => {});
      await fetchFeedsBySociety(selectedSocietyId, true);
    } finally {
      if (!offline) {
        setRefreshing(false);
        refreshInFlight.current = false;
      }
    }
    Promise.allSettled([
      updateExpiredDeals(selectedSocietyId),
      getAllDealsBySocietyId(selectedSocietyId),
      fetchBusinessBySocietyId(selectedSocietyId),
      getAllApprovedDailyServices(selectedSocietyId),
      ...(isAdmin ? [getAllPendingContent(selectedSocietyId)] : []),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, selectedSocietyId, isAdmin]);

  // Sync user business status — once per session
  useEffect(() => {
    if (!selectedSocietyId) return;

    const feedsCacheValid = useFeedsStore
      .getState()
      .isCacheValid(selectedSocietyId);
    // Cached content renders immediately and the refresh starts right away —
    // no connectivity pre-probe (it held the skeleton up for up to 8s). The
    // shared online state (kept by InternetStatusStrip) only skips the fetch when
    // we already KNOW we are offline; otherwise a failed fetch just fails fast
    // and the cached feed stays on screen instead of "No Data".
    setIsLoading(!feedsCacheValid);
    if (onlineState.isKnownOffline()) {
      setIsLoading(false);
      return;
    }
    lastRefreshRef.current = Date.now();
    fetchAllData(selectedSocietyId, true).finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSocietyId]);

  // Background refresh when returning to Home or foregrounding the app while
  // Home is focused. Cached feed stays on screen; throttled to avoid duplicate calls.
  const lastRefreshRef = useRef(Date.now());
  useFocusEffect(
    useCallback(() => {
      if (!selectedSocietyId) return;
      const refresh = () => {
        if (Date.now() - lastRefreshRef.current < 30000) return;
        if (onlineState.isKnownOffline()) return; // the reconnect handler refreshes instead
        lastRefreshRef.current = Date.now();
        useFeedsStore.getState().fetchFeedsBySociety(selectedSocietyId, true);
      };
      refresh();
      const sub = AppState.addEventListener("change", (st) => {
        if (st === "active") refresh();
      });
      return () => sub.remove();
    }, [selectedSocietyId]),
  );

  // Real API when it has data, isolated dummy layer when it doesn't.
  const { items: homeItems, actions: homeActions } = useHomeFeed();
  // A deep link must not be hidden by a stale filter chip.
  useEffect(() => {
    if (focus) setFeedFilter("all");
  }, [focus]);
  const visibleFeeds = useMemo(
    () => filterHomeFeed(homeItems, feedFilter),
    [homeItems, feedFilter],
  );

  // Everything above the feed: status banners, filter chips, deals carousel.
  const listHeader = useMemo(
    () => (
      <View style={{ paddingHorizontal: 5 }}>
        {rejectedUser && (
          <InfoBanner
            title="Request Rejected"
            description={`Your approval is rejected by the admin due to ${userVerification?.rejectionReason}, please contact support for further assistance.`}
            backgroundColor="#FEF3C7" // amber-100
            borderColor="#F59E0B" // amber-500
            titleColor="#92400E" // amber-700
            descriptionColor="#92400E" // amber-700
          />
        )}
        {isGuest && !hasSubmittedVerification && !hasPendingBusiness && (
          <WelcomeVerificationCard />
        )}
        {pendingReview && (
          <InfoBanner
            title="Verification Pending"
            description="Your request has been submitted. Please wait for admin approval."
            backgroundColor="#ffefb01a"
            borderColor="#db8b00"
            titleColor="#000000"
            descriptionColor="#030303"
          />
        )}
        {hasPendingBusiness && !hasExcessPendingBusinesses && (
          <InfoBanner
            variant="card"
            icon="briefcase-outline"
            title="Verification Pending"
            description="Your business verification request has been submitted. Please wait for admin approval."
          />
        )}
        {hasExcessPendingBusinesses && (
          <InfoBanner
            title="Business Verification Pending"
            description={`You have ${pendingBusinessCount} businesses pending verification. Please wait for admin approval before adding more.`}
            icon="time-outline"
            backgroundColor="#FFF8E7" // soft amber (informational, not an error)
            borderColor="#F5D98A"
            titleColor="#7A4A00" // dark amber/brown
            descriptionColor="#7A4A00"
          />
        )}

        <HomeFilterChips selected={feedFilter} onSelect={setFeedFilter} />

        <ProductCarousel
          products={activeDeals ?? []}
          onPressProductItem={handlePressProductItem}
          ctaName={PRODUCTS_CONSTANTS.VIEW_DEAL_}
          key={PRODUCTS_CONSTANTS.WHOLESALE_DEAL_ID}
          loading={wholesaleDealsLoading}
        />
      </View>
    ),
    [
      rejectedUser,
      userVerification?.rejectionReason,
      isGuest,
      hasSubmittedVerification,
      hasPendingBusiness,
      pendingReview,
      hasExcessPendingBusinesses,
      pendingBusinessCount,
      feedFilter,
      activeDeals,
      wholesaleDealsLoading,
    ],
  );

  // Show skeleton loading until all data is loaded — skip during pull-to-refresh
  if (!refreshing && isLoading && !hasCachedFeeds) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.colors.white }}>
        <View style={{ paddingHorizontal: t.spacing.l }}>
          {/* Skeleton for carousel section */}
          <View style={{ marginBottom: 16 }}>
            <Skeleton width="100%" height={180} borderRadius={12} />
          </View>

          {/* Admin-specific skeleton loading */}
          {isAdmin && (
            <View style={{ marginBottom: 16 }}>
              <Skeleton
                width="100%"
                height={16}
                borderRadius={8}
                style={{ marginBottom: 8 }}
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Skeleton width="48%" height={80} borderRadius={12} />
                <Skeleton width="48%" height={80} borderRadius={12} />
              </View>
            </View>
          )}

          {/* Regular user or common skeleton for feed items */}
          {[1, 2, 3].map((index) => (
            <View key={index} style={{ marginBottom: 16 }}>
              <Skeleton
                width="100%"
                height={20}
                borderRadius={8}
                style={{ marginBottom: 8 }}
              />
              <Skeleton
                width="80%"
                height={16}
                borderRadius={8}
                style={{ marginBottom: 12 }}
              />
              <Skeleton width="100%" height={200} borderRadius={12} />
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  return (
    // Very light slate behind the white feed cards (reference design); dark mode keeps the page bg.
    <View style={{ flex: 1, backgroundColor: t.isDark ? t.colors.background : FEED_BG_LIGHT }}>
      <FeedList
        items={visibleFeeds}
        actions={homeActions}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEndReached={() => {
          if (selectedSocietyId) loadMoreFeeds(selectedSocietyId).catch(() => {});
        }}
        loadingMore={loadingMoreFeeds}
        focus={focus}
        hasMore={!!feedsHasMore}
        ListHeaderComponent={listHeader}
        contentPaddingBottom={(showVerificationChrome ? 76 : 24) + navInset}
      />

      {/* Role-gated: renders nothing unless the session carries an admin role. */}
      {/* <AdminDashboardButton bottom={showVerificationChrome ? 110 : 24} /> */}

      {showVerificationChrome && (
        <>
          {/* {!pendingReview && !hasPendingBusiness && (
            <TouchableOpacity
              style={[styles.fab, { backgroundColor: t.colors.brand }]}
              onPress={() => router.push("/onboarding/verify-role")}
              activeOpacity={0.85}
            >
              <Ionicons name="shield-checkmark" size={22} color={t.colors.onBrand} />
              <Text style={[styles.fabLabel, { color: t.colors.onBrand }]}>Verify Now</Text>
            </TouchableOpacity>
          )} */}

          <View style={[styles.lockStrip, { bottom: navInset, backgroundColor: t.colors.surface, borderColor: t.colors.border }]}>
            <Ionicons name="lock-closed-outline" size={16} color={t.colors.brand} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.lockStripTitle, { color: t.colors.textPrimary }]}>
                {pendingReview || hasPendingBusiness
                  ? "Verification Pending"
                  : "Verification is required to interact and access all features."}
              </Text>
              <Text style={[styles.lockStripSubtitle, { color: t.colors.textSecondary }]}>
                {pendingReview || hasPendingBusiness
                  ? "Your verification request has been submitted and is waiting for admin approval."
                  : "Your community. Your safety."}
              </Text>
              {/* Verify Now only exists while nothing has been submitted (or after a rejection). */}
              {!(pendingReview || hasPendingBusiness) && (
              <View style={styles.fabWr}> 
              <TouchableOpacity
                style={[styles.fab, { backgroundColor: t.colors.brand }]}
                onPress={() => router.push("/onboarding/verify-role")}
                activeOpacity={0.85}
              >
                <Ionicons name="shield-checkmark" size={22} color={t.colors.onBrand} />
                <Text style={[styles.fabLabel, { color: t.colors.onBrand }]}>Verify Now</Text>
              </TouchableOpacity>
              </View>
              )}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

export default memo(HomeScreen);

/** Slate-50 — the Home feed page colour in the reference design. */
const FEED_BG_LIGHT = "#F8FAFC";

const styles = StyleSheet.create({
  fabWr:{
    flexDirection: "row",
    alignItems: "center",
  },
  fab: {
    // position: "absolute",
    // right: 16,
    // bottom: 58,
    flexDirection: "row",
    // alignItems: "center",
    marginTop: 10,
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    // shadowColor: "#000",
    // shadowOffset: { width: 0, height: 2 },
    // shadowOpacity: 0.2,
    // shadowRadius: 6,
    // elevation: 6,
    // width: 150,
    // textAlign: 'center'
  },
  fabLabel: {
    fontSize: 12, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  lockStrip: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderTopWidth: 1,
  },
  lockStripTitle: {
    fontSize: 12, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  lockStripSubtitle: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    marginTop: 1,
  },
});
