import { useBottomNavInset } from "@/hooks/useBottomNavInset";
import { verificationStatus } from "@/assets/enums/common.enum";
import Badge from "@/components/UI/Badge";
import { Card } from "@/components/UI/Card";
import CircularImage from "@/components/form/CircularImage";
import ActionButton from "@/components/inputs/ActionButton";
import ConfirmationModal from "@/components/modals/ConfirmationModal";
import VerificationGateModal from "@/components/common/VerificationGateModal";
import { useVerificationGate } from "@/hooks/useVerificationGate";
import { useVerificationStatus } from "@/hooks/useVerificationStatus";
import { sendDevelopmentTestPushToCurrentDevice } from "@/hooks/usePushNotifications";
import { usePermissions } from "@/hooks/usePermissions";
import { uploadToBackendKeyed } from "@/lib/backendUpload";
import { useAuthStore } from "@/store/useAuthStore";
import { useDealsStore } from "@/store/useDealsStore";
import { dealRoutes } from "@/lib/dealRoutes";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useRouter } from "@/lib/navigationGuard";
import { memo, useCallback, useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Static styles — defined once at module level, never recreated
const staticStyles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 32 },
  avatarRow: { alignItems: "center", gap: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 10 },
  identity: { alignItems: "center", marginTop: 8, alignSelf: "stretch" },
  name: { textAlign: "center" },
  cardMargin: {
    marginTop: 24,
    marginBottom: 0,
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  logoutBtn: { borderRadius: 16, paddingVertical: 12, marginBottom: 8, fontFamily: "Roboto_400Regular" },
  logoutSpacing: { marginTop: 20 },
  roleBadge: { paddingVertical: 4, paddingHorizontal: 10 },
  listRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 12 },
  listDivider: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 1,
    opacity: 0.4,
  },
  listIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  listLabel: { flex: 1, fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  cardPadding: { padding: 16 },
  quickLinksInner: {},
  infoRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 14 },
  infoIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  infoRowText: { flex: 1, paddingTop: 2 },
  infoLabel: { fontFamily: "Roboto_700Bold" },
  infoValue: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" ,lineHeight: 22, marginTop: 2 },
  infoDivider: { height: 1, marginLeft: 48, marginBottom: 14 },
  flexOne: { flex: 1 },
});

// Extracted outside the parent component so it has a stable identity across renders.
// Previously defined inside useMemo — that caused React to see a new component
// type on every theme change, forcing unmount/remount of all list rows.
const ListRow = memo(function ListRowCmp({
  label,
  icon,
  onPress,
  isLast,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  isLast?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={staticStyles.listRow}>
      <View
        style={[
          staticStyles.listIconWrap,
          { backgroundColor: t.colors.brandWeak },
        ]}
      >
        <Ionicons name={icon} size={20} color={t.colors.brand} />
      </View>
      <Text style={[staticStyles.listLabel, { color: t.colors.textPrimary }]}>
        {label}
      </Text>
      <Ionicons
        name="chevron-forward"
        size={20}
        color={t.colors.textSecondary}
      />
      {!isLast && (
        <View
          style={[
            staticStyles.listDivider,
            { backgroundColor: t.colors.border, left: 66, right: 12 },
          ]}
        />
      )}
    </Pressable>
  );
});

