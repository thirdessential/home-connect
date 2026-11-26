import { COMMON_CONSTANTS } from "@/assets/constants/common.constant";
import { verificationStatus } from "@/assets/enums/common.enum";
import GlobalBottomNavigation from "@/components/UI/GlobalBottomNavigation";
import FormSheetModal from "@/components/modals/FormSheetModal";
import { useVerificationStatus } from "@/hooks/useVerificationStatus";
import VerificationGateModal from "@/components/common/VerificationGateModal";
import { useCreatePostModal } from "@/hooks/useCreatePostModal";
import { usePermissions } from "@/hooks/usePermissions";
import { useUiStore } from "@/store/useUiStore";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import { Tabs, router, useSegments } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Keyboard, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Custom tab bar with equal spacing */
function CustomTabBar({ state }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const modalOpen = useUiStore((s) => s.createPostModal.visible);
  const { close } = useCreatePostModal();
  const BTN_SIZE = 56;
  // Only subscribe to needed user fields
  const userStatus = useUserStore(
    (state) => state.user?.isAddressVerified?.status,
  );
  // Hide the bar while the keyboard is open so it never floats above it.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [unverifiedModalVisible, setUnverifiedModalVisible] = useState(false);
  const [guestGateVisible, setGuestGateVisible] = useState(false);
  const { isUserAllowed, hasRole } = usePermissions();
  const isGuestUser = hasRole(UserRole.GUEST);

  // Memoize role checks and colors
  const { isVerifiedAccount } = useVerificationStatus();
  const isPending = useMemo(
    () => !isVerifiedAccount && userStatus === verificationStatus.PENDING,
    [userStatus, isVerifiedAccount],
  );
  const isRejected = useMemo(
    () => !isVerifiedAccount && userStatus === verificationStatus.REJECTED,
    [userStatus, isVerifiedAccount],
  );

  // Memoize tab labels
  const tabLabels = useMemo(
    () => [
      COMMON_CONSTANTS.HOME,
      COMMON_CONSTANTS.BUSINESS,
      COMMON_CONSTANTS.DIRECTORY,
      COMMON_CONSTANTS.PROFILE,
    ],
    [isPending],
  );

  const handleCloseUnverifiedModal = useCallback(() => {
    setUnverifiedModalVisible(false);
  }, []);

  // Memoize tab handlers
  const handleHomePress = useCallback(() => {
    router.navigate("/(tabs)/home");
  }, []);
  const handleBusinessPress = useCallback(() => {
    // The Deals tab opens its dedicated Deals screen (the first screen of the
    // business stack, which the old `reset({name:"business"})` landed on).
    router.navigate("/(tabs)/business/dealsScreen");
  }, []);
  const handleDirectoryPress = useCallback(() => {
    // Plain `{ name: "directory" }` only switches focus — it keeps whatever
    // nested screen the directory tab's Stack was last left on (e.g.
    // "all-services", reached via create-service.tsx's dismissTo). Explicitly
    // resetting the nested state back to "index" is what makes the Directory
    // tab always reopen the main Home Directory page.
    router.navigate("/(tabs)/directory");
  }, []);
  const handleProfilePress = useCallback(() => {
    router.navigate("/(tabs)/profile");
  }, []);

  // Fix bottom bar height for Android and iOS
  const tabBarHeight = insets.bottom + 56; // 56 is a good default for both platforms
  // Route-name based (not a fixed-position array) so it stays correct now
  // that "create" is a 5th route in this same Tabs navigator.
  const activeRoute = state.routes[state.index];
  const activeKey = activeRoute?.name ?? "home";
  // Only the 5 root tab screens show the bottom bar — any inner/detail
  // screen pushed within a tab's own nested Stack hides it.
  // SDK 58 no longer exposes nested `route.state`, so read the focused nested
  // screen from the URL segments: ["(tabs)", <tab>, <nested screen?>].
  // Deals' stack root is "dealsScreen" (the Deals tab entry point).
  const nested = (useSegments() as string[])[2];
  const showBottomBar = !nested || nested === "index" || (activeKey === "business" && nested === "dealsScreen");
  const handleCenterPress = useCallback(() => {
    // The old CreatePostModal popup is only reachable now from within the
    // new full-screen Create page (Event/Poll/Business handoff) — Plus opens
    // that page directly instead of the modal.
    // Guests must never reach the Create page — was previously falling
    // through to router.push below since isUserAllowed is false for guests.
    if (isGuestUser) setGuestGateVisible(true);
    else if (isUserAllowed) setUnverifiedModalVisible(true);
    else if (modalOpen) close();
    else if (activeKey === "create") router.back();
    else router.push("/(tabs)/create");
  }, [isGuestUser, isUserAllowed, modalOpen, close, activeKey]);

  return (
    <>
      {showBottomBar && !keyboardOpen && (
        <GlobalBottomNavigation
          activeKey={activeKey}
          centerIcon={modalOpen || activeKey === "create" ? "close" : "add"}
          onCenterPress={handleCenterPress}
          items={[
            { key: "home", label: tabLabels[0], onPress: handleHomePress },
            { key: "business", label: tabLabels[1], onPress: handleBusinessPress },
            { key: "directory", label: tabLabels[2], onPress: handleDirectoryPress },
            { key: "profile", label: tabLabels[3], onPress: handleProfilePress },
          ]}
        />
      )}
      {unverifiedModalVisible && (
        <FormSheetModal
          visible={unverifiedModalVisible}
          onClose={handleCloseUnverifiedModal}
          title={
            isRejected
              ? COMMON_CONSTANTS.ACCOUNT_REJECTED
              : COMMON_CONSTANTS.VERIFICATION_PENDING
          }
          subtitle={
            isRejected
              ? COMMON_CONSTANTS.CONTACT_SUPPORT_REJECTION
              : COMMON_CONSTANTS.WAIT_FOR_ADMIN_APPROVAL
          }
        >
          <View style={{ paddingVertical: 20, paddingHorizontal: 16 }}>
            <Text
              style={{
                ...t.typography.body,
                color: t.colors.textSecondary,
                marginBottom: 16,
                textAlign: "center",
              }}
            >
              {isRejected
                ? COMMON_CONSTANTS.REJECTION_MESSAGE
                : COMMON_CONSTANTS.VERIFICATION_MESSAGE}
            </Text>
          </View>
        </FormSheetModal>
      )}
      <VerificationGateModal
        visible={guestGateVisible}
        mode="page"
        onClose={() => setGuestGateVisible(false)}
      />
    </>
  );
}

export default function TabsLayout() {
  return (
    <>

      <Tabs
        screenOptions={{ headerShown: true }}
        tabBar={(props) => <CustomTabBar {...props} />}
      >
        <Tabs.Screen
          name="home"
          options={{ title: COMMON_CONSTANTS.HOME, headerShown: false }}
        />
        <Tabs.Screen
          name="business"
          options={{ title: COMMON_CONSTANTS.BUSINESS, headerShown: false }}
        />
        <Tabs.Screen
          name="directory"
          options={{ title: COMMON_CONSTANTS.DIRECTORY, headerShown: false }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: COMMON_CONSTANTS.PROFILE, headerShown: false }}
        />
        {/* Part of the same Tabs navigator (not the sibling (shared) stack) so
            CustomTabBar — and its one GlobalBottomNavigation — stays mounted
            while Create is open. Do NOT use `href: null` / `hidden` here: since SDK 58
            a hidden tab redirects to the first visible tab when focused, which
            sent the (+) button back to Home. The custom tabBar below renders
            only its own four items, so Create never shows as a tab anyway. */}
        <Tabs.Screen
          name="create"
          options={{ title: "Create", headerShown: false }}
        />
      </Tabs>
    </>

  );
}
