import { Delete, Get, Patch } from "@/lib/httpMethods";
import { create } from "zustand";

export type AppNotification = {
    id: string;
    title: string;
    body: string;
    data?: Record<string, any>;
    receivedAt: string; // ISO
    read: boolean;
};

type NotificationStore = {
    items: AppNotification[];
    loading: boolean;
    error: string | null;
    fetchAll: () => Promise<void>;
    /** Drops every item (logout / account switch) and discards in-flight fetches. */
    clear: () => void;
    /** Live push arrival — server is still the source of truth on next fetch. */
    add: (n: Omit<AppNotification, "read" | "id"> & { id?: string }) => void;
    markRead: (id: string) => Promise<void>;
    markAllRead: () => Promise<void>;
    /** Optimistic dismiss; resolves false (and restores the row) if the API fails. */
    remove: (id: string) => Promise<boolean>;
};

// Bumped by clear() so a fetch that started under the previous account cannot
// repopulate the list after logout or an account switch.
let epoch = 0;
// Ids with an in-flight DELETE — blocks duplicate requests from rapid swipes.
const removing = new Set<string>();

// Backend (GET/PATCH /api/notification/user...) is now the source of truth.
// `add` only gives immediate UI feedback for a just-arrived push; the next
// focus/fetch reconciles with MySQL.
export const useNotificationStore = create<NotificationStore>()((set, get) => ({
    items: [],
    loading: false,
    error: null,

    clear: () => {
        epoch++;
        set({ items: [], loading: false, error: null });
    },

    fetchAll: async () => {
        const startedAt = epoch;
        set({ loading: true, error: null });
        try {
            const res = await Get<{ success: boolean; data?: { notifications: any[] }; notifications?: any[] }>("/api/notification/user");
            if (startedAt !== epoch) return; // account changed mid-flight
            const list = res?.data?.notifications ?? res?.notifications ?? [];
            const items: AppNotification[] = list.map((n: any) => ({
                id: String(n.id ?? n._id),
                title: n.title ?? "Notification",
                body: n.body ?? n.message ?? "",
                data: n.data,
                receivedAt: n.createdAt ?? n.created_at ?? new Date().toISOString(),
                read: !!(n.read ?? n.isRead ?? n.is_read),
            }));
            const cutoff = Date.now() - 15 * 24 * 60 * 60 * 1000; // 15-day history window
            const recent = items.filter((i) => new Date(i.receivedAt).getTime() >= cutoff);
            recent.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
            // Keep push-received items the server hasn't returned yet (fetch race);
            // server rows win, matched by notificationId so nothing duplicates.
            const serverIds = new Set(recent.map((i) => i.id));
            const pending = get().items.filter((i) => !serverIds.has(i.id) && !i.id.startsWith("local-"));
            set({ items: [...pending, ...recent], loading: false });
        } catch (err: any) {
            if (startedAt !== epoch) return;
            set({ error: err?.message || "Failed to load notifications", loading: false });
        }
    },

    add: (n) =>
        set((s) => {
            const id = n.id ?? (n.data?.notificationId ? String(n.data.notificationId) : `local-${n.title}-${n.body}-${n.receivedAt}`);
            if (s.items.some((i) => i.id === id)) return s; // no duplicate ids
            return { items: [{ ...n, id, read: false }, ...s.items] };
        }),

    markRead: async (id) => {
        const prev = get().items;
        set({ items: prev.map((i) => (i.id === id ? { ...i, read: true } : i)) });
        try {
            await Patch(`/api/notification/user/${id}/read`, {});
        } catch {
            set({ items: prev }); // revert on failure
        }
    },

    markAllRead: async () => {
        if (get().loading) return; // prevent duplicate requests
        const prev = get().items;
        if (prev.every((i) => i.read)) return;
        set({ items: prev.map((i) => ({ ...i, read: true })) });
        try {
            await Patch("/api/notification/user/read-all", {});
        } catch {
            set({ items: prev });
        }
    },

    remove: async (id) => {
        if (removing.has(id)) return true;
        const startedAt = epoch;
        const prev = get().items;
        const index = prev.findIndex((i) => i.id === id);
        if (index === -1) return true;
        const removed = prev[index];
        removing.add(id);
        set({ items: prev.filter((i) => i.id !== id) });
        try {
            // Push-only rows that never reached the server have nothing to delete.
            if (!removed.id.startsWith("local-")) await Delete(`/api/notification/user/${id}`);
            return true;
        } catch {
            if (startedAt === epoch) {
                set((s) => {
                    if (s.items.some((i) => i.id === id)) return s;
                    const items = [...s.items];
                    items.splice(Math.min(index, items.length), 0, removed);
                    return { items };
                });
            }
            return false;
        } finally {
            removing.delete(id);
        }
    },
}));
