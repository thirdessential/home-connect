import { useFeedsStore } from "@/store/useFeedsStore";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

const POLL_MS = 12_000;
const MAX_FAILURES = 3;

/**
 * Keeps an open comment thread fresh: one sync on open (cached comments may be stale), then a light
 * poll while the sheet is open and the app is in the foreground. Stops after repeated failures
 * (offline, or an item with no server thread) instead of retrying forever, and tears down on close.
 */
export function useCommentsSync(feedId: string | null): { loading: boolean } {
  // Which thread has finished its first sync. `loading` is derived from it (no state set in the effect body),
  // so a thread that was synced before reopens straight on its cached comments.
  const [syncedFor, setSyncedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!feedId) return;
    let failures = 0;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = async () => {
      if (stopped || AppState.currentState !== "active") return;
      let ok = false;
      try {
        ok = await useFeedsStore.getState().syncComments(feedId);
      } catch {
        ok = false;
      }
      if (!stopped) setSyncedFor(feedId);
      failures = ok ? 0 : failures + 1;
      if (failures >= MAX_FAILURES) {
        stopped = true;
        if (timer) clearInterval(timer);
      }
    };

    void tick();
    timer = setInterval(tick, POLL_MS);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void tick();
    });
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      sub.remove();
    };
  }, [feedId]);
  return { loading: !!feedId && syncedFor !== feedId };
}
