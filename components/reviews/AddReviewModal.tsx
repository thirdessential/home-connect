import TextArea from "@/components/inputs/TextArea";
import { useTheme } from "@/theme/theme";
import { AddReviewModalProps } from "@/types/common.type";
import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useRef, useState, type MutableRefObject } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

type SheetProps = Pick<
  AddReviewModalProps,
  "onClose" | "onSubmit" | "businessName" | "isEdit" | "initialRating" | "initialComment"
> & { busyRef: MutableRefObject<boolean> };

/**
 * The form itself. It lives inside the <Modal>, so its state is created fresh every time the sheet opens —
 * that is what pre-fills an existing review (Edit) and resets a new one.
 */
function ReviewSheet({ onClose, onSubmit, businessName = "This Business", isEdit = false, initialRating, initialComment, busyRef }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [rating, setRating] = useState(initialRating ?? 5);
  const [comment, setComment] = useState(initialComment ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Stays in "submitting" (spinner, everything disabled) until the request finishes. Success closes the sheet;
  // a failure (onSubmit returned false / threw) restores the button and keeps what was typed.
  const handleSubmit = useCallback(async () => {
    if (busyRef.current) return;
    if (!comment.trim()) {
      alert("Please write a review before submitting");
      return;
    }
    busyRef.current = true;
    setIsSubmitting(true);
    try {
      const ok = await onSubmit({ rating, comment: comment.trim() });
      if (ok === false) return;
      onClose();
    } catch (error) {
      console.error("Error submitting review:", error);
      alert("Failed to submit review. Please try again.");
    } finally {
      busyRef.current = false;
      setIsSubmitting(false);
    }
  }, [comment, rating, onSubmit, onClose, busyRef]);

  const handleClose = useCallback(() => {
    if (busyRef.current) return;
    onClose();
  }, [onClose, busyRef]);

  return (
    <View style={[styles.modalOverlay, { backgroundColor: theme.colors.white }]}>
      {/* Top gap = status-bar inset minus a little: the header row already has its own padding. */}
      <SafeAreaView style={[styles.safeAreaContainer, { paddingTop: Math.max(insets.top - 10, 8) }]} edges={[]}>
        {/* Header */}
        <View
          style={[
            styles.header,
            { backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.border },
          ]}
        >
          <Pressable onPress={handleClose} disabled={isSubmitting} style={styles.closeButton}>
            <Ionicons name="close" size={24} color={theme.colors.textPrimary} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.colors.textPrimary }]}>
            {isEdit ? "Edit Review" : "Write a Review"}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* Business Name */}
          <View style={styles.section}>
            <Text style={[styles.businessName, { color: theme.colors.textPrimary }]}>{businessName}</Text>
          </View>

          {/* Rating Section */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: theme.colors.textPrimary }]}>Rate your experience</Text>
            <View style={styles.ratingButtons}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable key={star} onPress={() => setRating(star)} disabled={isSubmitting} style={styles.starButton}>
                  <Ionicons
                    name={star <= rating ? "star" : "star-outline"}
                    size={40}
                    color={star <= rating ? "#FFB800" : theme.colors.textSecondary}
                  />
                </Pressable>
              ))}
            </View>
            <Text style={[styles.ratingLabel, { color: theme.colors.textSecondary }]}>
              {rating === 1 ? "Poor" : rating === 2 ? "Fair" : rating === 3 ? "Good" : rating === 4 ? "Very Good" : "Excellent"}
            </Text>
          </View>

          {/* Review Comment */}
          <View style={styles.section}>
            <TextArea
              value={comment}
              onChangeText={setComment}
              placeholder="Share your experience with this business..."
              lines={5}
              maxLength={500}
              disabled={isSubmitting}
              label="Your Review"
            />
          </View>

          {/* Submit Button */}
          <View style={styles.buttonContainer}>
            <Pressable
              onPress={handleSubmit}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityState={{ busy: isSubmitting, disabled: isSubmitting }}
              style={[styles.submitButton, { backgroundColor: theme.colors.primary, opacity: isSubmitting ? 0.8 : 1 }]}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitButtonText}>{isEdit ? "Update Review" : "Submit Review"}</Text>
              )}
            </Pressable>

            <Pressable
              onPress={handleClose}
              disabled={isSubmitting}
              style={[styles.cancelButton, { borderColor: theme.colors.border, opacity: isSubmitting ? 0.6 : 1 }]}
            >
              <Text style={[styles.cancelButtonText, { color: theme.colors.textPrimary }]}>Cancel</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

export const AddReviewModal = memo(
  ({ visible, onClose, onSubmit, businessName, isEdit, initialRating, initialComment }: AddReviewModalProps) => {
    // Shared with the sheet so Android back / close can't dismiss it while a submit is in flight.
    const busyRef = useRef(false);
    return (
      <Modal
        visible={visible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busyRef.current) onClose();
        }}
      >
        <ReviewSheet
          onClose={onClose}
          onSubmit={onSubmit}
          businessName={businessName}
          isEdit={isEdit}
          initialRating={initialRating}
          initialComment={initialComment}
          busyRef={busyRef}
        />
      </Modal>
    );
  },
  (prev, next) =>
    prev.visible === next.visible &&
    prev.businessName === next.businessName &&
    prev.onClose === next.onClose &&
    prev.onSubmit === next.onSubmit &&
    prev.isEdit === next.isEdit &&
    prev.initialRating === next.initialRating &&
    prev.initialComment === next.initialComment,
);
AddReviewModal.displayName = "AddReviewModal";

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
  },
  safeAreaContainer: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  closeButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 18, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: "#1F2937",
  },
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  businessName: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: "#1F2937",
  },
  label: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    marginBottom: 12,
    color: "#1F2937",
  },
  ratingButtons: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginBottom: 12,
  },
  starButton: {
    padding: 4,
  },
  ratingLabel: {
    textAlign: "center",
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_400Regular",
    color: "#6B7280",
  },
  buttonContainer: {
    gap: 12,
    marginBottom: 32,
  },
  submitButton: {
    backgroundColor: "#15803D",
    minHeight: 46,
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  submitButtonText: {
    color: "white",
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  cancelButton: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  cancelButtonText: {
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: "#1F2937",
  },
});
