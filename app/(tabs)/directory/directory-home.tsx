import { useBottomNavInset } from "@/hooks/useBottomNavInset";
import { verificationStatus } from "@/assets/enums/common.enum";
import ServiceProviderCarousel from "@/components/directory/ServiceProviderCarousel";
import SocietyCard from "@/components/directory/SocietyCard";
import { useServiceCategories } from "@/hooks/useServiceCategories";
import { useVerificationGate } from "@/hooks/useVerificationGate";
import { getVerificationStatus } from "@/lib/adminHelper";
import { logoImage } from "@/lib/businessProfile";
import { buildImageUrl } from "@/lib/imageUtils";
import { useProductStore } from "@/store/useBusinessStore";
import { useDailyHelperStore } from "@/store/useDailyHelper";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useTheme } from "@/theme/theme";
import { ServiceProvider } from "@/types/common.type";
import { useFocusEffect } from "expo-router";
import { useRouter } from "@/lib/navigationGuard";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function DirectoryHome() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { requiresVerification } = useVerificationGate();
  const { categoryName } = useServiceCategories();
  const navInset = useBottomNavInset();

  // Use a selector to only subscribe to productList changes and avoid unnecessary re-renders
  const businessList = useProductStore(
    useCallback((state) => state.productList, []),
  );
  const businessLoading = useProductStore((s) => s.loading);

  const serviceList = useDailyHelperStore(
    useCallback((state) => state.dailyHelperList, []),
  );
  const serviceLoading = useDailyHelperStore((s) => s.loading);

  const societyId = useSocietyStore((s) => s.selectedSociety?._id);
  const fetchBusinessBySocietyId = useProductStore((s) => s.fetchBusinessBySocietyId);
  const getAllApprovedDailyServices = useDailyHelperStore((s) => s.getAllApprovedDailyServices);

  // Directory reads only from these two MySQL-backed stores. Neither list is
  // guaranteed populated if this tab is opened before Home ever fetched them
  // (or after a create-flow redirect from a different society), so refresh
  // both real endpoints on every focus — same actions Home already uses, no
  // new API/store logic.
  useFocusEffect(
    useCallback(() => {
      if (!societyId) return;
      fetchBusinessBySocietyId(societyId);
      getAllApprovedDailyServices(societyId);
    }, [societyId, fetchBusinessBySocietyId, getAllApprovedDailyServices]),
  );

  // Pull-to-refresh: same two fetches as the focus refresh, scoped to the
  // selected society. Guarded so overlapping pulls don't double-request; the
  // existing lists stay visible and the spinner always stops.
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlight = useRef(false);
  const onRefresh = useCallback(async () => {
    if (!societyId || refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try {
      await Promise.allSettled([
        fetchBusinessBySocietyId(societyId),
        getAllApprovedDailyServices(societyId),
      ]);
    } finally {
      setRefreshing(false);
      refreshInFlight.current = false;
    }
  }, [societyId, fetchBusinessBySocietyId, getAllApprovedDailyServices]);

  // Memoize the mapped business data to prevent unnecessary recalculations
  const mappedBusinessData = useMemo<ServiceProvider[]>(() => {
    if (!businessList || !Array.isArray(businessList)) {
      return [];
    }
    const approvedBusinesses = businessList.filter(
      (business) =>
        getVerificationStatus(business, "business") ===
        verificationStatus.APPROVED,
    );

    return approvedBusinesses.map(
      (business: any): ServiceProvider => ({
        businessPhone: business.businessPhone,
        catalogue: business.catalogue || [],
        category: business.category,
        city: business.city,
        completeAddress: business.completeAddress,
        createdAt: business.createdAt,
        id: business._id || business.id,
        name: business.title || business.name || "Business",
        rating: parseFloat(business.rating) || 4.5,
        reviewCount: business.reviewCount || 0,
        // The business LOGO (not a gallery photo). No/failed logo -> the card's CircularImage shows the
        // name initials (it is given `name`), same as every other Directory card.
        imageUrl: buildImageUrl(logoImage(business) ?? undefined),
        productType: "business",
      }),
    );
  }, [businessList]);

  const { dailyHelpData, professionalServicesData } = useMemo<{
    dailyHelpData: ServiceProvider[];
    professionalServicesData: ServiceProvider[];
  }>(() => {
    if (!serviceList || !Array.isArray(serviceList)) {
      return { dailyHelpData: [], professionalServicesData: [] };
    }
    const dailyHelpData: ServiceProvider[] = [];
    const professionalServicesData: ServiceProvider[] = [];
    serviceList.forEach((service: any) => {
      const mapped: ServiceProvider = {
        id: service._id || service.id,
        name: service.title || service.name || "Service",
        category: categoryName(service.serviceType, service.categoryId) ?? service.categoryId ?? "Service",
        rating: parseFloat(service.averageRating) || 4.5,
        reviewCount: service.reviews?.length || 0,
        productType:
          service.serviceType === "daily-help"
            ? "daily-helper"
            : "professional-service",
        imageUrl: buildImageUrl(service.imageUrl || service.images?.[0]),
      };
      if (service.serviceType === "daily-help") {
        dailyHelpData.push(mapped);
      } else if (service.serviceType === "professional-services") {
        professionalServicesData.push(mapped);
      }
    });
    return { dailyHelpData, professionalServicesData };
  }, [serviceList, categoryName]);

  // View all handlers for each category
  const handleViewAllBusinesses = useCallback(() => {
    router.push({
      pathname: "/(tabs)/directory/all-services",
      params: { type: "business" },
    });
  }, [router]);

  const handleViewAllProfessionalServices = useCallback(() => {
    router.push({
      pathname: "/(tabs)/directory/all-services",
      params: { type: "professional-services" },
    });
  }, [router]);

  const handleViewAllDailyHelp = useCallback(() => {
    router.push({
      pathname: "/(tabs)/directory/all-services",
      params: { type: "daily-help" },
    });
  }, [router]);

  return (
    <View
      style={{
        paddingTop: insets.top,
        flex: 1,
        backgroundColor: t.colors.white,
      }}
    >
      {/* Fixed Header (non-scrollable) */}
      <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
        <Text style={{ fontFamily: "Roboto_700Bold", fontSize: 18, letterSpacing: 0.25, color: t.colors.textPrimary }}>
          Directory
        </Text>
        <Text style={{ fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", color: t.colors.textSecondary, marginTop: 2 }}>
          Services and businesses in your society
        </Text>
      </View>
      <ScrollView
        style={{
          backgroundColor: t.colors.white,
          paddingHorizontal: t.spacing.l,
        }}
        contentContainerStyle={{
          paddingTop: 16,
          paddingBottom: insets.bottom + 20 + navInset,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={t.colors.brand}
            colors={[t.colors.brand]}
            progressBackgroundColor={t.colors.surface}
          />
        }
      >
        {/* Society Information Card */}
        <View style={{ marginBottom: 16 }}>
          <SocietyCard />
        </View>

        {(serviceLoading && !serviceList) || (businessLoading && !businessList) ? (
          <View style={{ paddingVertical: 32, alignItems: "center" }}>
            <ActivityIndicator color={t.colors.brand} />
          </View>
        ) : (
          <>
            <Text style={styles.sectionLabel(t)}>SERVICES</Text>
            <ServiceProviderCarousel
              title="Professional Services"
              data={professionalServicesData.slice(0, 5)}
              onViewAll={handleViewAllProfessionalServices}
            />
            <ServiceProviderCarousel
              title="Daily Help"
              data={dailyHelpData.slice(0, 5)}
              onViewAll={handleViewAllDailyHelp}
            />

            <Text style={styles.sectionLabel(t)}>BUSINESS</Text>
            <ServiceProviderCarousel
              title="Local Businesses"
              data={mappedBusinessData.slice(0, 5)}
              // View All is for verified users only (same rule as the card taps / Join / Create); guests and
              // unverified users don't get the button at all.
              onViewAll={requiresVerification ? undefined : handleViewAllBusinesses}
            />
          </>
        )}

        {/* Additional content can be added here */}
        <View style={{ height: 20 }} />
      </ScrollView>
    </View>
  );
}

const styles = {
  sectionLabel: (t: ReturnType<typeof useTheme>) => ({
    fontSize: 12, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold" as const,
    color: t.colors.textSecondary,
    marginTop: 12,
    marginBottom: 4,
  }),
};
