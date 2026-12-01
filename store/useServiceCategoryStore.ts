import { Get } from "@/lib/httpMethods";
import { zustandStorage } from "@/lib/storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type ServiceCategory = { id: string; name: string };
export type ServiceTypeWithCategories = { id: string; name: string; categories: ServiceCategory[] };

type State = {
  /** Service types and their categories exactly as MySQL has them (GET /api/daily-service/categories). */
  services: ServiceTypeWithCategories[];
  loading: boolean;
  fetchServiceCategories: () => Promise<void>;
};

// One request per app session (shared by every screen that needs the lists). The persisted copy only makes the
// pickers instant/offline: every session replaces it wholesale from the server, so a removed or renamed category
// can never linger.
let requested = false;

export const useServiceCategoryStore = create<State>()(
  persist(
    (set) => ({
      services: [],
      loading: false,
      fetchServiceCategories: async () => {
        if (requested) return;
        requested = true;
        set({ loading: true });
        try {
          const res = await Get<{ success: boolean; services?: ServiceTypeWithCategories[] }>("/api/daily-service/categories");
          if (res?.success && Array.isArray(res.services)) set({ services: res.services });
          else requested = false;
        } catch {
          requested = false; // retry on the next screen that asks; the persisted copy keeps working meanwhile
        } finally {
          set({ loading: false });
        }
      },
    }),
    {
      name: "service-categories-store",
      storage: createJSONStorage(() => zustandStorage),
      partialize: (state) => ({ services: state.services }),
    },
  ),
);
