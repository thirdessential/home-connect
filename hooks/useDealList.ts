// Lifecycle for one paged deal list: first load, silent re-fetch when a mutation marked it stale (or it
// is old) as the screen regains focus, plus pull-to-refresh / load-more / retry handlers. Background
// re-fetches never raise a loader (store `silent` mode), so the list does not flicker.

import { selectList, useDealsStore, type LoadMode, type PagedList } from "@/store/useDealsStore";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

/** A list older than this is re-read silently when the screen is focused again. */
const STALE_AFTER_MS = 30_000;

export function useDealList<T>(key: string, load: (mode: LoadMode) => Promise<void>, enabled = true) {
  const list = useDealsStore(selectList<T>(key));
  const loadRef = useRef(load);
  loadRef.current = load;

  // First load (and reload when the key changes, e.g. another tab/search text).
  useEffect(() => {
    if (enabled && list.status === "idle") void loadRef.current("initial");
  }, [enabled, key, list.status]);

  // A mutation marked this list stale while it is on screen: refresh quietly.
  useEffect(() => {
    if (enabled && list.stale && list.status !== "loading" && !list.refreshing) void loadRef.current("silent");
  }, [enabled, list.stale, list.status, list.refreshing]);

  // Back on this screen: silent refresh when stale or old.
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const cur = (useDealsStore.getState().lists[key] ?? null) as PagedList | null;
      if (cur && cur.status === "ready" && (cur.stale || Date.now() - cur.loadedAt > STALE_AFTER_MS)) void loadRef.current("silent");
    }, [enabled, key]),
  );

  return {
    list,
    refresh: useCallback(() => loadRef.current("refresh"), []),
    more: useCallback(() => loadRef.current("more"), []),
    retry: useCallback(() => loadRef.current("initial"), []),
  };
}
