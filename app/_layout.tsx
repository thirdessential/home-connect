import { useFonts } from "expo-font";
import { Stack, router, useNavigationContainerRef } from "expo-router";
import { useRouter } from "@/lib/navigationGuard";
import { StatusBar } from "react-native";
import { useEffect, useRef } from "react";
import { AppState, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import "../global.css";
import { manropeAssets } from "../theme/fonts";
import VideoSplash from "../components/common/VideoSplash";
import { hasPendingLink, takePendingLink } from "../lib/links";
import { flushPendingRevoke } from "../lib/sessionRevoke";
import { useNotificationStore } from "../store/useNotificationStore";

// App-wide default so any raw <Text>/<TextInput> without an explicit
// fontFamily (i.e. not going through theme.typography/uiTheme tokens) still
// renders Roboto instead of falling back to the platform system font.
(Text as any).defaultProps = (Text as any).defaultProps || {};
(Text as any).defaultProps.style = [{ fontFamily: "Roboto_400Regular" }, (Text as any).defaultProps.style];
(TextInput as any).defaultProps = (TextInput as any).defaultProps || {};
(TextInput as any).defaultProps.style = [{ fontFamily: "Roboto_400Regular" }, (TextInput as any).defaultProps.style];

import {
  ThemeProvider as AppThemeProvider,
  navFromTheme,
  useTheme as useAppTheme,
} from "../theme/theme";

import { ThemeProvider as NavigationThemeProvider } from "expo-router";
import CreatePostModal from "../components/common/createPostModal";
import DealFlagsSync from "../components/deals/DealFlagsSync";
import ConfigWarningBanner from "../components/common/ConfigWarningBanner";
import InternetStatusStrip from "../components/common/InternetStatusStrip";
import { ToastProvider, useToast } from "../components/common/Toast";
import { ImageUploadProvider } from "../components/image-upload";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { useAuthStore } from "../store/useAuthStore";
import { useUiStore } from "../store/useUiStore";
import { useUserStore } from "../store/useUserStore";
import { UserRole } from "../types/roles";

export default function RootLayout() {
  const [fontsLoaded] = useFonts(manropeAssets);
  // The video splash overlays the app (rendered even before fonts load so it
  // preloads immediately); the app initialises and routes underneath it.
  return (
    <View style={styles.container}>
      {fontsLoaded && (
        <AppThemeProvider forceScheme="light">
          <NavLinker />
        </AppThemeProvider>
      )}
      <VideoSplash />
    </View>
  );
}

function NavLinker() {
  usePushNotifications();
  const t = useAppTheme();
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();

  const modalVisible = useUiStore((s) => s.createPostModal.visible);
  const modalInitialForm = useUiStore((s) => s.createPostModal.initialForm);
  const closeCreatePostModal = useUiStore((s) => s.closeCreatePostModal);

  // Selected fields only: the whole-store hook re-rendered the root on every
  // auth-store write (OTP loading flags, refresh results, ...).
  const { _hasHydrated, token, expiresAt, roles } = useAuthStore(
    useShallow((s) => ({ _hasHydrated: s._hasHydrated, token: s.token, expiresAt: s.expiresAt, roles: s.roles })),
  );
  const userStoreHydrated = useUserStore((s) => s._hasHydrated);

  // Primary auth redirect — waits for both store hydration AND navigator ready
  useEffect(() => {
    if (!_hasHydrated || !userStoreHydrated) return;

    const redirect = () => {
      const isExpired = expiresAt
        ? new Date(expiresAt).getTime() <= Date.now()
        : false;

      // An expired ACCESS token is not a logged-out user: while a refresh
      // token is still valid (or we can't tell offline), stay in the app and let
      // initSession/the HTTP layer renew it. Only a legacy session with no
      // refresh token, or a dead refresh token, goes to Login.
      const { refreshToken, refreshExpiresAt } = useAuthStore.getState();
      const refreshAlive =
        !!refreshToken &&
        (!refreshExpiresAt || new Date(refreshExpiresAt).getTime() > Date.now());
      const loggedIn = !!token && (!isExpired || refreshAlive);
      if (!loggedIn) {
        router.replace("/(auth)/login");
        return;
      }

      // Backend user is the source of truth for society membership. Admins
      // don't go through society onboarding; everyone else without a
      // societyId must select one — never fall through to Home/guest.
      const isAdmin =
        roles?.includes(UserRole.ADMIN) || roles?.includes(UserRole.SUPER_ADMIN);
      const hasSociety = !!useUserStore.getState().user?.societyId;
      router.replace(
        isAdmin || hasSociety ? "/(tabs)/home" : "/onboarding/select-society",
      );
    };

    if (navigationRef.isReady()) {
      redirect();
    } else {
      const unsub = navigationRef.addListener("state", () => {
        if (navigationRef.isReady()) {
          unsub();
          redirect();
        }
      });
      return unsub;
    }
  }, [_hasHydrated, userStoreHydrated]);

  // A logout that could not reach the server (offline) is persisted; retry it at
  // launch and on every resume (and on reconnect, see InternetStatusStrip) so the
  // server session and its push binding do not outlive the local sign-out.
  useEffect(() => {
    void flushPendingRevoke();
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void flushPendingRevoke();
    });
    return () => sub.remove();
  }, []);

  // Background session check — runs after redirect, only when token exists
  useEffect(() => {
    if (!_hasHydrated || !token) return;

    const timer = setTimeout(async () => {
      const authState = useAuthStore.getState();

      if (
        !authState.token ||
        authState.isSendingOtp ||
        authState.isVerifyingOtp
      )
        return;

      // Validates the stored session: refreshes an expired/near-expiry access
      // token (or migrates a legacy one) and syncs the user. Offline = no logout.
      try {
        await authState.initSession();
      } catch (error) {
        console.warn(
          "Session restoration failed, keeping token for offline use:",
          error,
        );
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [_hasHydrated, token]);

  // The bell's unread dot reads the (non-persisted) notification list, which used
  // to be filled only after the user opened the notifications screen or a push
  // arrived. Load it once as soon as a session is ready (fresh login or restore);
  // the resume handler below keeps it current afterwards.
  const hasSession = !!token;
  useEffect(() => {
    if (!_hasHydrated || !hasSession) return;
    void useNotificationStore.getState().fetchAll();
  }, [_hasHydrated, hasSession]);

  // App-wide resume refresh: HomeScreen already refetches on its own focus,
  // but that only fires while the Home tab is active. Mounting this at the
  // root instead means an admin approval lands as soon as the app comes back
  // to foreground no matter which tab the user is on — same existing
  // fetchUser action, just one more trigger for it.
  useEffect(() => {
    if (!_hasHydrated || !token) return;
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      // Back from background: renew the access token if it is near expiry and
      // rotate the refresh token if it is in its final 5 days.
      useAuthStore.getState().ensureFreshToken().catch(() => {});
      useUserStore.getState().refreshCurrentUser().catch(() => {});
      // Refresh the bell dot (notifications that arrived while backgrounded).
      void useNotificationStore.getState().fetchAll();
    });
    return () => sub.remove();
  }, [_hasHydrated, token]);

  return (
    <NavigationThemeProvider value={navFromTheme(t)}>
      <GestureHandlerRootView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaProvider>
          <ToastProvider>
          <SessionWatcher />
          <PendingLinkOpener />
          <DealFlagsSync />
          <ImageUploadProvider>
              {/* <StatusBarBackdrop /> */}
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: t.colors.white },
            }}
          >
            {/* Auth flow */}
            <Stack.Screen name="(auth)" />
            {/* Main app tabs */}
            <Stack.Screen name="(tabs)" />
            {/* Shared screens accessible from any tab */}
            <Stack.Screen name="(shared)" />
          </Stack>
          <ConfigWarningBanner />
          {/* Globally mounted CreatePostModal to avoid tab-induced re-renders */}
          <InternetStatusStrip />
          <CreatePostModal
            visible={modalVisible}
            initialForm={modalInitialForm}
            onClose={closeCreatePostModal}
          />
          </ImageUploadProvider>
          </ToastProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </NavigationThemeProvider>
  );
}

