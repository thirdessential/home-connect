import RobustImage from "@/components/UI/RobustImage";
import ActionButton from "@/components/inputs/ActionButton";
import FormSheetModal from "@/components/modals/FormSheetModal";
import OrderSuccessModal from "@/components/modals/OrderSuccessModal";
import ReportModal from "@/components/modals/ReportModal";
import { AddReviewModal } from "@/components/reviews/AddReviewModal";
import { CustomerReview } from "@/components/reviews/CustomerReview";
import { Card } from "@/components/UI/Card";
import InfoBanner from "@/components/UI/InfoBanner";
import { usePermissions } from "@/hooks/usePermissions";
import ConfirmationModal from "@/components/modals/ConfirmationModal";
import { useToast } from "@/components/common/Toast";
import { buildImageUrl, getInitials } from "@/lib/imageUtils";
import { calculateAvgRating, callUser } from "@/lib/utils";
import { useDailyHelperStore } from "@/store/useDailyHelper";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { NO_PRICING_TEXT, normalizePricing } from "@/lib/pricing";
import { WorkingHour } from "@/types/business.type";
import { Review } from "@/types/common.type";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useRouter } from "@/lib/navigationGuard";
import { memo, useCallback, useMemo, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const RecommendationCard = memo(
  ({ createdBy, isProfessionalService, theme }: any) => (
    <Card style={styles.recommendationCard}>
      <Ionicons
        name="heart-outline"
        size={18}
        color={theme.colors.primary}
        style={{ marginRight: 8 }}
      />
      <Text
        style={[styles.recommendationText, { color: theme.colors.textPrimary }]}
      >
        {isProfessionalService ? "Recomended" : "Added"} by
        <Text style={{  fontFamily: "Roboto_700Bold" }}> {createdBy?.fullName}</Text>
      </Text>
    </Card>
  ),
);
RecommendationCard.displayName = "RecommendationCard";

const DetailsCard = memo(
  ({
    timing,
    address,
    rate,
    isProfessionalService,
    pricingRates,
    theme,
  }: any) => {
    const pricing = normalizePricing({ pricingRates });
    // Older entries only carry the single `rate` scalar.
    const legacyFee = Number(rate) > 0 ? `₹${rate} per visit` : "";
    return (
    <Card style={styles.detailsCard}>
      {/* Timings */}
      {isProfessionalService && (
        <View style={styles.detailRow}>
          <Ionicons
            name="time"
            size={18}
            color={theme.colors.primary}
            style={{ marginRight: 12 }}
          />
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.detailLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              Timings
            </Text>
            {timing && timing.length > 0 ? (
              timing.map((row: WorkingHour, index: number) => (
                <Text
                  key={index}
                  style={[
                    styles.detailValue,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {row.displayText}
                </Text>
              ))
            ) : (
              <Text
                style={[styles.detailValue, { color: theme.colors.textPrimary }]}
              >
                N/A
              </Text>
            )}
          </View>
        </View>
      )}

      {/* Location */}
      {isProfessionalService && (
        <View style={styles.detailRow}>
          <Ionicons
            name="location"
            size={18}
            color={theme.colors.primary}
            style={{ marginRight: 12 }}
          />
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.detailLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              Location
            </Text>
            <Text
              style={[styles.detailValue, { color: theme.colors.textPrimary }]}
            >
              {address || "N/A"}
            </Text>
          </View>
        </View>
      )}

      {/* Fee */}
      {isProfessionalService && (
        <View style={styles.detailRow}>
          <Ionicons
            name="cash"
            size={18}
            color={theme.colors.primary}
            style={{ marginRight: 12 }}
          />
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.detailLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              Consultation Fee
            </Text>
            <Text
              style={[styles.detailValue, { color: theme.colors.textPrimary }]}
            >
              {pricing.length ? "" : legacyFee || NO_PRICING_TEXT}
            </Text>
            {pricing.map((it, idx) => (
              <View key={idx} style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 2 }}>
                {!!it.amount && <Text style={{ fontFamily: "Roboto_700Bold", fontSize: 15, letterSpacing: 0.25, marginRight: 4, color: theme.colors.textPrimary }}>{it.amount}</Text>}
                {!!it.label && <Text style={{ fontSize: 15, letterSpacing: 0.25, color: theme.colors.textPrimary, flexShrink: 1 }}>{it.label}</Text>}
              </View>
            ))}
          </View>
        </View>
      )}

      {!isProfessionalService && (
        <View style={{ gap: 6 }}>
          <Text>Community Estimates:</Text>
          {!pricing.length && <Text>{NO_PRICING_TEXT}</Text>}
          {pricing.map((it, idx) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                marginBottom: 2,
              }}
              key={idx}
            >
              <Text
                style={{  fontFamily: "Roboto_700Bold", fontSize: 15, letterSpacing: 0.25, marginRight: 4 }}
              >
                {it.amount}
              </Text>
              <Text style={{ fontSize: 15, letterSpacing: 0.25, color: theme.colors.textPrimary, flexShrink: 1 }}>
                {it.label}
              </Text>
            </View>
          ))}
          {pricing.length > 0 && <Text>Charges may vary based on workload.</Text>}
        </View>
      )}
    </Card>
    );
  },
);
DetailsCard.displayName = "DetailsCard";

