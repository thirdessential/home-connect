import ActionButton from "@/components/inputs/ActionButton";
import TextArea from "@/components/inputs/TextArea";
import { useToast } from "@/components/common/Toast";
import { Post } from "@/lib/httpMethods";
import { isDuplicateReportError } from "@/lib/reportErrors";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  TouchableOpacity,
  View,
} from "react-native";

export type ReportType =
  | "feed"
  | "post"
  | "poll"
  | "event"
  | "business"
  | "deal"
  | "user"
  | "service"
  | "comment";

const REPORT_REASONS = {
  feed: [
    { id: "inappropriate", label: "Inappropriate content" },
    { id: "spam", label: "Spam/Misleading" },
    { id: "harassment", label: "Harassment/Abuse" },
    { id: "scam", label: "Scam/Fraud" },
    { id: "illegal", label: "Illegal activity" },
    { id: "other", label: "Other" },
  ],
  post: [
    { id: "inappropriate", label: "Inappropriate content" },
    { id: "spam", label: "Spam/Misleading" },
    { id: "harassment", label: "Harassment/Abuse" },
    { id: "misinformation", label: "Misinformation" },
    { id: "other", label: "Other" },
  ],
  comment: [
    { id: "inappropriate", label: "Inappropriate content" },
    { id: "spam", label: "Spam/Misleading" },
    { id: "harassment", label: "Harassment/Abuse" },
    { id: "other", label: "Other" },
  ],
  poll: [
    { id: "inappropriate", label: "Inappropriate poll" },
    { id: "spam", label: "Spam" },
    { id: "offensive", label: "Offensive/Disrespectful" },
    { id: "other", label: "Other" },
  ],
  event: [
    { id: "fake", label: "Fake/Misleading event" },
    { id: "spam", label: "Spam" },
    { id: "illegal", label: "Illegal activity" },
    { id: "inappropriate", label: "Inappropriate content" },
    { id: "other", label: "Other" },
  ],
  business: [
    { id: "fake", label: "Fake business" },
    { id: "misleading", label: "Misleading information" },
    { id: "fraud", label: "Fraud/Scam" },
    { id: "quality", label: "Poor quality/Service" },
    { id: "unverified", label: "Unverified claims" },
    { id: "other", label: "Other" },
  ],
  deal: [
    { id: "fake", label: "Fake/Counterfeit product" },
    { id: "misleading", label: "Misleading description" },
    { id: "spam", label: "Spam listing" },
    { id: "quality", label: "Poor quality" },
    { id: "pricing", label: "Unfair pricing" },
    { id: "other", label: "Other" },
  ],
  user: [
    { id: "harassment", label: "Harassment/Abuse" },
    { id: "impersonation", label: "Impersonation" },
    { id: "spam", label: "Spam account" },
    { id: "inappropriate", label: "Inappropriate behavior" },
    { id: "other", label: "Other" },
  ],
  service: [
    { id: "fake", label: "Fake service" },
    { id: "misleading", label: "Misleading information" },
    { id: "scam", label: "Scam" },
    { id: "quality", label: "Poor quality" },
    { id: "unsafe", label: "Unsafe/Unverified" },
    { id: "other", label: "Other" },
  ],
};

interface ReportModalProps {
  visible: boolean;
  onClose: () => void;
  reportType: ReportType;
  itemId: string;
  itemName?: string; // Name or title of the item being reported
  parentId?: string; // e.g. the feedId a reported comment belongs to
}

