import { useAuthStore } from "@/store/useAuthStore";
import { useDealsStore } from "@/store/useDealsStore";
import { useUserStore } from "@/store/useUserStore";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

/**
 * Keeps the Profile "My Deals" / "My Orders" flags (GET /api/deals/me/flags) fresh without rendering
 * anything: on login / session restore, when the user's society changes, and when the app returns to the
 * foreground. Flags are sticky-true and persisted per user, so none of these requests can hide a row.
 * A society change also drops society-scoped deal lists/details (the flags themselves are kept).
 */
export default function DealFlagsSync() {
  const token = useAuthStore((s) => s.token);
  const userId = useUserStore((s) => s.user?._id ?? null);
  const societyKey = useUserStore((s) => {
    const raw = s.user?.societyId;
    return raw && typeof raw === "object" ? raw._id ?? null : raw ?? null;
  });
  const prevSociety = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!token || !userId) {
      prevSociety.current = undefined;
      return;
    }
    const { hydrateFlags, refreshFlags, clearSocietyData } = useDealsStore.getState();
    if (prevSociety.current !== undefined && prevSociety.current !== societyKey) clearSocietyData();
    prevSociety.current = societyKey;
    let alive = true;
    void hydrateFlags(userId).then(() => {
      if (alive) void refreshFlags();
    });
    return () => {
      alive = false;
    };
  }, [token, userId, societyKey]);

  useEffect(() => {
    if (!token || !userId) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void useDealsStore.getState().refreshFlags();
    });
    return () => sub.remove();
  }, [token, userId]);

  return null;
}
