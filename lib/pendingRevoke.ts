/**
 * Logout used to be a fire-and-forget POST: offline, it silently failed and the
 * server session (and its push binding) lived on. This keeps a small persisted
 * queue of "sessions still to revoke" and retries it later (next launch / when
 * the connection comes back). Pure — storage and network are injected — so it
 * can be unit tested under node; lib/sessionRevoke.ts wires the real ones.
 */

export type PendingRevoke = {
  /** The session's refresh token: identifies its token family on POST /api/auth/logout. */
  refreshToken: string;
  /** Expo push token that was bound to the session (kept for diagnostics / future cleanup). */
  pushToken?: string;
  createdAt: number;
};

/** "done" = revoked, or the server says there is nothing (valid) left to revoke. "retry" = try again later. */
export type RevokeOutcome = "done" | "retry";

export const PENDING_REVOKE_KEY = "pending-session-revoke";
/** SecureStore values are capped at ~2KB, so only the most recent few sessions are remembered. */
export const MAX_PENDING_REVOKES = 3;
/** Older than any refresh token can still be valid: drop instead of retrying forever. */
export const PENDING_REVOKE_MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000;

type Storage = {
  getItem: (name: string) => string | null | Promise<string | null>;
  setItem: (name: string, value: string) => unknown;
  removeItem: (name: string) => unknown;
};

/** Maps the logout endpoint's HTTP status to what to do with the queued entry. */
export function classifyLogoutStatus(status: number): RevokeOutcome {
  if (status >= 200 && status < 300) return "done";
  // The credential is unknown/invalid/forbidden: there is no live session to revoke.
  if (status === 400 || status === 401 || status === 403 || status === 404) return "done";
  return "retry"; // 429, 5xx (the server fails closed with 503 "please retry"), anything else
}

/** Tolerant parse: corrupt data, malformed or expired entries are dropped, never thrown. */
export function parsePending(raw: string | null | undefined, now: number): PendingRevoke[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.filter(
    (e): e is PendingRevoke =>
      !!e &&
      typeof e.refreshToken === "string" &&
      e.refreshToken.length > 0 &&
      typeof e.createdAt === "number" &&
      now - e.createdAt < PENDING_REVOKE_MAX_AGE_MS,
  );
}

export function createPendingRevokeQueue(deps: {
  storage: Storage;
  sendLogout: (refreshToken: string) => Promise<RevokeOutcome>;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  // Every operation is serialised, so a flush never races an enqueue (lost update)
  // and two concurrent flushes never send the same logout twice.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  };

  const load = async () => parsePending(await deps.storage.getItem(PENDING_REVOKE_KEY), now());
  const save = async (list: PendingRevoke[]) => {
    if (list.length) await deps.storage.setItem(PENDING_REVOKE_KEY, JSON.stringify(list));
    else await deps.storage.removeItem(PENDING_REVOKE_KEY);
  };

  return {
    enqueue: (entry: { refreshToken: string; pushToken?: string }) =>
      serial(async () => {
        const list = (await load()).filter((e) => e.refreshToken !== entry.refreshToken);
        list.push({ refreshToken: entry.refreshToken, pushToken: entry.pushToken, createdAt: now() });
        await save(list.slice(-MAX_PENDING_REVOKES));
      }),
    /** Tries every queued revoke once; entries that finish ("done") are removed, the rest stay. */
    flush: () =>
      serial(async () => {
        const list = await load();
        if (!list.length) return;
        const remaining: PendingRevoke[] = [];
        for (const entry of list) {
          const outcome = await deps.sendLogout(entry.refreshToken).catch((): RevokeOutcome => "retry");
          if (outcome !== "done") remaining.push(entry);
        }
        await save(remaining);
      }),
  };
}

/**
 * Logout side effects, in order, all from credentials captured BEFORE local
 * state is cleared: remember the revoke (so an app kill or no connection cannot
 * lose it), unregister the push token while the access token is still accepted,
 * then revoke the session. The server's logout also deactivates every push token
 * bound to the session, so the queued retry alone is enough if the first attempt
 * could not reach the server.
 */
export async function revokeServerSession(
  creds: { refreshToken: string; accessToken?: string | null; pushToken?: string | null },
  deps: {
    queue: ReturnType<typeof createPendingRevokeQueue>;
    unregisterPush?: (pushToken: string, accessToken: string) => Promise<unknown>;
  },
): Promise<void> {
  const persisted = deps.queue
    .enqueue({ refreshToken: creds.refreshToken, pushToken: creds.pushToken ?? undefined })
    .catch(() => {});
  // Started synchronously (async IIFE), i.e. before the caller wipes its local state.
  const unregistered = (async () => {
    if (!creds.pushToken || !creds.accessToken || !deps.unregisterPush) return;
    try {
      await deps.unregisterPush(creds.pushToken, creds.accessToken);
    } catch {
      /* offline / token already rejected: the session revoke below still unbinds it server-side */
    }
  })();
  await Promise.all([persisted, unregistered]);
  await deps.queue.flush();
}