export default function ReportModal({
  visible,
  onClose,
  reportType,
  itemId,
  itemName,
  parentId,
}: ReportModalProps) {
  const t = useTheme();
  const { showToast } = useToast();
  const submittingRef = useRef(false);
  const { height: windowHeight } = useWindowDimensions();
  const { user: currentUser } = useUserStore();
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [customReason, setCustomReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "You already have an open report for this item": applies to the whole item, so it is NOT tied to the selected
  // reason — it stays (with its red styling) when another reason is picked and is cleared only when the modal
  // closes / reopens.
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

  // Use ref to track previous visible state
  const previousVisibleRef = useRef(visible);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // Reset state only when modal transitions from closed to open (false -> true)
  useEffect(() => {
    // If transitioning from false to true
    if (!previousVisibleRef.current && visible) {
      setSelectedReason(null);
      setCustomReason("");
      setSubmitting(false);
      submittingRef.current = false;
      setError(null);
      setDuplicateError(null);
    }
    // Update the ref
    previousVisibleRef.current = visible;
  }, [visible]);

  const reasons = REPORT_REASONS[reportType] || REPORT_REASONS.feed;

  // Determine the final reason to submit (custom reason if "other" is selected, otherwise the selected reason)
  const reasonToSubmit =
    selectedReason === "other" ? customReason : selectedReason || "";

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    if (!selectedReason) {
      alert("Please select a reason for reporting");
      return;
    }

    if (selectedReason === "other" && !customReason.trim()) {
      alert("Please provide a custom reason");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if (!currentUser?._id) {
        throw new Error("User ID not found");
      }
      const targetType = {
        feed: "POST",
        post: "POST",
        poll: "POLL",
        event: "EVENT",
        user: "USER",
        comment: "COMMENT",
        business: "BUSINESS",
        deal: "DEAL",
        service: "DAILY_SERVICE",
      }[reportType];
      await Post("/api/reports", {
        targetType,
        targetId: itemId,
        reason: reasonToSubmit,
      });

      // Confirmed success: reset, close immediately, then toast.
      setSelectedReason(null);
      setCustomReason("");
      setError(null);
      setSubmitting(false);
      submittingRef.current = false;
      onClose();
      // The RN Modal is its own native window and sits above the root toast while it fades
      // out, so show the toast once it has gone.
      setTimeout(
        () =>
          showToast(
            "Report submitted successfully. Thank you for your feedback.",
            "success",
          ),
        350,
      );
    } catch (error) {
      let message =
        error instanceof Error
          ? error.message
          : "Failed to submit report. Please try again.";
      // Duplicate report (HTTP 409): inline message + red error styling, modal stays open, no toast.
      if (isDuplicateReportError(message)) {
        setDuplicateError(message);
        setSubmitting(false);
        submittingRef.current = false;
        return;
      }
      if (message.includes("already reported")) {
        message =
          "You have already reported this item. Thank you for helping keep our community safe.";
      }
      // Keep the modal open so the user can retry.
      setError(message);
      setSubmitting(false);
      submittingRef.current = false;
      showToast(message, "error");
    }
  };

  const handleClose = () => {
    setSelectedReason(null);
    setCustomReason("");
    setError(null);
    setDuplicateError(null);
    onClose();
  };

  return (
    <>
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={handleClose}
        statusBarTranslucent
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View
            style={[
              styles.container,
              {
                backgroundColor: t.colors.surface,
                paddingBottom: 16,
              },
            ]}
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={{ width: 24 }} />
              <Text
                style={[styles.headerTitle, { color: t.colors.textPrimary }]}
              >
                Report {reportType}
              </Text>
              <TouchableOpacity onPress={handleClose}>
                <Ionicons
                  name="close"
                  size={24}
                  color={t.colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

              <ScrollView
                ref={scrollRef}
                keyboardShouldPersistTaps="handled"
                style={[styles.content, { maxHeight: windowHeight * 0.55 }]}
                contentContainerStyle={{ paddingVertical: 8 }}
                showsVerticalScrollIndicator={false}
              >
                {/* Reason Section */}
                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: t.colors.textPrimary },
                    ]}
                  >
                    Why are you reporting this?*
                  </Text>

                  {reasons.map((reason) => {
                    // Selected option turns red (instead of green) while the duplicate-report error is showing.
                    const accent = duplicateError ? t.colors.error : t.colors.primary;
                    return (
                    <TouchableOpacity
                      key={reason.id}
                      style={[
                        styles.reasonButton,
                        {
                          borderColor:
                            selectedReason === reason.id
                              ? accent
                              : t.colors.border,
                          backgroundColor:
                            selectedReason === reason.id
                              ? duplicateError
                                ? t.colors.error + "10"
                                : t.colors.primary + 10
                              : t.colors.surface,
                        },
                      ]}
                      onPress={() => {
                        setSelectedReason(reason.id);
                        // The reason box sits below the list — bring it into view immediately.
                        if (reason.id === "other") setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
                      }}
                    >
                      <View
                        style={[
                          styles.radioCircle,
                          {
                            borderColor:
                              selectedReason === reason.id
                                ? accent
                                : t.colors.border,
                          },
                        ]}
                      >
                        {selectedReason === reason.id && (
                          <View
                            style={[
                              styles.radioInner,
                              { backgroundColor: accent },
                            ]}
                          />
                        )}
                      </View>
                      <Text
                        style={[
                          styles.reasonLabel,
                          { color: t.colors.textPrimary },
                        ]}
                      >
                        {reason.label}
                      </Text>
                    </TouchableOpacity>
                    );
                  })}
                  {/* Duplicate-report message next to the reasons; with "Other" the reason box below shows it instead. */}
                  {duplicateError && selectedReason !== "other" ? (
                    <Text style={[styles.duplicateText, { color: t.colors.error }]}>{duplicateError}</Text>
                  ) : null}
                </View>

                {/* Details Section */}
                {selectedReason === "other" && (
                  <View style={styles.section}>
                    <TextArea
                      label="Reason *"
                      value={customReason}
                      onChangeText={setCustomReason}
                      placeholder="Please describe your reason"
                      // The reports.reason column is VARCHAR(120); the API rejects longer text.
                      maxLength={120}
                      lines={3}
                      disabled={submitting}
                      error={duplicateError ?? undefined}
                    />
                  </View>
                )}

                {/* Info Banner */}
                <View
                  style={[
                    styles.infoBanner,
                  { backgroundColor: t.colors.primary+"10" },
                  ]}
                >
                  <Ionicons
                    name="information-circle"
                    size={18}
                    color={t.colors.textSecondary}
                  />
                  <Text
                    style={[styles.infoText, { color: t.colors.textSecondary }]}
                  >
                    We take all reports seriously. Please provide accurate
                    information to help us improve community safety.
                  </Text>
                </View>
                {error ? (
                  <Text style={{ color: "#EF4444", marginBottom: 12, fontSize: 13 }}>
                    {error}
                  </Text>
                ) : null}
              </ScrollView>

            {/* Footer Buttons */}
            {(
              <View style={styles.footer}>
                <ActionButton
                  title="Cancel"
                  onPress={handleClose}
                  disabled={submitting}
                  variant="outline"
                  size="md"
                  containerStyle={styles.footerButton}
                />

                <ActionButton
                  title={submitting ? "Submitting..." : "Submit Report"}
                  onPress={handleSubmit}
                  disabled={
                    submitting ||
                    !selectedReason ||
                    (selectedReason === "other" && !customReason.trim())
                  }
                  loading={submitting}
                  size="md"
                  containerStyle={styles.footerButton}
                />
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  container: {
    borderRadius: 12,
    maxHeight: "85%",
    maxWidth: "90%",
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 18, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  content: {
    flexGrow: 0,
    flexShrink: 1,
  },
  duplicateText: {
    marginTop: 4,
    fontSize: 13,
    letterSpacing: 0.25,
    fontFamily: "Roboto_400Regular",
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 12,
  },
  itemInfo: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    gap: 10,
  },
  itemText: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    flex: 1,
  },
  reasonButton: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    gap: 12,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  reasonLabel: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_400Regular",
    flex: 1,
  },
  infoBanner: {
    flexDirection: "row",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
    marginBottom: 16,
  },
  infoText: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    flex: 1,
    lineHeight: 18,
  },
  footer: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 16,
  },
  footerButton: {
    flex: 1,
  },
});
