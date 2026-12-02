import { useTheme } from "@/theme/theme";
import { BusinessCategory } from "@/types/business.type";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import SelectField from "../form/dropdown";

interface ConfirmationModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (selectedReason?: string) => void | Promise<void>;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isLoading?: boolean;
  isDangerous?: boolean; // Red button for dangerous actions
  successTitle?: string; // Title to show on success
  successMessage?: string; // Message to show on success
  autoCloseDelay?: number; // Auto close delay in ms after success (default: 1500)
  onSuccessShown?: () => void; // Called after success state is shown
  dropdownOptions?: BusinessCategory[]; // Optional dropdown options
  dropdownLabel?: string; // Label for the dropdown
  dropdownPlaceholder?: string; // Placeholder for the dropdown
}

export default function ConfirmationModal({
  visible,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  isLoading = false,
  isDangerous = false,
  successTitle = "Success!",
  successMessage = "Action completed successfully",
  autoCloseDelay = 1500,
  onSuccessShown,
  dropdownOptions,
  dropdownLabel = "Select Reason",
  dropdownPlaceholder = "Choose an option",
}: ConfirmationModalProps) {
  const t = useTheme();
  // Large accessibility fonts: stack the buttons instead of squeezing labels.
  const { fontScale } = useWindowDimensions();
  const stackButtons = fontScale > 1.3;
  const [loading, setLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [selectedReason, setSelectedReason] = useState<string | null>(null);

  // Synchronous guard: `disabled` only applies after the next render, so a fast
  // double tap could otherwise fire onConfirm (the API call) twice.
  const submittingRef = useRef(false);

  const handleConfirm = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    try {
      await onConfirm(selectedReason || undefined);
      setLoading(false);

      // Show success state
      setShowSuccess(true);

      // Call onSuccessShown callback if provided
      if (onSuccessShown) {
        onSuccessShown();
      }

      setTimeout(() => {
        setShowSuccess(false);
        submittingRef.current = false;
        onClose();
      }, autoCloseDelay);
    } catch (error) {
      submittingRef.current = false;
      setLoading(false);
      setShowSuccess(false);
      console.error("Confirmation action failed:", error);
    }
  };

  const handleClose = () => {
    setShowSuccess(false);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.modalContainer,
            { backgroundColor: t.colors.white },
          ]}
        >
          {/* Success State */}
          {showSuccess ? (
            <>
              {/* Success Icon */}
              <View style={styles.successIconContainer}>
                <View style={styles.successIconCircle}>
                  <Ionicons name="checkmark" size={32} color="#fff" />
                </View>
              </View>

              {/* Success Header */}
              <View style={styles.header}>
                <Text style={[styles.title, { color: t.colors.textPrimary }]}>
                  {successTitle}
                </Text>
              </View>

              {/* Success Message */}
              <View style={styles.content}>
                <Text
                  style={[styles.message, { color: t.colors.textSecondary }]}
                >
                  {successMessage}
                </Text>
              </View>
            </>
          ) : (
            <>
              {/* Header */}
              <View style={styles.header}>
                <Text style={[styles.title, { color: t.colors.textPrimary }]}>
                  {title}
                </Text>
              </View>

              {/* Message */}
              <View style={styles.content}>
                <Text
                  style={[styles.message, { color: t.colors.textSecondary }]}
                >
                  {message}
                </Text>
              </View>

              {/* Optional Dropdown */}
              {dropdownOptions && dropdownOptions.length > 0 && (
                <View style={{ marginBottom: 16 }}>
                  <SelectField
                    label={dropdownLabel}
                    options={dropdownOptions}
                    selectedId={selectedReason}
                    onChange={(id) => setSelectedReason(id)}
                    placeholder={dropdownPlaceholder}
                  />
                </View>
              )}

              {/* Buttons */}
              <View style={[styles.buttonContainer, stackButtons && styles.buttonContainerStacked]}>
                <TouchableOpacity
                  style={[
                    styles.button,
                    styles.cancelButton,
                    { borderColor: t.colors.border },
                    stackButtons && styles.buttonStacked,
                  ]}
                  onPress={handleClose}
                  disabled={loading || isLoading}
                >
                  <Text
                    style={[
                      styles.cancelButtonText,
                      { color: t.colors.textPrimary },
                    ]}
                    numberOfLines={stackButtons ? 2 : 1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {cancelText}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.button,
                    styles.confirmButton,
                    {
                      backgroundColor: isDangerous
                        ? "#DC2626"
                        : t.colors.primary,
                      opacity: loading || isLoading ? 0.7 : 1,
                    },
                    stackButtons && styles.buttonStacked,
                  ]}
                  onPress={() => {
                    handleConfirm();
                  }}
                  disabled={loading || isLoading}
                >
                  {/* The label stays laid out (hidden) while loading so the button
                      keeps its width instead of collapsing to the spinner. */}
                  <Text
                    style={[styles.confirmButtonText, (loading || isLoading) && styles.hiddenText]}
                    numberOfLines={stackButtons ? 2 : 1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {confirmText}
                  </Text>
                  {loading || isLoading ? (
                    <Ionicons
                      name="ellipsis-horizontal"
                      size={20}
                      color="#fff"
                      style={styles.confirmSpinner}
                    />
                  ) : null}
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  modalContainer: {
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 24,
    minWidth: "95%",
    maxWidth: "95%",
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 18, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  content: {
    marginBottom: 24,
  },
  message: {
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    lineHeight: 22,
  },
  buttonContainer: {
    flexDirection: "row",
    gap: 12,
  },
  buttonContainerStacked: { flexDirection: "column-reverse" },
  buttonStacked: { flexGrow: 0, flexShrink: 0, alignSelf: "stretch" },
  // Each button is as wide as its label (flexBasis auto) and then shares the
  // spare width, instead of a fixed 50/50 split that forced "Close registration"
  // onto two lines at the left edge. flexShrink only kicks in on very narrow screens.
  button: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "auto",
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButton: {
    borderWidth: 1,
  },
  cancelButtonText: {
    textAlign: "center",
    textAlignVertical: "center",
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
  },
  confirmButton: {
    justifyContent: "center",
    alignItems: "center",
  },
  confirmButtonText: {
    textAlign: "center",
    textAlignVertical: "center",
    fontSize: 15, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: "#fff",
  },
  hiddenText: { opacity: 0 },
  confirmSpinner: { position: "absolute" },
  successIconContainer: {
    alignItems: "center",
    marginBottom: 16,
  },
  successIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#10B981",
    justifyContent: "center",
    alignItems: "center",
  },
});
