import { useBottomNavInset } from "@/hooks/useBottomNavInset";
import { useToast } from "@/components/common/Toast";
import { useImageUploader } from "@/components/image-upload";
import SuccessModal from "@/components/UI/SuccessModal";
import { uploadToBackend } from "@/lib/backendUpload";
import { leaveCompletedTabFlow } from "@/lib/completedFlowNavigation";
import { useFeedsStore } from "@/store/useFeedsStore";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { usePermissions } from "@/hooks/usePermissions";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ImgStatus = "uploading" | "success" | "failed";

const MAX_LEN = 1000;

type CreateOption = {
  key: "event" | "poll" | "business" | "service";
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
};

const OPTIONS: CreateOption[] = [
  { key: "event", label: "Event", icon: "calendar-outline", color: "#7C3AED" },
  { key: "poll", label: "Poll", icon: "bar-chart-outline", color: "#D97706" },
  { key: "business", label: "Business", icon: "storefront-outline", color: "#0D9488" },
  { key: "service", label: "Service", icon: "construct-outline", color: "#F97316" },
];

// Business accounts only create Deals (coming soon) and Services.
const BUSINESS_OPTIONS: (CreateOption & { disabled?: boolean })[] = [
  { key: "business", label: "Deals", icon: "pricetag-outline", color: "#0D9488", disabled: true },
  { key: "service", label: "Service", icon: "construct-outline", color: "#F97316" },
];

/** Full-screen Create page — reference: preview/craete-option.html.
 * Post is composed + submitted here via the existing feed store/API.
 * Event/Poll/Business hand off to their existing, already-working flows
 * rather than re-implementing them. */
