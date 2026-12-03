import { useBottomNavInset } from "@/hooks/useBottomNavInset";
import { dealRoutes } from "@/lib/dealRoutes";
import { useToast } from "@/components/common/Toast";
import { useImageUploader } from "@/components/image-upload";
import SuccessModal from "@/components/UI/SuccessModal";
import FormSheetModal from "@/components/modals/FormSheetModal";
import { uploadToBackend } from "@/lib/backendUpload";
import { leaveCompletedTabFlow } from "@/lib/completedFlowNavigation";
import { useFeedsStore } from "@/store/useFeedsStore";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { usePermissions } from "@/hooks/usePermissions";
import { useVerificationStatus } from "@/hooks/useVerificationStatus";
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

// Client cap shown in the composer (the backend allows up to 1000).
const MAX_LEN = 800;

type CreateOption = {
  key: "wholesale" | "event" | "poll" | "business" | "service";
  label: string;
  /** Not available yet: rendered with a "Coming Soon" badge and not pressable. */
  comingSoon?: boolean;
};

const WHOLESALE_OPTION: CreateOption = {
  key: "wholesale",
  label: "Propose a wholesale deal",
};

// Temporary copy — replace with the final Community Guidelines content.
const GUIDELINES: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }[] = [
  {
    icon: "heart-outline",
    title: "Be respectful",
    body: "Treat every neighbour with courtesy. Disagree politely, and avoid insults, harassment or personal attacks.",
  },
  {
    icon: "ban-outline",
    title: "No spam",
    body: "Don't post repeated, irrelevant or promotional content, and don't share unverified links or chain messages.",
  },
  {
    icon: "happy-outline",
    title: "Keep it positive",
    body: "Share helpful, relevant updates that make our community a better place to live. Report anything that breaks these rules.",
  },
];

const OPTIONS: CreateOption[] = [
  WHOLESALE_OPTION,
  { key: "event", label: "Propose an event" },
  { key: "business", label: "List a business" },
  { key: "poll", label: "Create a poll" },
  { key: "service", label: "List a service" },
];

