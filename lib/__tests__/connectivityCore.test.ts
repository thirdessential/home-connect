import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  OFFLINE_POLL_MAX_MS,
  ONLINE_POLL_MS,
  createOnlineState,
  nextProbeDelayMs,
  probeReachable,
} from "../connectivityCore";

test("online polling is no more often than once per 30s", () => {
  assert.equal(ONLINE_POLL_MS, 30000);
  assert.equal(nextProbeDelayMs(0), 30000);
});

test("a faster re-check happens only after a failure, backing off up to the cap", () => {
  assert.equal(nextProbeDelayMs(1), 5000);
  assert.equal(nextProbeDelayMs(2), 10000);
  assert.equal(nextProbeDelayMs(3), 15000);
  assert.equal(nextProbeDelayMs(50), OFFLINE_POLL_MAX_MS);
  assert.ok(nextProbeDelayMs(1) < nextProbeDelayMs(0));
});

test("garbage failure counts fall back to the relaxed cadence", () => {
  assert.equal(nextProbeDelayMs(-1), 30000);
  assert.equal(nextProbeDelayMs(NaN), 30000);
});

test("probeReachable: any HTTP response (even 500) means reachable, and it is a HEAD to exactly the given url", async () => {
  const seen: { url: string; method: string }[] = [];
  const ok = await probeReachable("https://api.example.test/health", 1000, async (url, init) => {
    seen.push({ url, method: init.method });
    return { ok: false, status: 500 };
  });
  assert.equal(ok, true);
  assert.deepEqual(seen, [{ url: "https://api.example.test/health", method: "HEAD" }]);
});

test("probeReachable: a network error means unreachable", async () => {
  const ok = await probeReachable("https://api.example.test/health", 1000, async () => {
    throw new TypeError("Network request failed");
  });
  assert.equal(ok, false);
});

test("probeReachable: a hung request is aborted at the timeout and reads as unreachable", async () => {
  const ok = await probeReachable(
    "https://api.example.test/health",
    20,
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
      }),
  );
  assert.equal(ok, false);
});

test("shared online state: unknown is not offline; listeners fire only on change; unsubscribe works", () => {
  const state = createOnlineState();
  assert.equal(state.get(), null);
  assert.equal(state.isKnownOffline(), false, "unknown must never read as offline");
  const seen: (boolean | null)[] = [];
  const off = state.subscribe((v) => seen.push(v));
  state.set(false);
  state.set(false);
  assert.equal(state.isKnownOffline(), true);
  state.set(true);
  assert.equal(state.isKnownOffline(), false);
  off();
  state.set(false);
  assert.deepEqual(seen, [false, true]);
});

test("the connectivity probe never targets a third-party host (own API only)", () => {
  const root = join(__dirname, "..", "..");
  for (const file of ["lib/connectivity.ts", "lib/connectivityCore.ts", "components/common/InternetStatusStrip.tsx"]) {
    const src = readFileSync(join(root, file), "utf8");
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""); // ignore comments
    assert.ok(!/google\.com|clients3|generate_204|https?:\/\/(?!api\.myterraceapp)/i.test(code), `${file} must not reference a third-party host`);
  }
});
