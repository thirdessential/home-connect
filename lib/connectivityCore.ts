/**
 * Pure connectivity rules (probe cadence, probe, shared online state). No React
 * Native imports so they can be unit tested under node; lib/connectivity.ts
 * wires them to the real API host.
 */

/** While online (or still unknown) re-probe at most this often. */
export const ONLINE_POLL_MS = 30000;
/** First re-check after a failed probe; grows with consecutive failures up to the max. */
export const OFFLINE_POLL_BASE_MS = 5000;
export const OFFLINE_POLL_MAX_MS = 15000;

/**
 * Delay before the next probe. `failures` = consecutive failed probes so far:
 * 0 => relaxed 30s cadence; any failure => quick re-check (5s, 10s, 15s, 15s...)
 * so a reconnect is noticed fast without hammering a dead link.
 */
export function nextProbeDelayMs(failures: number): number {
  if (!(failures > 0)) return ONLINE_POLL_MS;
  return Math.min(OFFLINE_POLL_BASE_MS * failures, OFFLINE_POLL_MAX_MS);
}

/**
 * True when `url` answers at all. Any HTTP response (including 4xx/5xx) proves
 * the network path works; only a network error or the timeout counts as
 * unreachable. Only ever called with our own API host.
 */
export async function probeReachable(
  url: string,
  timeoutMs: number,
  fetchImpl: (input: string, init?: { method?: string; signal?: AbortSignal }) => Promise<unknown> = fetch,
): Promise<boolean> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetchImpl(url, { method: "HEAD", signal: controller.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * The last known reachability, shared app-wide. `null` = not determined yet,
 * which readers must treat as "go ahead and try" (never as offline).
 */
export function createOnlineState() {
  let value: boolean | null = null;
  const listeners = new Set<(online: boolean | null) => void>();
  return {
    get: () => value,
    /** True only when a trustworthy probe said we are offline. */
    isKnownOffline: () => value === false,
    set(next: boolean | null) {
      if (next === value) return;
      value = next;
      listeners.forEach((fn) => fn(value));
    },
    subscribe(fn: (online: boolean | null) => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