export default function ProfileScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const navInset = useBottomNavInset();
  // Narrow selectors to avoid full-store subscriptions
  const user = useUserStore((s) => s.user);
  const updateUser = useUserStore((s) => s.updateUser);
  const updateUserField = useUserStore((s) => s.updateUserField);
  const signOut = useAuthStore((s) => s.signOut);
  const { hasRole, hasAnyRole } = usePermissions();
  // Wholesale Deals rows: driven ONLY by GET /api/deals/me/flags (sticky-true, persisted per user), so a
  // loading state, a failed request or an empty cache can never hide a row the user once earned.
  const hasCreatedDeals = useDealsStore((s) => s.flags.hasCreatedDeals);
  const hasPlacedOrders = useDealsStore((s) => s.flags.hasPlacedOrders);

  // Only the two dynamic values belong in useMemo — static keys moved to staticStyles
  const dynamicStyles = useMemo(
    () =>
      StyleSheet.create({
        headerContainer: {
          paddingTop: Math.max(insets.top, 12) + 8,
          paddingBottom: 4,
          paddingHorizontal: 16,
          marginHorizontal: -16,
          marginTop: -16,
        },
      }),
    [
      t.colors.white,
      t.colors.lightBackground,
      t.colors.primary,
      insets.top,
    ],
  );

  // Local avatar preview state (updates instantly when selecting a new photo)
  const [avatarUri, setAvatarUri] = useState<string | undefined>(
    user?.profilePhotoUrl || undefined,
  );
  const [sendingTestPush, setSendingTestPush] = useState(false);
  const sendTestPush = useCallback(async () => {
    setSendingTestPush(true);
    try {
      await sendDevelopmentTestPushToCurrentDevice();
      Alert.alert("Test sent", "Check this device for the push notification.");
    } catch (error: any) {
      Alert.alert("Test push failed", error?.message || "Register notifications first.");
    } finally {
      setSendingTestPush(false);
    }
  }, []);
  const { requireVerified, gate, closeGate } = useVerificationGate();
  // Re-sync verification status whenever Profile is shown, and on pull-to-refresh,
  // so an admin approval appears without logout/login.
  const [profileRefreshing, setProfileRefreshing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      useUserStore.getState().refreshCurrentUser().catch(() => {});
    }, []),
  );
  const onProfileRefresh = useCallback(async () => {
    setProfileRefreshing(true);
    await useUserStore.getState().refreshCurrentUser().catch(() => {});
    setProfileRefreshing(false);
  }, []);
  const onChangeAvatar = useCallback(
    async (uri: string) => {
      setAvatarUri(uri); // immediate local preview of the cropped photo
      if (!user?._id) return;
      try {
        // POST /api/media/upload — S3 (purpose defaults to "profile-images").
        // The response's signed `url` expires; only the `key` is safe to store.
        const { key, url } = await uploadToBackendKeyed(uri);
        await updateUser({ profilePhotoUrl: key }, user._id);
        // Store the signed, displayable URL (not the raw S3 key) so every
        // consumer of the user store shows a usable image immediately; a
        // future fetch/reload re-signs the persisted key via
        // getUserWithSociety's isS3Key() handling.
        updateUserField("profilePhotoUrl", url);
        setAvatarUri(url);
      } catch {
        // Upload failed — do not persist anything invalid; keep showing the
        // last known-good photo instead of the (unusable) local preview.
        setAvatarUri(user.profilePhotoUrl || undefined);
      }
    },
    [updateUser, updateUserField, user?._id, user?.profilePhotoUrl],
  );

  // A real name (from the backend user row — set by a submitted resident
  // verification or the profile) always wins; role-based labels are only the
  // fallback when no name exists, so a pending/rejected guest-role user with a
  // submitted name never shows "Guest".
  const name = useMemo(() => {
    if (!user) return "";
    const real = user.fullName?.trim();
    if (real) return real;
    if (hasRole(UserRole.BUSINESS)) return "Business User";
    if (hasRole(UserRole.ADMIN)) return "Admin";
    if (hasRole(UserRole.RESIDENT)) return "Resident";
    if (hasRole(UserRole.GUEST)) return "Guest";
    return "User";
  }, [user?.fullName, hasRole]);

  // Trivial derivations — useMemo overhead exceeds savings, derive directly
  const phone = useMemo(() => {
    const raw = user?.phone || "";
    const digits = raw.replace(/\D/g, "");
    // "+91 98765 43210" for Indian numbers; anything else is shown as stored.
    if (digits.length >= 10) {
      const last10 = digits.slice(-10);
      const cc = digits.length > 10 ? `+${digits.slice(0, digits.length - 10)}` : "+91";
      return `${cc} ${last10.slice(0, 5)} ${last10.slice(5)}`;
    }
    return raw || "N/A";
  }, [user?.phone]);

  // Single source of truth: the backend's own isAddressVerified.status — same
  // field Home reads (see HomeScreen's userVerification). Role flags come from
  // useAuthStore, which is only refreshed on login/explicit setRoles() calls
  // and can lag behind this status, so it must not gate verification display.
  // Approved as a resident OR as a business (shared mapping with every gate).
  const { isVerifiedAccount: isUserVerified, businessPending } = useVerificationStatus();

  const verificationBadge = useMemo(() => {
    const status = user?.isAddressVerified?.status;
    if (isUserVerified) {
      return {
        label: "Verified",
        icon: "shield-checkmark-sharp" as const,
        color: '#15803D',
      };
    }
    if (status === verificationStatus.REJECTED) {
      return {
        label: "Rejected",
        icon: "close-circle-outline" as const,
        color: t.colors.error,
        iconBgColor: t.colors.error,
      };
    }
    if (status === verificationStatus.PENDING || businessPending) {
      return {
        label: "Pending",
        icon: "time-outline" as const,
        color: t.colors.warning,
        iconBgColor: t.colors.warning,
      };
    }
    return {
      label: "Not verified",
      icon: "alert-circle-outline" as const,
      color: t.colors.error,
      iconBgColor: t.colors.error,
    };
  }, [isUserVerified, businessPending, user?.isAddressVerified?.status, t.colors.warning, t.colors.error]);

  const onLogout = useCallback(() => {
    setLogoutConfirmVisible(true);
  }, []);

  const handleConfirmLogout = useCallback(() => {
    signOut();
    router.replace("/(auth)/login");
    setLogoutConfirmVisible(false);
  }, [signOut, router]);

  // Navigation callbacks to avoid recreating inline lambdas each render
  const goAdminDashboard = useCallback(() => {
    router.navigate("/profile/admin-dashboard");
  }, [router]);
  const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);

  const goEventDashboard = useCallback(() => {
    router.navigate("/profile/event-dashboard");
  }, [router]);
  const goMyReports = useCallback(() => {
    router.navigate("/profile/my-reports");
  }, [router]);
  const goMyProfiles = useCallback(() => {
    router.navigate("/profile/my-profiles");
  }, [router]);

  const goMyDeals = useCallback(() => {
    router.push(dealRoutes.myDeals);
  }, [router]);
  const goMyDealOrders = useCallback(() => {
    router.push(dealRoutes.myOrders);
  }, [router]);

  const menuItems = useMemo(() => {
    const items: {
      label: string;
      icon: keyof typeof Ionicons.glyphMap;
      onPress: () => void;
    }[] = [];
    if (hasAnyRole([UserRole.BUSINESS, UserRole.RESIDENT])) {
      items.push({
        label: "My Profiles",
        icon: "person-circle-outline",
        onPress: goMyProfiles,
      });
      items.push({
        label: "My Events",
        icon: "calendar-outline",
        onPress: goEventDashboard,
      });
    }
    if (hasCreatedDeals) {
      items.push({ label: "My Deals", icon: "pricetags-outline", onPress: goMyDeals });
    }
    if (hasPlacedOrders) {
      items.push({ label: "My Orders", icon: "receipt-outline", onPress: goMyDealOrders });
    }
    if (!hasRole(UserRole.GUEST)) {
      items.push({
        label: "My Reports",
        icon: "flag-outline",
        onPress: goMyReports,
      });
      
    }
    if (hasAnyRole([UserRole.ADMIN, UserRole.SUPER_ADMIN])) {
      items.push({
        label: "Admin Dashboard",
        icon: "shield-checkmark-outline",
        onPress: goAdminDashboard,
      });
    }
    return items;
  }, [
    hasAnyRole,
    hasRole,
    goMyReports,
    goMyProfiles,
    goEventDashboard,
    goAdminDashboard,
    hasCreatedDeals,
    hasPlacedOrders,
    goMyDeals,
    goMyDealOrders,
  ]);

  return (
    <>
      <ScrollView
        // style={{ backgroundColor: t.colors.white }}
        contentContainerStyle={[staticStyles.scrollContent, { paddingBottom: 32 + navInset }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={profileRefreshing} onRefresh={onProfileRefresh} />}
      >
        {/* Avatar + identity header */}
        <View style={dynamicStyles.headerContainer}>
          <View style={staticStyles.avatarRow}>
            <CircularImage
              uri={avatarUri ?? user?.profilePhotoUrl ?? undefined}
              name={name}
              avatarUserId={user?._id ?? "me"}
              mode="edit"
              onChange={onChangeAvatar}
              onBeforeOpen={() => requireVerified("action")}
              size={104}
              loading={false}
            />
            <View style={staticStyles.identity}>
              <Text
                style={[{ ...t.typography.h1, color: t.colors.textPrimary }, staticStyles.name]}
                numberOfLines={1}
              >
                {name}
              </Text>
              {phone ? (
                <Text style={{ color: t.colors.textSecondary, marginTop: 4, fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_400Regular", textAlign: "center" }}>
                  {phone}
                </Text>
              ) : null}
              {!hasRole(UserRole.GUEST) && (
                <View style={staticStyles.nameRow}>
                  <Badge
                    size="sm"
                    {...verificationBadge}
                    bgColor={t.colors.brandWeak}
                    textColor={t.colors.brandDark}
                    iconColor={t.colors.brandDark}
                    iconBgColor="transparent"
                    style={staticStyles.roleBadge}
                  />
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Quick links card */}
        {menuItems.length > 0 && (
          <Card style={[staticStyles.cardMargin, { borderColor: t.colors.border }]}>
            <View style={staticStyles.quickLinksInner}>
              {menuItems.map((item, index) => (
                <ListRow
                  key={item.label}
                  label={item.label}
                  icon={item.icon}
                  onPress={item.onPress}
                  isLast={index === menuItems.length - 1}
                />
              ))}
            </View>
          </Card>
        )}

        {/* {__DEV__ && (
          <ActionButton
            title={sendingTestPush ? "Sending test push..." : "Send test push"}
            onPress={sendTestPush}
            variant="secondary"
            size="lg"
            leftIconName="notifications-outline"
            containerStyle={[staticStyles.logoutBtn, { marginTop: 16 }]}
            fullWidth
            disabled={sendingTestPush}
          />
        )} */}

        {/* Logout */}
        <ActionButton
          title="Log out"
          onPress={onLogout}
          variant="primary"
          size="lg"
          leftIconName="log-out-outline"
          containerStyle={[staticStyles.logoutBtn, staticStyles.logoutSpacing, 
            {
              // backgroundColor: t.colors.brand,
              // color: "#fff??" 
            }
          ]}
          fullWidth
        />

      </ScrollView>

      <ConfirmationModal
        visible={logoutConfirmVisible}
        onClose={() => setLogoutConfirmVisible(false)}
        onConfirm={handleConfirmLogout}
        title="Logout"
        message="Are you sure to logout?"
        confirmText="Logout"
        cancelText="Cancel"
        isDangerous={false}
      />

      <VerificationGateModal visible={gate.visible} mode={gate.mode} onClose={closeGate} />
    </>
  );
}
