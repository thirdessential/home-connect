import { parseShareLink, setPendingLink, shareRoute } from "@/lib/links";
import { useAuthStore } from "@/store/useAuthStore";
import { useUserStore } from "@/store/useUserStore";

/**
 * Maps incoming https://myterraceapp.com/{kind}/{slug-id} links onto app routes.
 * Cold start / logged-out / no society yet: the destination is parked and opened by
 * PendingLinkOpener (app/_layout.tsx) once the user is signed in and onboarded.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    const u = new URL(path, "https://myterraceapp.com");
    const link = parseShareLink(u.pathname);
    if (!link) return path;
    const route = shareRoute(link.kind, link.id);
    const ready = !initial && !!useAuthStore.getState().token && !!useUserStore.getState().user?.societyId;
    if (ready) return route;
    setPendingLink(route);
    return "/";
  } catch {
    return path;
  }
}
