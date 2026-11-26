import test from "node:test";
import assert from "node:assert/strict";
import { adjustCount, createLikeCoordinator, isLikedBy, withLiked } from "../likeSync";

const defer = <T = void>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

test("withLiked adds once, removes all, handles string and object likes, no dupes", () => {
  assert.deepEqual(withLiked(["a"], "u", true), ["a", "u"]);
  assert.deepEqual(withLiked(["a", "u"], "u", true), ["a", "u"]);
  assert.deepEqual(withLiked(["a", { _id: "u" }], "u", false), ["a"]);
  assert.deepEqual(withLiked(undefined, "u", true), ["u"]);
  assert.equal(isLikedBy([{ _id: "u" }], "u"), true);
  assert.equal(isLikedBy(undefined, "u"), false);
});

test("adjustCount never goes negative", () => {
  assert.equal(adjustCount(0, -1), 0);
  assert.equal(adjustCount(3, -1), 2);
  assert.equal(adjustCount(NaN, 1), 1);
});

test("single tap sends once with the desired state", async () => {
  const sent: boolean[] = [];
  const c = createLikeCoordinator<null>({
    send: async (_k, liked) => (sent.push(liked), null),
    onConfirmed: () => {},
    onFailed: () => assert.fail("no failure"),
  });
  await c.request("f", true, false);
  assert.deepEqual(sent, [true]);
  assert.equal(c.isPending("f"), false);
});

test("rapid taps coalesce: one in flight, final request equals the last tap", async () => {
  const gates = [defer(), defer()];
  const sent: boolean[] = [];
  const confirmed: Array<[boolean, boolean]> = [];
  const c = createLikeCoordinator<null>({
    send: async (_k, liked) => {
      sent.push(liked);
      await gates[sent.length - 1].promise;
      return null;
    },
    onConfirmed: (_k, liked, _r, latest) => confirmed.push([liked, latest]),
    onFailed: () => assert.fail("no failure"),
  });
  const first = c.request("f", true, false); // like
  void c.request("f", false, true); // unlike while in flight
  void c.request("f", true, false); // like again
  void c.request("f", false, true); // unlike — last intent
  assert.deepEqual(sent, [true]); // only one request so far
  gates[0].resolve();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(sent, [true, false]); // follow-up carries the latest intent
  gates[1].resolve();
  await first;
  // the first response was stale (user tapped again) → must not be applied as latest
  assert.deepEqual(confirmed, [[true, false], [false, true]]);
});

test("tapping back to the confirmed state mid-flight needs no extra request", async () => {
  const g = defer();
  const sent: boolean[] = [];
  const c = createLikeCoordinator<null>({
    send: async (_k, liked) => (sent.push(liked), g.promise.then(() => null)),
    onConfirmed: () => {},
    onFailed: () => assert.fail("no failure"),
  });
  const p = c.request("f", true, false);
  void c.request("f", false, true);
  void c.request("f", true, false); // intent == what is in flight
  g.resolve();
  await p;
  assert.deepEqual(sent, [true]);
});

test("failure rolls back to last confirmed state, rejects once, and unlocks the key", async () => {
  const failed: boolean[] = [];
  let n = 0;
  const c = createLikeCoordinator<null>({
    send: async () => {
      n++;
      throw new Error("boom");
    },
    onConfirmed: () => {},
    onFailed: (_k, back) => failed.push(back),
  });
  await assert.rejects(c.request("f", true, false), /boom/);
  assert.deepEqual(failed, [false]);
  assert.equal(c.isPending("f"), false);
  // a later tap works again
  await assert.rejects(c.request("f", true, false), /boom/);
  assert.equal(n, 2);
});

test("a failure after one confirmed step rolls back to that step, not the original", async () => {
  const failed: boolean[] = [];
  const g = defer();
  let call = 0;
  const c = createLikeCoordinator<null>({
    send: async () => {
      call++;
      if (call === 1) return g.promise.then(() => null);
      throw new Error("second fails");
    },
    onConfirmed: () => {},
    onFailed: (_k, back) => failed.push(back),
  });
  const p = c.request("f", true, false);
  void c.request("f", false, true);
  g.resolve();
  await assert.rejects(p, /second fails/);
  assert.deepEqual(failed, [true]); // like was confirmed; the unlike failed
});

test("keys are independent", async () => {
  const sent: string[] = [];
  const c = createLikeCoordinator<null>({
    send: async (k) => (sent.push(k), null),
    onConfirmed: () => {},
    onFailed: () => assert.fail("no failure"),
  });
  await Promise.all([c.request("a", true, false), c.request("b", true, false)]);
  assert.deepEqual(sent.sort(), ["a", "b"]);
});
