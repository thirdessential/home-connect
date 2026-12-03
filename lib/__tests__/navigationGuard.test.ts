import assert from "node:assert/strict";
import test from "node:test";
import { BACK_WINDOW_MS, PUSH_WINDOW_MS, createNavGuard, guardMethod, installGuard, navKey } from "../navigationGuardCore";

const make = () => {
  let t = 1000;
  const calls: string[] = [];
  const router: Record<string, any> = {
    push: (h: unknown) => calls.push(`push:${JSON.stringify(h)}`),
    navigate: (h: unknown) => calls.push(`navigate:${JSON.stringify(h)}`),
    replace: (h: unknown) => calls.push(`replace:${JSON.stringify(h)}`),
    back: () => calls.push("back"),
    goBack: () => calls.push("goBack"),
    dismiss: () => calls.push("dismiss"),
  };
  installGuard(router, createNavGuard(() => t));
  return { router, calls, advance: (ms: number) => (t += ms) };
};

test("navKey ignores param order and distinguishes destinations", () => {
  assert.equal(navKey("push", { pathname: "/a", params: { x: 1, y: 2 } }), navKey("push", { pathname: "/a", params: { y: 2, x: 1 } }));
  assert.notEqual(navKey("push", "/a"), navKey("push", "/b"));
  assert.notEqual(navKey("push", "/a"), navKey("replace", "/a"));
});

test("rapid double tap on the same destination pushes once", () => {
  const { router, calls, advance } = make();
  router.push("/event-details?id=1");
  advance(60);
  router.push("/event-details?id=1");
  advance(60);
  router.push("/event-details?id=1");
  assert.deepEqual(calls, ['push:"/event-details?id=1"']);
  void advance;
});

test("object hrefs with identical params are deduped; different params are not", () => {
  const { router, calls, advance } = make();
  router.push({ pathname: "/deal-details", params: { id: "5" } });
  advance(100);
  router.push({ pathname: "/deal-details", params: { id: "5" } });
  advance(100);
  router.push({ pathname: "/deal-details", params: { id: "6" } });
  assert.equal(calls.length, 2);
});

test("legitimate navigation to a different screen right after is not blocked", () => {
  const { router, calls, advance } = make();
  router.push("/notifications");
  advance(50);
  router.push("/profile");
  advance(50);
  router.push("/notifications"); // A -> B -> A again is a different request from the last one
  assert.equal(calls.length, 3);
});

test("the same destination is allowed again after the window", () => {
  const { router, calls, advance } = make();
  router.push("/x");
  advance(PUSH_WINDOW_MS + 1);
  router.push("/x");
  assert.equal(calls.length, 2);
});

test("double back is collapsed but a later back works", () => {
  const { router, calls, advance } = make();
  router.back();
  advance(80);
  router.back();
  advance(BACK_WINDOW_MS + 1);
  router.back();
  assert.deepEqual(calls, ["back", "back"]);
});

test("re-binding the router (expo-router Object.assign) keeps the guard and uses the new implementation", () => {
  const { router, calls, advance } = make();
  const fresh: string[] = [];
  Object.assign(router, { push: (h: unknown) => fresh.push(String(h)) });
  router.push("/a");
  advance(10);
  router.push("/a");
  assert.deepEqual(fresh, ["/a"]);
  assert.equal(calls.length, 0);
});

test("installGuard is idempotent and guardMethod passes return values", () => {
  const { router } = make();
  const again = installGuard(router);
  assert.equal(again, router);
  const g = createNavGuard(() => 0);
  assert.equal(guardMethod("push", () => 42, g)("/z"), 42);
});
