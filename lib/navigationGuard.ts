// Global navigation guard (installed once, from app/_layout.tsx). See navigationGuardCore for the rules.
import { router, useRouter as useExpoRouter } from "expo-router";
import { installGuard } from "./navigationGuardCore";

/** Guards expo-router's imperative `router` singleton, which every screen/card/icon in the app navigates through. */
export function installNavigationGuard() {
  installGuard(router as unknown as Record<string, any>);
}

// Install at import time so even navigation triggered before the first layout effect is covered.
installNavigationGuard();

/**
 * Drop-in for expo-router's `useRouter()` that returns the guarded singleton (the stock hook builds a separate,
 * unguarded router). It still calls the stock hook so a component keeps exactly the hook slots it had before: a
 * hook-free version shifted every later hook (e.g. zustand's useSyncExternalStore) during Fast Refresh and crashed
 * with "Cannot read property 'getSnapshot' of null" until the app was reloaded.
 */
export const useRouter = () => {
  useExpoRouter();
  return router;
};
