import { API_BASE } from "@/lib/httpMethods";
import {
  classifyLogoutStatus,
  createPendingRevokeQueue,
  revokeServerSession,
  type RevokeOutcome,
} from "@/lib/pendingRevoke";
import { secureStorage } from "@/lib/storage";

async function timedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

const queue = createPendingRevokeQueue({
  // The refresh token alone identifies the session; the route is intentionally unauthenticated.
  storage: secureStorage,
  sendLogout: async (refreshToken): Promise<RevokeOutcome> => {
    try {
      const r = await timedFetch(
        `${API_BASE}/api/auth/logout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        },
        10000,
      );
      return classifyLogoutStatus(r.status);
    } catch {
      return "retry"; // offline / timeout
    }
  },
});

/** Called by signOut with credentials captured before local state is cleared. Never throws. */
export function revokeSessionOnLogout(creds: {
  refreshToken: string;
  accessToken?: string | null;
  pushToken?: string | null;
}): Promise<void> {
  return revokeServerSession(creds, {
    queue,
    // Needs the (still valid) access token, so it must run before the session revoke.
    unregisterPush: (pushToken, accessToken) =>
      timedFetch(
        `${API_BASE}/api/notification/user/register-token`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ token: pushToken }),
        },
        5000,
      ),
  }).catch(() => {});
}

/** Retry any logout that could not reach the server earlier (app launch / reconnect). Never throws. */
export function flushPendingRevoke(): Promise<void> {
  return queue.flush().catch(() => {});
}