// Business accounts only create Deals and Services.
const BUSINESS_OPTIONS: CreateOption[] = [
  WHOLESALE_OPTION,
  { key: "service", label: "List a service" },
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
  // A verified business account (role granted on approval, or approved status)
  // must not be offered "List a business" again; the wizard and the backend
  // reject a duplicate too. Pending/rejected/none keep the option.
  const { businessApproved } = useVerificationStatus();
  const hasBusinessAccount = hasRole(UserRole.BUSINESS) || businessApproved;
  const options = isBusinessOnly
    ? BUSINESS_OPTIONS
    : OPTIONS.filter((o) => !(o.key === "business" && hasBusinessAccount));
  const societyId = useUserStore((s) => (s.user as any)?.societyId);
  const societyName = useSocietyStore((s) => s.selectedSociety?.name);
  const createFeed = useFeedsStore((s) => s.createFeed);
  const addFeedOptimistically = useFeedsStore((s) => s.addFeedOptimistically);

  const [text, setText] = useState("");
  const [lengthError, setLengthError] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const [guidelinesVisible, setGuidelinesVisible] = useState(false);
  const closeGuidelines = useCallback(() => setGuidelinesVisible(false), []);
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
      if (key === "wholesale") {
        router.push(dealRoutes.create);
        return;
      }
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
                <Ionicons name="location-outline" size={13} color={t.colors.textSecondary} />
                <Text style={[styles.locationText, { color: t.colors.textSecondary }]} numberOfLines={1}>
                  {[currentUser?.flatNo, societyName].filter(Boolean).join(" - ") || "Society not set"}
                </Text>
                <Ionicons name="globe" size={13} color={t.colors.textSecondary} style={styles.globeIcon} />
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
                scrollEnabled
                style={[styles.textArea, { color: t.colors.textPrimary }]}
              />
              {lengthError && (
                <Text style={{ color: t.colors.error, fontSize: 12, letterSpacing: 0.25, marginTop: 4 }}>
                  {`You can't add more than ${MAX_LEN} characters in a post.`}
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
                    style={[styles.chip, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}
                  >
                    <Ionicons name="image-outline" size={16} color={t.colors.brand} />
                    <Text style={[styles.chipText, { color: t.colors.textPrimary }]}>Photo</Text>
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
                { backgroundColor: t.colors.brand, opacity: !text.trim() || submitting ? 0.8 : 1 },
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

            <View style={styles.optionsList}>
              {options.map((opt) => {
                const disabled = !!opt.comingSoon;
                const rowStyle = [
                  styles.optionRow,
                  { backgroundColor: t.colors.brandWeak, borderColor: t.colors.brand + "55" },
                ];
                const content = (
                  <>
                    <View style={[styles.optionLabelWrap, disabled && styles.optionDimmed]}>
                      <Text style={[styles.optionLabel, { color: t.colors.brandDark }]} numberOfLines={1}>
                        {opt.label}
                      </Text>
                    </View>
                    {disabled && (
                      <View style={[styles.comingSoonBadge, { backgroundColor: t.colors.surface, borderColor: t.colors.border }]}>
                        <Text style={[styles.comingSoonText, { color: t.colors.textSecondary }]}>Coming Soon</Text>
                      </View>
                    )}
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={t.colors.textPrimary}
                      style={disabled ? styles.optionDimmed : undefined}
                    />
                  </>
                );
                // Coming-soon rows are plain Views: not focusable, not pressable.
                return disabled ? (
                  <View
                    key={opt.key}
                    style={rowStyle}
                    accessible
                    accessibilityLabel={`${opt.label}, coming soon`}
                    accessibilityState={{ disabled: true }}
                  >
                    {content}
                  </View>
                ) : (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => handleSelectOption(opt.key)}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    activeOpacity={0.7}
                    style={rowStyle}
                  >
                    {content}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.bannerWrap}>
            <TouchableOpacity
              style={styles.banner}
              onPress={() => setGuidelinesVisible(true)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Open Community Guidelines"
            >
              <Ionicons name="shield-checkmark" size={24} color={t.colors.brand} />
              <Text style={[styles.bannerTitle, { color: t.colors.brandDark }]}>
                Keep Terrace positive and spam free.
              </Text>
              <Ionicons name="chevron-forward" size={18} color={t.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <FormSheetModal
        visible={guidelinesVisible}
        onClose={closeGuidelines}
        title="Community Guidelines"
        compactHeader
        showHandle
        contentContainerStyle={{ paddingBottom: 8 }}
      >
        <Text style={[styles.guidelineIntro, { color: t.colors.textSecondary }]}>
          Help us keep Terrace a safe, friendly and useful space for everyone.
        </Text>
        {GUIDELINES.map((g) => (
          <View key={g.title} style={styles.guidelineRow}>
            <View style={[styles.guidelineIcon, { backgroundColor: t.colors.brandWeak }]}>
              <Ionicons name={g.icon} size={18} color={t.colors.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.guidelineTitle, { color: t.colors.textPrimary }]}>{g.title}</Text>
              <Text style={[styles.guidelineBody, { color: t.colors.textSecondary }]}>{g.body}</Text>
            </View>
          </View>
        ))}
      </FormSheetModal>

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
  headerTitle: { fontSize: 14, letterSpacing: 0.25, lineHeight: 21, fontFamily: "Roboto_400Regular" },
  postBtn: { marginTop: 16, alignItems: "center", paddingVertical: 14, borderRadius: 16 },
  postBtnText: { color: "#fff", fontFamily: "Roboto_700Bold", fontSize: 17, letterSpacing: 0.25 },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  userName: { fontSize: 16, letterSpacing: 0.25, lineHeight: 24, fontFamily: "Roboto_400Regular" },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  locationText: { fontFamily: "Roboto_400Regular", fontSize: 13, letterSpacing: 0.25, flexShrink: 1 },
  globeIcon: { marginLeft: 24 },
  composer: { borderWidth: 1, borderRadius: 20, padding: 16, minHeight: 200 },
  // Fixed height (= the previous default text area inside the 200 composer): a
  // multiline TextInput otherwise auto-grows with its content and stretches the
  // composer. Overflow scrolls inside the input, keeping Photo/counter in place.
  textArea: { height: 120, fontFamily: "Roboto_400Regular", fontSize: 17, lineHeight: 24, letterSpacing: 0.25, textAlignVertical: "top" },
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
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: { fontSize: 14, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  counter: { fontFamily: "Roboto_400Regular", fontSize: 13, letterSpacing: 0.25 },
  section: { paddingVertical: 20, paddingHorizontal: 16 },
  dividerRow: { flexDirection: "row", alignItems: "center", marginBottom: 20 },
  divider: { flex: 1, height: 1 },
  sectionTitle: { fontSize: 16, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", paddingHorizontal: 12 },
  optionsList: { gap: 10 },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  optionLabelWrap: { flex: 1 },
  optionDimmed: { opacity: 0.55 },
  optionLabel: { fontSize: 15, lineHeight: 22, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  comingSoonBadge: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginHorizontal: 8 },
  comingSoonText: { fontSize: 10, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  bannerWrap: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16 },
  banner: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
  guidelineIntro: { fontSize: 14, lineHeight: 20, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", marginBottom: 14 },
  guidelineRow: { flexDirection: "row", gap: 12, marginBottom: 14 },
  guidelineIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  guidelineTitle: { fontSize: 15, lineHeight: 22, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  guidelineBody: { fontSize: 13, lineHeight: 19, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", marginTop: 2 },
  bannerTitle: { flex: 1, fontSize: 14, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
});