// Opens a shared link that arrived before the user was signed in / onboarded.
function PendingLinkOpener() {
  const token = useAuthStore((s) => s.token);
  const hydrated = useAuthStore((s) => s._hasHydrated) && useUserStore((s) => s._hasHydrated);
  const ready = useUserStore((s) => !!s.user?.societyId);
  useEffect(() => {
    if (!hydrated || !token || !ready || !hasPendingLink()) return;
    const t = setTimeout(() => {
      const r = takePendingLink();
      if (r) router.push(r as any);
    }, 400); // let the post-login home redirect settle first
    return () => clearTimeout(t);
  }, [hydrated, token, ready]);
  return null;
}

// Sends the user to Login whenever a signed-in session ends (token goes from
// set -> null), and explains why when the cause was an unrecoverable session.
function SessionWatcher() {
  const { showToast } = useToast();
  const token = useAuthStore((s) => s.token);
  const hydrated = useAuthStore((s) => s._hasHydrated);
  const prevToken = useRef<string | null>(null);
  const seeded = useRef(false);

  useEffect(() => {
    if (!hydrated) return;
    if (!seeded.current) {
      // First hydrated value is the restored session, not a logout.
      seeded.current = true;
      prevToken.current = token;
      return;
    }
    if (prevToken.current && !token) {
      const st = useAuthStore.getState();
      if (st.sessionExpired) {
        showToast("Your session has expired. Please log in again.", "error");
        st.clearSessionExpired();
      }
      router.replace("/(auth)/login");
    }
    prevToken.current = token;
  }, [token, hydrated, showToast]);

  return null;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
});