export default function ServiceProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { hasOnly, hasAnyRole } = usePermissions();
  const isGuest = hasOnly([UserRole.GUEST]);

  const { id } = useLocalSearchParams();
  const professionalServiceList = useDailyHelperStore((s) => s.dailyHelperList);
  const [optionsModalVisible, setOptionsModalVisible] = useState(false);
  const [showAddReviewModal, setShowAddReviewModal] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportType, setReportType] = useState<"service" | "user" | null>(null);
  const currentUser = useUserStore((s) => s.user);
  const addDailyServiceReview = useDailyHelperStore(
    (s) => s.addDailyServiceReview,
  );

  const selectedService = useMemo(() => {
    if (!id) return null;

    const matchingService = professionalServiceList?.find((p) => p._id === id);
    return matchingService || null;
  }, [id, professionalServiceList]);

  const isProfessionalService =
    selectedService?.serviceType === "professional-services";

  const handleCall = useCallback(() => {
    if (selectedService?.phone) {
      callUser(selectedService?.phone);
    }
  }, [selectedService?.phone]);

  const router = useRouter();
  const { showToast } = useToast();
  const [deleteVisible, setDeleteVisible] = useState(false);
  // UI gate only: the backend re-checks the role and that the service belongs to the admin's society.
  const isAdmin = hasAnyRole([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  // Same pattern as directory/business/[id].tsx's handleBackPress — works
  // regardless of entry point (Directory carousel, All Services list, etc.)
  // since it just pops this screen off whatever stack pushed it.
  const handleBackPress = useCallback(() => {
    router.back();
  }, [router]);

  // Calculate top padding based on safe area insets and platform
  const topPadding = useMemo(() => {
    const defaultPadding = Platform.OS === "ios" ? 40 : 24;
    return Math.max(insets.top, defaultPadding);
  }, [insets.top]);

  // Local reviews state for immediate UI update
  const [localReviews, setLocalReviews] = useState<Review[]>([]);

  // Get reviews from store - reviews are populated when business data is fetched
  const reviews = useMemo(() => {
    if (!id) return [];
    // Merge reviews, but filter out duplicates (by userId, comment, and rating)
    const base = selectedService?.reviews || [];
    if (localReviews.length === 0) return base;
    const uniqueLocal = localReviews.filter(
      (local) =>
        !base.some(
          (r) =>
            r.userId === local.userId &&
            r.comment === local.comment &&
            r.rating === local.rating,
        ),
    );
    return [...base, ...uniqueLocal];
  }, [id, selectedService?.reviews, localReviews]);

  const handleOpenAddReviewModal = useCallback(() => {
    setShowAddReviewModal(true);
  }, []);

  const handleCloseAddReviewModal = useCallback(() => {
    setShowAddReviewModal(false);
  }, []);

  const handleOptionsPress = useCallback(() => {
    setOptionsModalVisible(true);
  }, []);

  const handleCloseOptionsModal = useCallback(() => {
    setOptionsModalVisible(false);
  }, []);

  const serviceOwnerId = typeof selectedService?.createdBy === "object" ? selectedService?.createdBy?._id : selectedService?.createdBy;
  const isOwnService = !!currentUser?._id && !!serviceOwnerId && String(serviceOwnerId) === String(currentUser._id);

  const handleReportService = useCallback(() => {
    setReportType("service");
    setReportVisible(true);
    setOptionsModalVisible(false);
  }, []);

  const handleReportUser = useCallback(() => {
    setReportType("user");
    setReportVisible(true);
    setOptionsModalVisible(false);
  }, []);

  const handleCloseReportModal = useCallback(() => {
    setReportVisible(false);
  }, []);

  const handleAddReview = useCallback(
    (
      newReview: Omit<
        Review,
        "_id" | "createdAt" | "userName" | "profilePhotoUrl"
      >,
    ) => {
      if (!selectedService?._id || !currentUser?._id) {
        console.warn("Missing service or user info for review");
        return;
      }
      const updatedReview: Review = {
        userName: currentUser.fullName || "Anonymous",
        userId: currentUser._id,
        profilePhotoUrl: currentUser.profilePhotoUrl || "",
        ...newReview,
      };
      addDailyServiceReview(selectedService._id, updatedReview).then(
        (response: any) => {
          if (response && response.review) {
            setLocalReviews((prev) => [...prev, response.review]);
          } else {
            setLocalReviews((prev) => [...prev, updatedReview]);
          }
          setShowSuccessModal(true);
        },
      );
    },
    [addDailyServiceReview, selectedService?._id, currentUser],
  );

  const ProfileHeaderCard = useMemo(() => {
    return (
      <Card style={styles.profileHeaderCard}>
        <View style={styles.profileAvatarContainer}>
          <RobustImage
            uri={buildImageUrl(selectedService?.images?.[0])}
            style={styles.profileAvatar}
            fallbackIcon="person"
            fallbackText={getInitials(selectedService?.name)}
          />
        </View>
        <Text style={[styles.profileName, { color: theme.colors.textPrimary }]}>
          {selectedService?.name}
        </Text>
        <Text style={[styles.profileSubtitle, { color: theme.colors.primary }]}>
          {selectedService?.categoryId}
        </Text>

        <View style={styles.ratingContainer}>
          <View style={styles.starsRow}>
            {[...Array(5)].map((_, i) => (
              <Ionicons
                key={i}
                name={
                  i < Math.round(calculateAvgRating(reviews))
                    ? "star"
                    : "star-outline"
                }
                size={16}
                color="#FFB800"
                style={{ marginRight: 2 }}
              />
            ))}
          </View>
          <Text
            style={[styles.ratingText, { color: theme.colors.textPrimary }]}
          >
            {calculateAvgRating(reviews).toFixed(1)} ({reviews.length} Reviews)
          </Text>
        </View>
      </Card>
    );
  }, [reviews]);

  const reviewsSection = useMemo(() => {
    return (
      <View style={styles.sectionContainer}>
        <Text style={[styles.reviewTitle, { color: theme.colors.textPrimary }]}>
          Customer Reviews
        </Text>
        <Card>
          <CustomerReview
            reviews={reviews}
            onAddReview={handleOpenAddReviewModal}
            disabled={isGuest}
          />
        </Card>
      </View>
    );
  }, [reviews]);

  const ActionCta = useMemo(() => {
    if (isGuest) {
      return (
        <InfoBanner
          type="warning"
          title="Guest Mode"
          description="You cannot make calls or book appointments in guest mode. Please register to access this feature."
        />
      );
    }
    return (
      <View style={styles.actionButtonsRow}>
        <ActionButton
          title={isProfessionalService ? "Book Appointment" : "Call"}
          onPress={handleCall}
          fullWidth
          containerStyle={[
            styles.actionButton,
            styles.callButton,
            { backgroundColor: theme.colors.primary },
          ]}
          leftIcon={<Ionicons name="call" size={20} color="white" />}
          textStyle={styles.callButtonText}
        />
        {isProfessionalService && (
          <ActionButton
            title={""}
            onPress={() => {}}
            containerStyle={[
              styles.actionButton,
              styles.mapButton,
              {
                backgroundColor: theme.colors.surfaceAlt,
                paddingLeft: 8 + theme.spacing.xs,
              },
            ]}
            leftIcon={
              <Ionicons
                name="location-sharp"
                size={20}
                color={"#15803D"}
              />
            }
          />
        )}
      </View>
    );
  }, [isGuest, isProfessionalService, handleCall, theme]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.white, paddingTop: topPadding },
      ]}
    >
      {/* Fixed Header (non-scrollable) */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Pressable
            onPress={handleBackPress}
            style={styles.iconButton}
            hitSlop={8}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
          </Pressable>
          <Text
            style={{
               fontFamily: "Roboto_700Bold",
              fontSize: 18, letterSpacing: 0.25,
              paddingLeft: 4,
            }}
          >
            Profile
          </Text>
        </View>
        <View style={styles.iconColumn}>
          <Pressable
            onPress={handleOptionsPress}
            style={styles.iconButton}
            hitSlop={8}
            accessibilityLabel="More options"
          >
            <Ionicons
              name="ellipsis-vertical"
              size={20}
              color={theme.colors.textPrimary}
            />
          </Pressable>
        </View>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        {ProfileHeaderCard}

        {/* Action Buttons */}
        {isGuest ? (
          <InfoBanner
            title="Limited Access"
            description={`Your current account type does not have access to view service providers. Please contact support to upgrade your account.`}
            type="danger"
            containerStyle={styles.infoBanner}
          />
        ) : (
          <View style={styles.section}>{ActionCta}</View>
        )}

        {/* Recommendation Card — only when there's an actual referrer, not a blank row */}
        {!!(
          selectedService?.createdBy &&
          typeof selectedService.createdBy === "object" &&
          selectedService.createdBy.fullName
        ) && (
          <View style={styles.section}>
            <RecommendationCard
              createdBy={selectedService?.createdBy}
              isProfessionalService={isProfessionalService}
              theme={theme}
            />
          </View>
        )}

        {/* Details Section */}
        <View style={styles.section}>
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            Details & Timings
          </Text>
          <DetailsCard
            timing={selectedService?.workingHours}
            address={selectedService?.address}
            rate={selectedService?.rate}
            isProfessionalService={isProfessionalService}
            pricingRates={selectedService?.pricingRates}
            theme={theme}
          />
        </View>

        {/* Customer Reviews */}
        {reviewsSection}
      </ScrollView>

      <FormSheetModal
        visible={optionsModalVisible}
        onClose={handleCloseOptionsModal}
        title=""
        subtitle=""
      >
        <View style={styles.optionModalContent}>
          {!isOwnService && (
            <>
          <TouchableOpacity
            onPress={handleReportService}
            style={styles.optionItem}
          >
            <Ionicons name="flag-outline" size={24} color="#374151" />
            <Text style={styles.optionText}>Report Service</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleReportUser}
            style={styles.optionItem}
          >
            <Ionicons name="person-outline" size={24} color="#374151" />
            <Text style={styles.optionText}>Report User</Text>
          </TouchableOpacity>
            </>
          )}
          {isAdmin ? (
            <TouchableOpacity
              onPress={() => {
                setOptionsModalVisible(false);
                setDeleteVisible(true);
              }}
              style={styles.optionItem}
            >
              <Ionicons name="trash-outline" size={24} color="#DC2626" />
              <Text style={[styles.optionText, { color: "#DC2626" }]}>Delete Service</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </FormSheetModal>

      <ConfirmationModal
        visible={deleteVisible}
        onClose={() => setDeleteVisible(false)}
        onConfirm={async () => {
          try {
            await useDailyHelperStore.getState().adminDeleteService(String(selectedService?._id));
            router.back();
          } catch (e: any) {
            showToast(
              e?.status === 403
                ? "You don't have permission to delete this."
                : e?.status === 404
                  ? "This service no longer exists."
                  : e?.message || "Failed to delete service.",
              "error",
            );
            throw e; // keep the dialog open; the service stays in the list
          }
        }}
        title="Delete Service?"
        message="Are you sure you want to delete this service? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        successTitle="Service Deleted"
        successMessage="The service has been removed."
        autoCloseDelay={900}
      />

      {/* Add Review Modal */}
      <AddReviewModal
        visible={showAddReviewModal}
        onClose={handleCloseAddReviewModal}
        onSubmit={handleAddReview}
        businessName={"test"}
        businessId={"0000"}
        userId={"000"}
      />

      {/* Success Modal */}
      <OrderSuccessModal
        visible={showSuccessModal}
        onDismiss={() => setShowSuccessModal(false)}
        title="Review Submitted!"
        subtitle="Your review has been added successfully."
      />

      {/* Report Modal */}
      <ReportModal
        visible={reportVisible}
        onClose={handleCloseReportModal}
        reportType={reportType || "service"}
        itemId={
          reportType === "user"
            ? selectedService?.createdBy &&
              typeof selectedService.createdBy === "string"
              ? selectedService.createdBy
              : typeof selectedService?.createdBy === "object"
                ? selectedService.createdBy._id || ""
                : ""
            : selectedService?._id || ""
        }
        itemName={
          reportType === "user"
            ? selectedService?.createdBy &&
              typeof selectedService.createdBy === "object"
              ? selectedService.createdBy.fullName || "User"
              : "User"
            : selectedService?.name?.substring(0, 50) || "Service"
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  infoBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  section: {
    marginBottom: 16,
  },
  profileHeaderCard: {
    alignItems: "center",
  },
  sectionContainer: {
    marginBottom: 24,
  },
  reviewTitle: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 12,
    color: "#1F2937",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 0,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
  },
  iconColumn: {
    flexDirection: "column",
    paddingRight: 12,
    justifyContent: "center",
    gap: 8,
  },
  iconButton: {
    padding: 8,
  },
  profileAvatarContainer: {
    marginBottom: 12,
  },
  profileAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  profileName: {
    fontSize: 18, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 4,
  },
  profileSubtitle: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 8,
  },
  ratingContainer: {
    alignItems: "center",
    marginTop: 8,
  },
  starsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  ratingText: {
    fontSize: 15, letterSpacing: 0.25,
     fontFamily: "Roboto_400Regular",
  },
  actionButtonsRow: {
    flexDirection: "row",
    gap: 12,
  },
  actionButton: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  callButton: {
    flex: 1,
    paddingVertical: 14,
  },
  callButtonText: {
    color: "white",
    fontFamily: "Roboto_700Bold",
    fontSize: 15, letterSpacing: 0.25,
  },
  mapButton: {
    width: 50,
    height: 50,
    // ActionButton's default paddingHorizontal (~16) left only ~18px for a
    // 20px icon inside this fixed 50x50 box, clipping it — icon-only square
    // buttons need their own padding reset instead.
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  recommendationCard: {
    flexDirection: "row",
    alignItems: "center",
  },
  recommendationText: {
    fontSize: 15, letterSpacing: 0.25,
     fontFamily: "Roboto_400Regular",
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 12,
  },
  detailsCard: {
    gap: 12,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  detailLabel: {
    fontSize: 12, letterSpacing: 0.25,
    fontFamily: "Roboto_400Regular",
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 15, letterSpacing: 0.25,
     fontFamily: "Roboto_700Bold",
  },
  optionModalContent: {
    paddingBottom: 20,
    paddingHorizontal: 16,
  },
  optionItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  optionText: {
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    color: "#374151",
  },
});