export default function CreatePostScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const navInset = useBottomNavInset();
  const { showToast } = useToast();
  const { openImageUploader } = useImageUploader();

  const currentUser = useUserStore((s) => s.user);
  // Role comes from the authenticated user's roles — a business-only account
  // (no resident/admin role) gets the reduced Create page.
  const { hasRole } = usePermissions();
  const isBusinessOnly =
    hasRole(UserRole.BUSINESS) &&
    !hasRole([UserRole.RESIDENT, UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  const options = isBusinessOnly ? BUSINESS_OPTIONS : OPTIONS;
  const societyId = useUserStore((s) => (s.user as any)?.societyId);
  const societyName = useSocietyStore((s) => s.selectedSociety?.name);
  const createFeed = useFeedsStore((s) => s.createFeed);
  const addFeedOptimistically = useFeedsStore((s) => s.addFeedOptimistically);

  const [text, setText] = useState("");
  const [lengthError, setLengthError] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const [image, setImage] = useState<{ localUri: string; status: ImgStatus; url?: string } | null>(null);

  // One universal flow: source sheet → crop (1:1 / 4:3 / 16:9) → preview →
  // "Upload Image". Permissions, validation, compression and the backend
  // upload all happen inside it, so this screen only receives the final URL.
  const runUpload = useCallback(async (localUri: string) => {
    setImage({ localUri, status: "uploading" });
    try {
      const url = await uploadToBackend(localUri);
      setImage({ localUri, status: "success", url });
    } catch {
      setImage({ localUri, status: "failed" });
    }
  }, []);

  const handleAddPhoto = useCallback(async () => {
    const res = await openImageUploader({
      title: "Add Photo",
      aspectRatios: ["1:1", "4:3", "16:9"],
      defaultAspectRatio: "4:3",
      quality: 0.85,
    });
    if (!res || !("uri" in res)) return; // cancelled / denied — already handled
    setImage({ localUri: res.uri, status: res.url ? "success" : "failed", url: res.url });
  }, [openImageUploader]);

  const handleRemoveImage = useCallback(() => setImage(null), []);
  const handleRetryImage = useCallback(() => {
    if (image) runUpload(image.localUri);
  }, [image, runUpload]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home");
  }, []);

  // Create is a tab screen, not a stacked one: it is neither popped nor
  // unmounted when Home takes focus, so the success modal has to be closed
  // here or it would stay on top of Home. Tabs switch with navigate — dismissTo
  // (POP_TO) is a silent no-op on a tab navigator.
  const goHome = useCallback(() => {
    setSuccessVisible(false);
    leaveCompletedTabFlow(router, "/(tabs)/home");
  }, []);

  const handleSelectOption = useCallback(
    (key: CreateOption["key"]) => {
      if (key === "event") {
        router.push("/(shared)/create-event");
        return;
      }
      if (key === "poll") {
        // Direct push, like event/service — going through openWithForm()
        // briefly opens the globally-mounted CreatePostModal only to close
        // it again in the same tick (it redirects, no poll UI renders
        // inside it). On iOS the Modal's native dismiss animation can still
        // be in flight when create-poll mounts underneath, leaving a
        // residual touch-capturing overlay that blocks the whole screen.
        router.push("/(shared)/create-poll");
        return;
      }
      if (key === "service") {
        router.push("/(shared)/create-service");
        return;
      }
      router.push("/onboarding/business");
    },
    [],
  );

  const handlePost = useCallback(async () => {
    Keyboard.dismiss();
    const content = text.trim();
    if (!content || submitting || image?.status === "uploading" || content.length > MAX_LEN) return;
    setSubmitting(true);
    try {
      const societyIdStr =
        typeof societyId === "object" && societyId !== null ? societyId._id : societyId;
      const towerName =
        typeof societyId === "object" && societyId !== null ? societyId.name : undefined;
      // Only a successful backend URL is ever sent — never the local file:// URI.
      const images = image?.status === "success" && image.url ? [image.url] : [];

      addFeedOptimistically({
        _id: `temp-${Date.now()}`,
        type: "post",
        content,
        images,
        user: currentUser
          ? {
              _id: currentUser._id,
              fullName: currentUser.fullName,
              profilePhotoUrl: currentUser.profilePhotoUrl,
              flatNo: currentUser.flatNo,
            }
          : undefined,
        society: societyIdStr,
        flatNo: currentUser?.flatNo,
        towerName,
        likes: [],
        comments: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await createFeed({
        type: "post",
        content,
        images,
        user: currentUser?._id,
        society: societyIdStr,
        flatNo: currentUser?.flatNo,
        towerName,
      } as any);

      setText("");
      setLengthError(false);
      setImage(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSuccessVisible(true);
    } catch (err: any) {
      showToast(err?.message || "Failed to create post. Please try again.", "error");
    } finally {
      setSubmitting(false);
    }
  }, [text, submitting, image, currentUser, societyId, createFeed, addFeedOptimistically, goBack, showToast]);

  return (
    <View style={[styles.root, { backgroundColor: t.colors.white, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: t.colors.surface, borderBottomColor: t.colors.border }]}>
        <Pressable onPress={goBack} hitSlop={12} style={styles.headerBtn}>
          <Ionicons name="arrow-back" size={22} color={t.colors.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: t.colors.textPrimary }]}>{isBusinessOnly ? "Create" : "Create Post"}</Text>
        <View style={styles.headerBtn} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 + navInset }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {!isBusinessOnly && (
            <>
          <View style={[styles.userRow, { backgroundColor: t.colors.surface }]}>
            {currentUser?.profilePhotoUrl ? (
              <Image source={{ uri: currentUser.profilePhotoUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: t.colors.brandWeak }]}>
                <Text style={{ color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }}>
                  {(currentUser?.fullName || "U").slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.userName, { color: t.colors.textPrimary }]}>
                {currentUser?.fullName || "Resident"}
              </Text>
              <View style={styles.locationRow}>
                <Ionicons name="location-outline" size={12} color={t.colors.textSecondary} />
                <Text style={[styles.locationText, { color: t.colors.textSecondary }]} numberOfLines={1}>
                  {[currentUser?.flatNo, societyName].filter(Boolean).join(", ") || "Society not set"}
                </Text>
                <Text style={{ color: t.colors.textSecondary }}>•</Text>
                <Ionicons name="globe-outline" size={12} color={t.colors.textSecondary} />
              </View>
            </View>
          </View>

          <View style={{ padding: 16 }}>
            <View
              style={[
                styles.composer,
                {
                  borderColor: lengthError
                    ? t.colors.error
                    : composerFocused
                      ? t.colors.primary
                      : t.colors.border,
                },
              ]}
            >
              <TextInput
                value={text}
                onFocus={() => setComposerFocused(true)}
                onBlur={() => setComposerFocused(false)}
                onChangeText={(v) => {
                  const overLimit = v.length > MAX_LEN;
                  if (overLimit && !lengthError) {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }
                  setLengthError(overLimit);
                  setText(v.slice(0, MAX_LEN));
                }}
                placeholder="What's on your mind, neighbours?"
                placeholderTextColor={t.colors.textSecondary}
                multiline
                style={[styles.textArea, { color: t.colors.textPrimary }]}
              />
              {lengthError && (
                <Text style={{ color: t.colors.error, fontSize: 12, letterSpacing: 0.25, marginTop: 4 }}>
                  You can't add more than 1000 characters in a post.
                </Text>
              )}

              {image && (
                <View style={[styles.imagePreview, { borderColor: t.colors.border }]}>
                  <Image source={{ uri: image.localUri }} style={styles.imagePreviewImg} />
                  {image.status === "uploading" && (
                    <View style={styles.imageOverlay}>
                      <ActivityIndicator color="#fff" />
                    </View>
                  )}
                  {image.status === "failed" && (
                    <TouchableOpacity style={styles.imageOverlay} onPress={handleRetryImage}>
                      <Ionicons name="refresh" size={20} color="#fff" />
                      <Text style={styles.retryText}>Retry upload</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.removeImageBtn} onPress={handleRemoveImage}>
                    <Ionicons name="close-circle" size={22} color="#fff" />
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.composerFooter}>
                <View style={styles.composerActions}>
                  {/* Single entry point — the sheet asks Camera vs Gallery. */}
                  <TouchableOpacity
                    onPress={handleAddPhoto}
                    accessibilityRole="button"
                    accessibilityLabel="Add photo"
                    style={[styles.chip, { borderColor: t.colors.border }]}
                  >
                    <Ionicons name="image-outline" size={16} color={t.colors.brand} />
                    <Text style={[styles.chipText, { color: t.colors.textSecondary }]}>Photo</Text>
                  </TouchableOpacity>
                </View>
                <Text style={[styles.counter, { color: t.colors.textSecondary }]}>
                  {text.length}/{MAX_LEN}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={handlePost}
              disabled={!text.trim() || submitting}
              style={[
                styles.postBtn,
                { backgroundColor: t.colors.brand, opacity: !text.trim() || submitting ? 0.5 : 1 },
              ]}
            >
              <Text style={styles.postBtnText}>{submitting ? "Posting…" : "Post"}</Text>
            </TouchableOpacity>
          </View>

            </>
          )}

          <View style={[styles.section, { backgroundColor: t.colors.surface }]}>
            <View style={styles.dividerRow}>
              <View style={[styles.divider, { backgroundColor: t.colors.border }]} />
              <Text style={[styles.sectionTitle, { color: "#1E3A8A" }]}>Do more</Text>
              <View style={[styles.divider, { backgroundColor: t.colors.border }]} />
            </View>

            <View style={styles.optionsGrid}>
              {options.map((opt) => {
                const disabled = !!(opt as { disabled?: boolean }).disabled;
                return (
                  <TouchableOpacity
                    key={opt.label}
                    onPress={disabled ? undefined : () => handleSelectOption(opt.key)}
                    disabled={disabled}
                    accessibilityState={{ disabled }}
                    style={[styles.optionItem, disabled && { opacity: 0.5 }]}
                  >
                    <View style={[styles.optionCircle, { backgroundColor: t.colors.surfaceAlt }]}>
                      <Ionicons name={opt.icon} size={24} color={opt.color} />
                    </View>
                    <Text
                      style={[
                        styles.optionLabel,
                        { color: t.colors.brand },
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                    {disabled && (
                      <Text style={{ color: t.colors.textSecondary, fontSize: 12, letterSpacing: 0.25, marginTop: 2 }}>
                        Coming Soon
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={{ padding: 16 }}>
            <View style={[styles.banner, { backgroundColor: t.colors.brandWeak, borderColor: t.colors.brand + "40" }]}>
              <Ionicons name="shield-checkmark" size={20} color={t.colors.brandDark} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.bannerTitle, { color: t.colors.brandDark }]}>
                  We keep Terrace positive and spam free.
                </Text>
                <Text style={[styles.bannerSubtitle, { color: t.colors.textSecondary }]}>
                  No harmful or disruptive content.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={t.colors.textSecondary} />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <SuccessModal
        visible={successVisible}
        onClose={goHome}
        title="Post Created Successfully!"
        subtitle="Your post is now live in your society feed."
        secondaryActionLabel="Back to Home"
        secondaryCountdownMs={3000}
        onSecondaryAction={goHome}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, letterSpacing: 0.25, lineHeight: 22.5, fontFamily: "Roboto_400Regular" },
  postBtn: { marginTop: 16, alignItems: "center", paddingVertical: 14, borderRadius: 12 },
  postBtnText: { color: "#fff", fontFamily: "Roboto_700Bold", fontSize: 18, letterSpacing: 0.25 },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  userName: { fontSize: 15, letterSpacing: 0.25, lineHeight: 22.5, fontFamily: "Roboto_400Regular" },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  locationText: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, flexShrink: 1 },
  composer: { borderWidth: 1, borderRadius: 16, padding: 16, minHeight: 220 },
  textArea: { flex: 1, fontFamily: "Roboto_400Regular", fontSize: 18, lineHeight: 27, letterSpacing: 0.25, textAlignVertical: "top" },
  imagePreview: {
    marginTop: 12,
    width: "100%",
    height: 180,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  imagePreviewImg: { width: "100%", height: "100%" },
  imageOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: "#fff", fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", marginTop: 4 },
  removeImageBtn: { position: "absolute", top: 8, right: 8 },
  composerFooter: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 12 },
  composerActions: { flexDirection: "row", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  counter: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25 },
  section: { paddingVertical: 20, paddingHorizontal: 16 },
  dividerRow: { flexDirection: "row", alignItems: "center", marginBottom: 20 },
  divider: { flex: 1, height: 1 },
  sectionTitle: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", paddingHorizontal: 12 },
  optionsGrid: { flexDirection: "row", justifyContent: "space-between" },
  optionItem: { flex: 1, alignItems: "center", gap: 6, marginBottom: 16 },
  optionCircle: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  optionLabel: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", textAlign: "center" },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, padding: 14 },
  bannerTitle: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  bannerSubtitle: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, marginTop: 2 },
});
