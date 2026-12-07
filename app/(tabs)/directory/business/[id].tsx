import BusinessProfileView from "@/components/business/BusinessProfileView";
import { ImageViewerModal } from "@/components/business/BusinessImageGallery";
import OrderSuccessModal from "@/components/modals/OrderSuccessModal";
import ReportModal from "@/components/modals/ReportModal";
import { AddReviewModal } from "@/components/reviews/AddReviewModal";
import TitleHeader from "@/components/UI/TitleHeader";
import { usePermissions } from "@/hooks/usePermissions";
import { NOT_AVAILABLE, galleryImages, sharePayload, societyNameOf } from "@/lib/businessProfile";
import { useProductStore } from "@/store/useBusinessStore";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { ProductStore } from "@/types/business.type";
import { Review } from "@/types/common.type";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import ActionButton from "@/components/inputs/ActionButton";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useRouter } from "@/lib/navigationGuard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";

const productStoreSelector = (state: ProductStore) => ({
  loading: state.loading,
  getProductById: state.getProductById,
  businessList: state.productList,
  product: state.product,
  addOrUpdateBusinessReview: state.addOrUpdateBusinessReview,
  fetchBusinessReviews: state.fetchBusinessReviews,
  businessReviews: state.businessReviews,
});

const EMPTY_REVIEWS: Review[] = [];

