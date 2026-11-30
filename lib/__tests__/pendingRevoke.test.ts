import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_PENDING_REVOKES,
  PENDING_REVOKE_KEY,
  PENDING_REVOKE_MAX_AGE_MS,
  classifyLogoutStatus,
  createPendingRevokeQueue,
  parsePending,
  revokeServerSession,
  type RevokeOutcome,
} from "../pendingRevoke";

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => { data.set(k, v); },
    removeItem: async (k: string) => { data.delete(k); },
  };
};
const stored = (s: ReturnType<typeof memoryStorage>) => JSON.parse(s.data.get(PENDING_REVOKE_KEY) ?? "[]");

test("an offline logout is persisted and retried later until the server confirms", async () => {
  const storage = memoryStorage();
  let online = false;
  const sent: string[] = [];
  const queue = createPendingRevokeQueue({
    storage,
    sendLogout: async (rt): Promise<RevokeOutcome> => { sent.push(rt); return online ? "done" : "retry"; },
  });

  await queue.enqueue({ refreshToken: "rt-1", pushToken: "ExponentPushToken[abc]" });
  await queue.flush(); // offline: stays queued
  assert.deepEqual(sent, ["rt-1"]);
  assert.equal(stored(storage).length, 1);
  assert.equal(stored(storage)[0].refreshToken, "rt-1");
  assert.equal(stored(storage)[0].pushToken, "ExponentPushToken[abc]");

  online = true; // next launch / reconnect
  await queue.flush();
  assert.deepEqual(sent, ["rt-1", "rt-1"]);
  assert.equal(storage.data.has(PENDING_REVOKE_KEY), false, "confirmed revokes leave nothing behind");

  await queue.flush(); // nothing queued: no network call
  assert.equal(sent.length, 2);
});

test("a throwing network call is treated as 'retry' and keeps the entry", async () => {
  const storage = memoryStorage();
  const queue = createPendingRevokeQueue({ storage, sendLogout: async () => { throw new Error("offline"); } });
  await queue.enqueue({ refreshToken: "rt-1" });
  await queue.flush();
  assert.equal(stored(storage).length, 1);
});

test("only the failed entries stay queued", async () => {
  const storage = memoryStorage();
  const queue = createPendingRevokeQueue({
    storage,
    sendLogout: async (rt): Promise<RevokeOutcome> => (rt === "rt-ok" ? "done" : "retry"),
  });
  await queue.enqueue({ refreshToken: "rt-ok" });
  await queue.enqueue({ refreshToken: "rt-down" });
  await queue.flush();
  assert.deepEqual(stored(storage).map((e: { refreshToken: string }) => e.refreshToken), ["rt-down"]);
});

test("concurrent flushes never send the same logout twice", async () => {
  const storage = memoryStorage();
  let calls = 0;
  const queue = createPendingRevokeQueue({
    storage,
    sendLogout: async (): Promise<RevokeOutcome> => { calls++; await new Promise((r) => setTimeout(r, 10)); return "done"; },
  });
  await queue.enqueue({ refreshToken: "rt-1" });
  await Promise.all([queue.flush(), queue.flush(), queue.flush()]);
  assert.equal(calls, 1);
});

test("the queue is capped, de-duplicated and drops expired or corrupt data", async () => {
  const storage = memoryStorage();
  const t = 1_000_000;
  const queue = createPendingRevokeQueue({ storage, sendLogout: async () => "retry", now: () => t });
  for (let i = 1; i <= MAX_PENDING_REVOKES + 2; i++) await queue.enqueue({ refreshToken: `rt-${i}` });
  assert.equal(stored(storage).length, MAX_PENDING_REVOKES);
  assert.equal(stored(storage)[0].refreshToken, `rt-3`, "the oldest entries are dropped");
  await queue.enqueue({ refreshToken: "rt-5" }); // same token again: moved, not duplicated
  assert.equal(stored(storage).filter((e: { refreshToken: string }) => e.refreshToken === "rt-5").length, 1);

  assert.deepEqual(parsePending("not json", t), []);
  assert.deepEqual(parsePending('{"a":1}', t), []);
  assert.deepEqual(parsePending(JSON.stringify([{ refreshToken: "", createdAt: t }, { createdAt: t }, null, 5]), t), []);
  const old = { refreshToken: "old", createdAt: t - PENDING_REVOKE_MAX_AGE_MS - 1 };
  const fresh = { refreshToken: "fresh", createdAt: t - 1000 };
  assert.deepEqual(parsePending(JSON.stringify([old, fresh]), t), [fresh]);
});

test("logout status mapping: success and 'nothing to revoke' are done; rate limit / server errors retry", () => {
  for (const s of [200, 204]) assert.equal(classifyLogoutStatus(s), "done");
  for (const s of [400, 401, 403, 404]) assert.equal(classifyLogoutStatus(s), "done");
  for (const s of [429, 500, 502, 503]) assert.equal(classifyLogoutStatus(s), "retry");
});

test("logout order: the revoke is remembered and the push token is unregistered BEFORE the session is revoked", async () => {
  const storage = memoryStorage();
  const events: string[] = [];
  const queue = createPendingRevokeQueue({
    storage,
    sendLogout: async (rt) => { events.push(`logout:${rt}`); return "done"; },
  });
  await revokeServerSession(
    { refreshToken: "rt-1", accessToken: "at-1", pushToken: "ExponentPushToken[abc]" },
    {
      queue,
      unregisterPush: async (push, access) => {
        events.push(`unregister:${push}:${access}`);
        assert.equal(stored(storage).length, 1, "the revoke is already persisted when the first request goes out");
      },
    },
  );
  assert.deepEqual(events, ["unregister:ExponentPushToken[abc]:at-1", "logout:rt-1"]);
  assert.equal(storage.data.has(PENDING_REVOKE_KEY), false);
});

test("a failing push unregister never prevents the session revoke; offline leaves a pending revoke", async () => {
  const storage = memoryStorage();
  let sent = 0;
  const queue = createPendingRevokeQueue({ storage, sendLogout: async () => { sent++; return "retry"; } });
  await revokeServerSession(
    { refreshToken: "rt-1", accessToken: "at-1", pushToken: "p" },
    { queue, unregisterPush: async () => { throw new Error("offline"); } },
  );
  assert.equal(sent, 1);
  assert.equal(stored(storage).length, 1, "kept for the next launch / reconnect");
});

test("without a push token or access token the unregister step is skipped", async () => {
  const storage = memoryStorage();
  let unregisterCalls = 0;
  const queue = createPendingRevokeQueue({ storage, sendLogout: async () => "done" });
  const deps = { queue, unregisterPush: async () => { unregisterCalls++; } };
  await revokeServerSession({ refreshToken: "a", accessToken: "at", pushToken: undefined }, deps);
  await revokeServerSession({ refreshToken: "b", accessToken: null, pushToken: "p" }, deps);
  assert.equal(unregisterCalls, 0);
});
