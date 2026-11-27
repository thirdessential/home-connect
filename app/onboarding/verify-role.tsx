import VerificationRouteGuard from "@/components/verification/VerificationRouteGuard";
import { TERRACE_COLORS } from "@/assets/constants/auth.constant";
import TerraceHeader from "@/components/auth/TerraceHeader";
import RoleUsageStep, { UsageRole } from "@/components/onboarding/RoleUsageStep";
import { usePermissions } from "@/hooks/usePermissions";
import { getHeight, getWidth } from "@/theme/theme";
import { UserRole } from "@/types/roles";
import { Ionicons } from "@expo/vector-icons";
import { useVerificationStatus } from "@/hooks/useVerificationStatus";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

function VerifyRoleScreen() {
  // Role comes from the authenticated session, never from UI/client input.
  const { hasRole } = usePermissions();
  const isBusinessUser = hasRole(UserRole.BUSINESS);
  // An existing Business account lands here pre-selected on "Business" —
  // still just a starting selection the user confirms via Continue.
  // "Create Your Resident Account" passes preselect=resident, which wins.
  const { preselect } = useLocalSearchParams<{ preselect?: string }>();
  const { hasSubmittedResident } = useVerificationStatus();
  const [role, setRole] = useState<UsageRole | null>(
    preselect === "resident" ? "resident" : isBusinessUser ? "business" : null,
  );

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, []);

  const handleContinue = useCallback(() => {
    if (!role) return;
    if (role === "business") {
      router.replace("/onboarding/business");
      return;
    }
    // Both: Resident first, then Business. A resident request that is already
    // submitted (e.g. Business step failed earlier) is never re-created — resume
    // straight at the Business form.
    if (role === "both" && hasSubmittedResident) {
      router.replace({ pathname: "/onboarding/business", params: { flow: "both" } });
      return;
    }
    router.push({ pathname: "/onboarding/verify-step1", params: { role } });
  }, [role, hasSubmittedResident]);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <TerraceHeader compact onBack={goBack} />

        <View style={styles.badge}>
          <Ionicons name="shield-checkmark" size={getWidth(28)} color={TERRACE_COLORS.orange} />
        </View>

        <Text style={styles.title}>How will you use Terrace?</Text>
        <Text style={styles.subtitle}>
          We verify every resident and business to keep your community safe and trusted.
        </Text>

        <View style={styles.stepWrap}>
          <RoleUsageStep selected={role} onSelect={setRole} onContinue={handleContinue} />
        </View>

        <View style={styles.footer}>
          <Ionicons name="shield-checkmark-outline" size={getWidth(15)} color={TERRACE_COLORS.textMuted} />
          <Text style={styles.footerText}>Safe. Verified. For your community.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: TERRACE_COLORS.screenBg },
  scroll: {
    paddingHorizontal: getWidth(24),
    paddingTop: getHeight(12),
    paddingBottom: getHeight(24),
  },
  badge: {
    width: getWidth(64),
    height: getWidth(64),
    borderRadius: getWidth(32),
    backgroundColor: TERRACE_COLORS.greenTint,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: getHeight(20),
  },
  title: {
    fontSize: getWidth(26),
    fontFamily: "Roboto_700Bold",
    color: TERRACE_COLORS.textDark,
    textAlign: "center",
    marginTop: getHeight(16),
  },
  subtitle: {
    fontFamily: "Roboto_400Regular", fontSize: 15, letterSpacing: 0.25,
    lineHeight: 22.5,
    color: TERRACE_COLORS.textMuted,
    textAlign: "center",
    marginTop: getHeight(10),
    paddingHorizontal: getWidth(12),
  },
  stepWrap: {
    marginTop: getHeight(28),
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: getHeight(20),
  },
  footerText: {
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
    color: TERRACE_COLORS.textMuted,
    marginLeft: getWidth(8),
  },
});

export default function VerifyRoleScreenGuarded() {
  return (
    <VerificationRouteGuard>
      <VerifyRoleScreen />
    </VerificationRouteGuard>
  );
}