export default function BusinessScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { hasOnly } = usePermissions();
  const isGuest = hasOnly([UserRole.GUEST]);

  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showAddReviewModal, setShowAddReviewModal] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportType, setReportType] = useState<"business" | "user" | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const requestedBusinessRef = useRef<string | null>(null);

  const { loading, getProductById, businessList, product, addOrUpdateBusinessReview, fetchBusinessReviews, businessReviews } = useProductStore(
    useShallow(productStoreSelector),
  );
  const { user } = useUserStore();

  // Normalize id (use first element if an array) so it's always a string | undefined
  const businessId = Array.isArray(id) ? id[0] : id;

  const reviews = useMemo<Review[]>(() => (businessId ? (businessReviews?.[businessId] ?? EMPTY_REVIEWS) : EMPTY_REVIEWS), [businessId, businessReviews]);

  // Calculate top padding based on safe area insets and platform
  const topPadding = useMemo(() => Math.max(insets.top, Platform.OS === "ios" ? 40 : 24), [insets.top]);

  const business = useMemo(() => {
    if (!businessId) return null;
    const matchFromList = businessList?.find((b) => b._id === businessId);
    if (matchFromList) return matchFromList;
    if (product && product._id === businessId) return product;
    return null;
  }, [businessId, businessList, product]);

  useEffect(() => {
    if (!businessId || business || !getProductById) return;
    if (requestedBusinessRef.current === businessId) return;
    requestedBusinessRef.current = businessId;
    getProductById(businessId);
  }, [businessId, business, getProductById]);

  // Saved ratings come from their own endpoint (the list/detail payloads don't carry them): load on open, so
  // they are still there after reopening the page. A just-submitted rating is merged by the store immediately.
  const isRegisteredBusiness = business?.source === "mysql";
  useEffect(() => {
    if (businessId && isRegisteredBusiness) void fetchBusinessReviews(businessId);
  }, [businessId, isRegisteredBusiness, fetchBusinessReviews]);

  useEffect(() => {
    return () => {
      requestedBusinessRef.current = null;
      useProductStore.setState({ product: null });
    };
  }, []);

  const images = useMemo(() => galleryImages(business), [business]);

  const handleRetry = useCallback(() => {
    if (!businessId) return;
    requestedBusinessRef.current = businessId;
    getProductById(businessId);
  }, [businessId, getProductById]);

  const handleShare = useCallback(() => {
    const payload = sharePayload(business);
    if (!payload) return;
    Share.share({ title: payload.title, message: payload.message }).catch(() => {});
  }, [business]);

  // The caller's own saved review (matched by user id), if any: drives "Edit Review" + the pre-filled form.
  const currentUserId = user?._id;
  const myReview = useMemo(
    () => (currentUserId ? reviews.find((r) => r.userId && String(r.userId) === String(currentUserId)) : undefined),
    [reviews, currentUserId],
  );

  // Resolves true on success / false on failure so the modal can keep its loader until the request is done
  // and restore the button if it failed.
  const handleAddReview = useCallback(
    async (newReview: Omit<Review, "_id" | "createdAt" | "userName" | "profilePhotoUrl">): Promise<boolean> => {
      if (!user?._id || !business?._id) {
        alert("Unable to submit review. Please try again.");
        return false;
      }
      try {
        // The store merges the saved review and the backend's new average into the business.
        const result = await addOrUpdateBusinessReview(business._id, user._id, {
          rating: newReview.rating ?? 0,
          comment: newReview.comment ?? "",
          userName: user.fullName || "Anonymous",
          profilePhotoUrl: user.profilePhotoUrl || "",
        });
        if (result) {
          setShowSuccessModal(true);
          return true;
        }
        alert("Failed to add review. Please try again.");
        return false;
      } catch (error) {
        console.error("Error adding review:", error);
        alert("Failed to add review. Please try again.");
        return false;
      }
    },
    [user, business, addOrUpdateBusinessReview],
  );

  const openAddReview = useCallback(() => setShowAddReviewModal(true), []);
  const closeAddReview = useCallback(() => setShowAddReviewModal(false), []);
  const handleBackPress = useCallback(() => router.back(), [router]);
  const closeViewer = useCallback(() => setViewerIndex(null), []);

  const businessOwnerId = typeof business?.userId === "object" ? business?.userId?._id : business?.userId;
  const isOwnBusiness = !!user?._id && !!businessOwnerId && String(businessOwnerId) === String(user._id);

  // Owner-only: opens the existing Edit Business wizard (prefilled from the saved record). The server
  // re-checks ownership on every save; hiding the button for other viewers is only presentation.
  const handleEditBusiness = useCallback(() => {
    router.push({ pathname: "/onboarding/business", params: { mode: "edit" } });
  }, [router]);

  // Coming back from Edit Business: reload the profile so saved changes show without restarting the app.
  const mountedFocusRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!mountedFocusRef.current) {
        mountedFocusRef.current = true;
        return;
      }
      if (isOwnBusiness && businessId) void getProductById(businessId);
    }, [isOwnBusiness, businessId, getProductById]),
  );

  const handleReportBusiness = useCallback(() => {
    setReportType("business");
    setReportVisible(true);
  }, []);
  const handleReportUser = useCallback(() => {
    setReportType("user");
    setReportVisible(true);
  }, []);
  const closeReport = useCallback(() => setReportVisible(false), []);

  const shareButton = useMemo(
    () => (
      <TouchableOpacity onPress={handleShare} style={styles.shareBtn} hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }} accessibilityLabel="Share business">
        <Ionicons name="share-social-outline" size={22} color="#1F2937" />
      </TouchableOpacity>
    ),
    [handleShare],
  );

  if (loading && !business) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.white }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!business) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.white }]}>
        <View style={styles.center}>
          <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>Business not found</Text>
          <Pressable onPress={handleRetry} style={[styles.retry, { borderColor: theme.colors.brandDark }]} accessibilityRole="button">
            <Text style={[styles.retryText, { color: theme.colors.brandDark }]}>Try again</Text>
          </Pressable>
          <Pressable onPress={handleBackPress} hitSlop={8}>
            <Text style={[styles.back, { color: theme.colors.textSecondary }]}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.white, paddingTop: topPadding }]}>
      <TitleHeader
        title="Business Profile"
        subtitle={societyNameOf(business) ?? NOT_AVAILABLE}
        onBackPress={handleBackPress}
        headerRight={shareButton}
        showOptionsMenu={!isOwnBusiness}
        onReportPost={isOwnBusiness ? undefined : handleReportBusiness}
        onReportUser={isOwnBusiness ? undefined : handleReportUser}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 8 }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={false}
      >
        {isOwnBusiness && isRegisteredBusiness ? (
          <View style={styles.ownerBar}>
            <ActionButton title="Edit Business" leftIconName="create-outline" onPress={handleEditBusiness} />
          </View>
        ) : null}
        <BusinessProfileView
          business={business}
          reviews={reviews}
          restricted={isGuest}
          rateDisabled={isGuest}
          onRate={openAddReview}
          hasReview={!!myReview}
          onOpenViewer={setViewerIndex}
        />
      </ScrollView>

      <ImageViewerModal images={images} index={viewerIndex} onClose={closeViewer} />

      <AddReviewModal
        visible={showAddReviewModal}
        onClose={closeAddReview}
        onSubmit={handleAddReview}
        isEdit={!!myReview}
        initialRating={myReview?.rating}
        initialComment={myReview?.comment}
        businessName={business.title}
        businessId={business._id}
        userId={user?._id}
      />

      <OrderSuccessModal
        visible={showSuccessModal}
        onDismiss={() => setShowSuccessModal(false)}
        title="Review Submitted!"
        subtitle="Your review has been added successfully."
      />

      <ReportModal
        visible={reportVisible}
        onClose={closeReport}
        reportType={reportType || "business"}
        itemId={
          reportType === "user"
            ? typeof business.userId === "string"
              ? business.userId
              : (business.userId?._id ?? "")
            : business._id || ""
        }
        itemName={
          reportType === "user"
            ? typeof business.userId === "object"
              ? business.userId?.fullName || "User"
              : "User"
            : business.title?.substring(0, 50) || "Business"
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  ownerBar: { paddingHorizontal: 16, paddingTop: 12 },
  shareBtn: { padding: 8 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14 },
  emptyText: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  retry: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 10 },
  retryText: { fontFamily: "Roboto_700Bold", fontSize: 15, letterSpacing: 0.25 },
  back: { fontSize: 14, letterSpacing: 0.25 },
});
