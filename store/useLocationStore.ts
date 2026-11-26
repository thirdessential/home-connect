import { Coords, formatPlace, hasCoords, withTimeout } from "@/lib/societyLocation";
import { useUserStore } from "@/store/useUserStore";
import * as Location from "expo-location";
import { create } from "zustand";

/**
 * Location state for onboarding's Select Society. The OS permission is read, never requested here
 * (the Allow Location screen owns the prompt), so a denied/skipped user is never asked twice.
 *
 *   permission: what the OS says (granted | denied | undetermined) — "Not Now" is just "not granted".
 *   status:     idle → checking → detecting → ready | failed | disabled(GPS off) | denied
 *   source:     where `location` came from: saved (server/cache) | gps | manual
 */
export type PlaceInfo = { address?: string; latitude: number; longitude: number };
type Permission = "granted" | "denied" | "undetermined";
type Status = "idle" | "checking" | "detecting" | "ready" | "failed" | "disabled" | "denied";
type Source = "saved" | "gps" | "manual" | null;

type State = {
  permission: Permission;
  status: Status;
  source: Source;
  location: PlaceInfo | null;
  geocoding: boolean;
  init: () => Promise<void>;
  retry: () => Promise<void>;
  setManualFromQuery: (query: string) => Promise<boolean>;
  reset: () => void;
};

const GPS_TIMEOUT_MS = 8000;
const GEOCODE_TIMEOUT_MS = 5000;
// A fix this old is still the right neighbourhood for picking a society.
const LAST_KNOWN_MAX_AGE_MS = 10 * 60 * 1000;

// Module-level so re-renders / re-mounts / refocus share one in-flight run.
let initPromise: Promise<void> | null = null;
// Bumped on every manual choice and reset; a GPS result from an older epoch is discarded.
let epoch = 0;

// Fire-and-forget: the card never waits on the network to show a location.
const saveToServer = (loc: PlaceInfo) => {
  void useUserStore
    .getState()
    .saveLocation({ address: loc.address, latitude: loc.latitude, longitude: loc.longitude })
    .catch((e: unknown) => console.warn("Saving location failed:", e));
};

async function addressFor(c: Coords): Promise<string | undefined> {
  try {
    const [place] = await withTimeout(Location.reverseGeocodeAsync(c), GEOCODE_TIMEOUT_MS, "geocode timeout");
    return formatPlace(place) ?? undefined;
  } catch {
    return undefined;
  }
}

export const useLocationStore = create<State>((set, get) => {
  const run = async () => {
    // 1) Already have a location (previously selected / saved on the server): show it now, no GPS.
    const saved = useUserStore.getState().user?.location;
    if (hasCoords(saved)) {
      set({
        location: { address: saved.address || undefined, latitude: saved.latitude, longitude: saved.longitude },
        source: "saved",
        status: "ready",
      });
    } else {
      set({ status: "checking" });
    }

    // 2) Read (not request) the OS permission.
    let permission: Permission = "undetermined";
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      permission = status === "granted" ? "granted" : status === "denied" ? "denied" : "undetermined";
    } catch {
      permission = "denied";
    }
    set({ permission });
    if (get().source) return; // saved/manual location wins — no GPS fetch.
    if (permission !== "granted") {
      set({ status: "denied" });
      return;
    }

    // 3) GPS in the background.
    const myEpoch = epoch;
    try {
      if (!(await Location.hasServicesEnabledAsync())) {
        set({ status: "disabled" });
        return;
      }
      set({ status: "detecting" });

      const apply = (c: Coords, address?: string) => {
        if (epoch !== myEpoch || get().source === "manual") return false; // stale: manual choice wins.
        set({ location: { latitude: c.latitude, longitude: c.longitude, address }, source: "gps", status: "ready" });
        return true;
      };

      // Last known fix is instant — show it, then refine only if there was none.
      const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS }).catch(() => null);
      let coords: Coords | null = last ? { latitude: last.coords.latitude, longitude: last.coords.longitude } : null;
      if (coords) apply(coords);
      if (!coords) {
        const pos = await withTimeout(
          // Low accuracy (~km) is plenty for choosing a society and returns far faster than Balanced.
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
          GPS_TIMEOUT_MS,
          "gps timeout",
        );
        coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        if (!apply(coords)) return;
      }

      const address = await addressFor(coords);
      if (!apply(coords, address)) return;
      const loc = get().location!;
      saveToServer(loc);
    } catch (e) {
      console.warn("Location detection failed:", e);
      if (epoch === myEpoch && !get().source) set({ status: "failed" });
    }
  };

  return {
    permission: "undetermined",
    status: "idle",
    source: null,
    location: null,
    geocoding: false,

    init: () => {
      if (!initPromise) initPromise = run().finally(() => (initPromise = null));
      return initPromise;
    },

    // Explicit user action: forget the failed/disabled state and detect again.
    retry: () => {
      if (initPromise) return initPromise;
      if (get().source === "manual") return Promise.resolve();
      set({ source: null, location: null, status: "idle" });
      return get().init();
    },

    // Manual entry: forward-geocode the typed place, then show it. Wins over any GPS result.
    setManualFromQuery: async (query) => {
      const q = query.trim();
      if (!q || get().geocoding) return false;
      set({ geocoding: true });
      try {
        const results = await withTimeout(Location.geocodeAsync(q), GEOCODE_TIMEOUT_MS * 2, "geocode timeout");
        const first = results?.[0];
        if (!first) return false;
        epoch += 1; // invalidate any in-flight GPS result
        const c = { latitude: first.latitude, longitude: first.longitude };
        const address = (await addressFor(c)) ?? q;
        const loc = { ...c, address };
        set({ location: loc, source: "manual", status: "ready" });
          saveToServer(loc);
        return true;
      } catch (e) {
        console.warn("Manual location lookup failed:", e);
        return false;
      } finally {
        set({ geocoding: false });
      }
    },

    reset: () => {
      epoch += 1;
      initPromise = null;
      set({ permission: "undetermined", status: "idle", source: null, location: null, geocoding: false });
    },
  };
});
