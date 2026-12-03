import { verificationStatus } from "@/assets/enums/common.enum";
import EmptyState from "@/components/common/EmptyState";
import VerificationGateModal from "@/components/common/VerificationGateModal";
import CircularImage from "@/components/form/CircularImage";
import ActionButton from "@/components/inputs/ActionButton";
import { Card } from "@/components/UI/Card";
import InfoBanner from "@/components/UI/InfoBanner";
import TitleHeader from "@/components/UI/TitleHeader";
import { useVerificationGate } from "@/hooks/useVerificationGate";
import { usePermissions } from "@/hooks/usePermissions";
import { getVerificationStatus } from "@/lib/adminHelper";
import { buildImageUrl } from "@/lib/imageUtils";
import { useProductStore } from "@/store/useBusinessStore";
import { useServiceCategories } from "@/hooks/useServiceCategories";
import { useDailyHelperStore } from "@/store/useDailyHelper";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useTheme } from "@/theme/theme";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useRouter } from "@/lib/navigationGuard";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Service Provider Card - matches design
const ServiceProviderListCard = memo(
  ({
    item,
    onCall,
    onViewProfile,
    isGuest,
  }: {
    item: any;
    onCall: () => void;
    onViewProfile: () => void;
    isGuest: boolean;
  }) => {
    const theme = useTheme();
    const tags = item.tags || [];

    return (
      <Card style={styles.card}>
        <View style={styles.header}>
          <CircularImage
            uri={item.image}
            name={item.name}
            size={54}
            mode="view"
            loading={false}
          />
          <View style={styles.info}>
            <Text style={[styles.name, { color: theme.colors.textPrimary }]}>
              {item.name}
            </Text>
            <Text
              style={[styles.category, { color: theme.colors.textSecondary }]}
            >
              {item.category}
            </Text>
          </View>
        </View>

        <View style={styles.rating}>
          <Ionicons name="star" size={14} color="#facc15" />
          <Text style={[styles.ratingValue, { color: theme.colors.primary }]}>
            {item.rating}
          </Text>
          <Text
            style={[styles.reviewCount, { color: theme.colors.textSecondary }]}
          >
            ({item.reviewCount})
          </Text>
        </View>

        {tags.length > 0 && (
          <View style={styles.tagsRow}>
            {tags.map((tag: string, idx: number) => (
              <View
                key={idx}
                style={[styles.tag, { backgroundColor: theme.colors.surface }]}
              >
                <Text
                  style={[
                    styles.tagText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {tag}
                </Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.actions}>
          <ActionButton
            title="Call"
            variant="outline"
            size="md"
            onPress={onCall}
            disabled={isGuest}
            containerStyle={styles.callButton}
          />
          <ActionButton
            title="View Profile"
            variant="primary"
            size="md"
            onPress={onViewProfile}
            containerStyle={styles.viewProfileButton}
          />
        </View>
      </Card>
    );
  },
);
ServiceProviderListCard.displayName = "ServiceProviderListCard";

export default function AllServicesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { type } = useLocalSearchParams<{ type: string }>();
  const [searchQuery, setSearchQuery] = useState("");
  const { hasOnly } = usePermissions();
  const isGuest = hasOnly([UserRole.GUEST]);
  const { requireVerified, gate, closeGate } = useVerificationGate();

  // Store selectors
  const dailyHelperList = useDailyHelperStore((s) => s.dailyHelperList);
  const { categoryName } = useServiceCategories();
  const societyId = useSocietyStore((s) => s.selectedSociety?._id);
  const getAllApprovedDailyServices = useDailyHelperStore((s) => s.getAllApprovedDailyServices);
  const fetchBusinessBySocietyId = useProductStore((s) => s.fetchBusinessBySocietyId);
  // Pull-to-refresh for the selected society; the list (and search text) stay in place.
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlight = useRef(false);
  const onRefresh = useCallback(async () => {
    if (!societyId || refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try {
      await Promise.allSettled([
        getAllApprovedDailyServices(societyId),
        fetchBusinessBySocietyId(societyId),
      ]);
    } finally {
      setRefreshing(false);
      refreshInFlight.current = false;
    }
  }, [societyId, getAllApprovedDailyServices, fetchBusinessBySocietyId]);
  const businessList = useProductStore((s) => s.productList);

  // Determine title and get appropriate data
  const { title, rawData } = useMemo(() => {
    switch (type) {
      case "daily-help":
        return {
          title: "All Daily Help",
          rawData: (dailyHelperList || []).filter(
            (s: any) => s.serviceType === "daily-help",
          ),
        };
      case "professional-services":
        return {
          title: "All Professional Services",
          rawData: (dailyHelperList || []).filter(
            (s: any) => s.serviceType === "professional-services",
          ),
        };
      case "business":
        return {
          title: "All Businesses",
          rawData: (businessList || []).filter(
            (b: any) =>
              getVerificationStatus(b, "business") ===
              verificationStatus.APPROVED,
          ),
        };
      default:
        return { title: "Service Providers", rawData: [] };
    }
  }, [type, dailyHelperList, businessList]);

  // Map raw data to card format
  const mappedData = useMemo(
    () =>
      rawData.map((item: any) => ({
        id: item._id || item.id,
        name: item.name || item.title || "Unknown",
        category: categoryName(item.serviceType, item.categoryId) ?? item.categoryId ?? item.category ?? "Service",
        image: buildImageUrl(item.images?.[0] || item.imageUrl),
        rating: parseFloat(item.averageRating || item.rating) || 4.5,
        reviewCount: item.reviews?.length || item.reviewCount || 0,
        tags: item.skills || item.tags || [],
        originalItem: item,
      })),
    [rawData, categoryName],
  );

  // Filter by search query
  const filteredData = useMemo(
    () =>
      mappedData.filter(
        (item: any) =>
          item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.category.toLowerCase().includes(searchQuery.toLowerCase()),
      ),
    [mappedData, searchQuery],
  );

  const handleCall = useCallback((item: any) => {
    // TODO: Implement call functionality
  }, []);

  const handleViewProfile = useCallback(
    (item: any) => {
      // Block navigation before it happens — no brief open + redirect.
      if (!requireVerified("page")) return;
      router.push(
        `/(tabs)/directory/${
          type === "business" ? "business" : "service"
        }/${item.id}`,
      );
    },
    [router, type, requireVerified],
  );

  const renderItem = useCallback(
    ({ item }: { item: any }) => (
      <ServiceProviderListCard
        item={item}
        onCall={() => handleCall(item)}
        onViewProfile={() => handleViewProfile(item)}
        isGuest={isGuest}
      />
    ),
    [handleCall, handleViewProfile, isGuest],
  );

  const topPadding = Math.max(insets.top, Platform.OS === "ios" ? 40 : 24);

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: topPadding,
          backgroundColor: theme.colors.white,
        },
      ]}
    >
      {/* Header */}
      <TitleHeader
        title={title}
        onBackPress={router.back}
        showOptionsMenu={false}
      />

      {/* Guest Info Banner */}
      {isGuest && (
        <InfoBanner
          title="Limited Access"
          description={`Your current account type does not have access to view service providers. Please contact support to upgrade your account.`}
          type="danger"
          containerStyle={styles.infoBanner}
        />
      )}

      {/* Search Bar */}
      <View style={styles.searchSection}>
        <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
        <TextInput
          placeholder="Search by name, tag, or service..."
          placeholderTextColor={theme.colors.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[styles.searchInput, { color: theme.colors.textPrimary }]}
        />
      </View>

      {/* List */}
      <FlatList
        data={filteredData}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        scrollEnabled
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.brand}
            colors={[theme.colors.brand]}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title="No Results Found"
            subtitle={
              searchQuery
                ? "Try adjusting your search criteria."
                : "No service providers available."
            }
          />
        }
      />
      <VerificationGateModal visible={gate.visible} mode={gate.mode} onClose={closeGate} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  infoBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  searchSection: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#F3F4F6",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  card: {
    padding: 14,
  },
  header: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
  },
  info: {
    flex: 1,
    justifyContent: "center",
  },
  name: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 2,
  },
  category: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
  },
  rating: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 10,
  },
  ratingValue: {
    fontSize: 12, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  reviewCount: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
  },
  tagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 12,
  },
  tag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  tagText: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  callButton: {
    flex: 1,
  },
  viewProfileButton: {
    flex: 1.2,
  },
});
