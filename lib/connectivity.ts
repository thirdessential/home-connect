import { API_BASE } from "@/lib/httpMethods";
import { createOnlineState, probeReachable } from "@/lib/connectivityCore";

export { nextProbeDelayMs } from "@/lib/connectivityCore";

/** Shared last-known reachability; written by InternetStatusStrip, read by screens. */
export const onlineState = createOnlineState();

/**
 * True when our own API host answers (HEAD /health; any HTTP reply counts). No
 * third-party fallback: probing google.com on a timer leaks the user's presence
 * to a third party and, on a flaky link, doubled every probe's wait. If the API
 * is unreachable the app is effectively offline anyway.
 */
export async function checkInternetConnection(timeoutMs = 4000): Promise<boolean> {
    return probeReachable(`${API_BASE}/health`, timeoutMs);
}
