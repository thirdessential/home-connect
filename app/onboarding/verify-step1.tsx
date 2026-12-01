import VerificationRouteGuard from "@/components/verification/VerificationRouteGuard";
import { TERRACE_COLORS } from "@/assets/constants/auth.constant";
import TerraceHeader from "@/components/auth/TerraceHeader";
import ActionButton from "@/components/inputs/ActionButton";
import TerraceSelectField from "@/components/inputs/TerraceSelectField";
import TerraceTextField from "@/components/inputs/TerraceTextField";
import TerraceStepper from "@/components/onboarding/TerraceStepper";
import { useImageUploader } from "@/components/image-upload";
import { useToast } from "@/components/common/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { UserRole } from "@/types/roles";
import { findFlat, findTower, getTowerFlats, isRawId, pickDefaultFlat, resolveEditSelection, toFlatOptions, toTowerOptions } from "@/lib/towerFlats";
import { buildImageUrl } from "@/lib/imageUtils";
import { Image } from "expo-image";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUserStore } from "@/store/useUserStore";
import { getHeight, getWidth } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const STEPS = ["Basic Details", "Verification", "Review"];

function VerifyStep1Screen() {
  const { role, mode } = useLocalSearchParams<{ role?: string; mode?: string }>();
  const isEdit = mode === "edit";
  const towerList = useSocietyStore((s) => s.towerList);
  const user = useUserStore((s) => s.user);
  const { showToast } = useToast();
  const { hasRole } = usePermissions();
  // Only a Super Admin may re-pick tower/flat here (the backend enforces it too); residents keep them read-only.
  const canEditUnit = isEdit && hasRole(UserRole.SUPER_ADMIN);
  // Edit mode lists the towers of the user's OWN society (from the user record). The persisted society-store
  // list is whatever society was last browsed — empty or another society — so a saved tower never resolved
  // and its raw id was shown.
  const ownTowers = useMemo(() => {
    const soc = user?.societyId;
    return soc && typeof soc === "object" && Array.isArray(soc.towers) ? soc.towers : [];
  }, [user?.societyId]);
  const towers = isEdit && ownTowers.length ? ownTowers : towerList;
  const updateResidentProfile = useUserStore((s) => s.updateResidentProfile);
  const { openImageUploader } = useImageUploader();
  const [newDocUrl, setNewDocUrl] = useState<string | undefined>();
  const [docBusy, setDocBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const fieldY = useRef<Record<string, number>>({});
  const track = (k: string) => ({ onLayout: (e: any) => { fieldY.current[k] = e.nativeEvent.layout.y; } });

  // Edit mode (from My Profiles → Edit Your Resident Account) prefills from
  // the current user; create mode starts empty as before.
  const [fullName, setFullName] = useState(isEdit ? user?.fullName ?? "" : "");
  const [email, setEmail] = useState(isEdit ? user?.email ?? "" : "");
  // Existing valid selections are kept; for a Super Admin with none, "Tower A" / "001" are looked up in the real towers.
  const [initialUnit] = useState(() =>
    isEdit
      ? resolveEditSelection(towers, user?.tower, user?.flatNo, canEditUnit)
      : { towerId: null as string | null, flatNo: null as string | null },
  );
  const [towerId, setTowerId] = useState<string | null>(initialUnit.towerId);
  const [flatNo, setFlatNo] = useState<string | null>(initialUnit.flatNo);
  const [errors, setErrors] = useState<{ fullName?: string; email?: string; tower?: boolean; flatNo?: boolean }>({});

  const towerOptions = useMemo(() => toTowerOptions(towers), [towers]);

  // Flats come from the selected tower's backend configuration. A tower with no
  // configured flats (legacy society) keeps the free-text input as before.
  const towerFlats = useMemo(
    () => getTowerFlats(towers.find((t) => t._id === towerId)),
    [towers, towerId],
  );
  const flatOptions = useMemo(() => toFlatOptions(towerFlats), [towerFlats]);

  const replaceDocument = useCallback(async () => {
    setDocBusy(true);
    try {
      const res = await openImageUploader({
        title: "Residence Proof",
        skipCrop: true, // verification document — never cropped
        quality: 0.85,
      });
      if (res && "uri" in res && res.url) setNewDocUrl(res.url);
    } finally {
      setDocBusy(false);
    }
  }, [openImageUploader]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, []);

  const handleContinue = useCallback(async () => {
    const nextErrors: typeof errors = {};
    if (!fullName.trim()) nextErrors.fullName = "Full name is required";
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address";
    }
    if ((!isEdit || canEditUnit) && !towerId) nextErrors.tower = true;
    if ((!isEdit || canEditUnit) && !flatNo) nextErrors.flatNo = true;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      // Scroll to the first invalid field (visual order).
      const first = (["fullName", "email", "tower", "flatNo"] as const).find((k) => nextErrors[k]);
      if (first) scrollRef.current?.scrollTo({ y: Math.max(0, (fieldY.current[first] ?? 0) - 16), animated: true });
      return;
    }

    if (isEdit) {
      // Existing resident: update details via the same updateUser call the
      // previous manage sheet used; no new verification submission.
      if (!user?._id || saving) return;
      setSaving(true);
      try {
        const pickedTower = canEditUnit ? towers.find((t) => t._id === towerId) : undefined;
        await updateResidentProfile({
          full_name: fullName.trim(),
          email: email.trim() || undefined,
          document_url: newDocUrl,
          ...(pickedTower && flatNo ? { tower: pickedTower.name, flat_no: flatNo } : {}),
        });
        showToast("Resident details updated", "success");
        if (router.canGoBack()) router.back();
      } catch (e) {
        console.error("[VerifyStep1] Resident update failed:", e);
        showToast((e as { message?: string } | null)?.message || "Couldn't save your changes. Please try again.", "error");
      } finally {
        setSaving(false);
      }
      return;
    }

    router.push({
      pathname: "/onboarding/verify-step2",
      params: {
        role: role ?? "resident",
        fullName: fullName.trim(),
        email: email.trim(),
        towerId: towerId ?? "",
        flatNo: flatNo ?? "",
      },
    });
  }, [fullName, email, towerId, flatNo, role, isEdit, canEditUnit, towers, user?._id, saving, updateResidentProfile, newDocUrl, showToast]);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <TerraceHeader compact onBack={goBack} />

        {isEdit ? null : <TerraceStepper steps={STEPS} currentStep={1} />}

        <Text style={styles.title}>Let&apos;s start with some basics</Text>
        <Text style={styles.subtitle}>Add a few details about yourself.</Text>

        <View {...track("fullName")}>
        <TerraceTextField
          label="Full Name"
          placeholder="Enter your full name"
          leftIcon="person-outline"
          value={fullName}
          onChangeText={(v) => {
            setFullName(v);
            setErrors((e) => ({ ...e, fullName: undefined }));
          }}
          error={errors.fullName}
        />
        </View>

        <View {...track("email")}>
        <TerraceTextField
          label="Email Address"
          optionalLabel
          placeholder="Enter your email address"
          leftIcon="mail-outline"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setErrors((e) => ({ ...e, email: undefined }));
          }}
          error={errors.email}
          helperText={!errors.email ? "Used for important updates and notifications." : undefined}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        </View>

        {isEdit && !canEditUnit ? (
          <>
            <TerraceTextField
              label="Tower / Block"
              leftIcon="lock-closed-outline"
              value={findTower(towers, user?.tower)?.name ?? (isRawId(user?.tower) ? "" : user?.tower ?? "")}
              editable={false}
            />
            <TerraceTextField
              label="Flat / Unit Number"
              leftIcon="lock-closed-outline"
              value={flatNo ?? ""}
              editable={false}
            />
          </>
        ) : (
          <>
            <View {...track("tower")}>
              <TerraceSelectField
                label="Tower / Block"
                placeholder="Select tower"
                leftIcon="business-outline"
                options={towerOptions}
                selectedId={towerId}
                onChange={(id) => {
                  setTowerId(id);
                  if (id !== towerId) {
                    // Super Admin edit: keep the flat if the new tower has it, else fall back to "001" (if any).
                    const flats = getTowerFlats(towers.find((t) => t._id === id));
                    setFlatNo(canEditUnit ? (findFlat(flats, flatNo) ?? pickDefaultFlat(flats) ?? null) : null);
                  }
                  setErrors((e) => ({ ...e, tower: false }));
                }}
                modalTitle="Select tower / block"
                error={errors.tower}
              />
              {errors.tower ? <Text style={styles.fieldErr}>Select your tower / block</Text> : null}
              {towerOptions.length === 0 ? (
                <Text style={styles.fieldErr}>No towers are available for your society yet. Please contact your society admin.</Text>
              ) : null}
            </View>
            <View {...track("flatNo")}>
              {towerId && flatOptions.length > 0 ? (
                <>
                  <TerraceSelectField
                    label="Flat / Unit Number"
                    placeholder="Select flat"
                    leftIcon="home-outline"
                    options={flatOptions}
                    selectedId={flatNo}
                    onChange={(id) => {
                      setFlatNo(id);
                      setErrors((e) => ({ ...e, flatNo: false }));
                    }}
                    modalTitle={`Select flat (${flatOptions.length})`}
                    searchable
                    searchPlaceholder="Search flat number (e.g. 205)"
                    emptyText="No flats found"
                    error={errors.flatNo}
                  />
                  {errors.flatNo ? <Text style={styles.fieldErr}>Select your flat</Text> : null}
                </>
              ) : (
              <TerraceTextField
                label="Flat / Unit Number"
                placeholder={towerId ? "Enter flat number, e.g. 101" : "Select a tower first"}
                leftIcon="home-outline"
                value={flatNo ?? ""}
                onChangeText={(v) => {
                  setFlatNo(v.replace(/[^0-9]/g, ""));
                  setErrors((e) => ({ ...e, flatNo: false }));
                }}
                error={errors.flatNo ? "Flat number is required" : undefined}
                keyboardType="numeric"
                editable={!!towerId}
              />
              )}
            </View>
          </>
        )}

        {isEdit ? (
          <View style={styles.docBlock}>
            <Text style={styles.docTitle}>Upload Document</Text>
            {newDocUrl || user?.residentVerification?.documentUrl ? (
              <View style={styles.docFrame}>
                <Image
                  source={{ uri: buildImageUrl(newDocUrl || user?.residentVerification?.documentUrl) }}
                  style={styles.docImage}
                  contentFit="contain"
                />
              </View>
            ) : null}
            {newDocUrl ? <Text style={styles.docHint}>New document selected — it is saved with your changes.</Text> : null}
            <ActionButton
              title={newDocUrl ? "Change document" : "Replace document"}
              onPress={replaceDocument}
              variant="secondary"
              size="lg"
              fullWidth
              disabled={docBusy}
            />
          </View>
        ) : null}

        <Text style={[styles.helperNote, isEdit && styles.helperNoteEdit]}>
          This helps us verify you as a resident of this society.
        </Text>

        <ActionButton
          title={isEdit ? "Save Changes" : "Continue"}
          onPress={handleContinue}
          disabled={saving || docBusy}
          loading={saving}
          variant="primary"
          size="lg"
          fullWidth
          rightIcon={<Ionicons name="arrow-forward" size={getWidth(18)} color="#fff" />}
          containerStyle={styles.continueBtn}
        />

        <Text style={styles.footerText}>We only use this information for verification.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fieldErr: { marginTop: -getHeight(10), marginBottom: getHeight(14), fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, color: "#DC2626" },
  safe: { flex: 1, backgroundColor: TERRACE_COLORS.screenBg },
  scroll: {
    paddingHorizontal: getWidth(24),
    paddingTop: getHeight(12),
    paddingBottom: getHeight(24),
  },
  title: {
    fontSize: 18, letterSpacing: 0.25,
    fontFamily: "Roboto_700Bold",
    color: TERRACE_COLORS.textDark,
    textAlign: "center",
    marginTop: getHeight(24),
  },
  subtitle: {
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
    textAlign: "center",
    marginTop: getHeight(6),
    marginBottom: getHeight(24),
  },
  helperNote: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
    marginTop: -getHeight(6),
    marginBottom: getHeight(20),
  },
  docBlock: { marginBottom: getHeight(8) },
  docTitle: { fontFamily: "Roboto_700Bold", fontSize: 15, letterSpacing: 0.25, color: TERRACE_COLORS.textDark, marginBottom: getHeight(8) },
  docFrame: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: getWidth(14),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    overflow: "hidden",
    marginBottom: getHeight(12),
  },
  docImage: { width: "100%", height: "100%" },
  docHint: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, color: TERRACE_COLORS.textMuted, marginBottom: getHeight(10) },
  helperNoteEdit: { marginTop: getHeight(8) },
  continueBtn: {
    borderRadius: getWidth(14),
    paddingVertical: getHeight(15),
  },
  footerText: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
    textAlign: "center",
    marginTop: getHeight(14),
  },
});

export default function VerifyStep1ScreenGuarded() {
  return (
    <VerificationRouteGuard>
      <VerifyStep1Screen />
    </VerificationRouteGuard>
  );
}
