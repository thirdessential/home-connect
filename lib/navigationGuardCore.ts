// Pure core of the global navigation guard (no react-native / expo-router imports so it can run under node tests).
// A double tap on an event card, bell icon, deal card, ... calls router.push twice with the same destination, which
// stacks two copies of the screen so Back has to be pressed twice. The guard drops a repeat of the SAME request that
// arrives within `windowMs` of the one it accepted. Different destinations are never blocked and nothing is delayed.

export const PUSH_WINDOW_MS = 800;
export const BACK_WINDOW_MS = 350;

type Href = string | { pathname?: string; params?: Record<string, unknown> } | null | undefined;

/** Stable identity of a navigation request: method + destination (params order-insensitive). */
export function navKey(method: string, href: Href): string {
  if (href == null) return method;
  if (typeof href === "string") return `${method}:${href}`;
  const params = href.params ?? {};
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${String(params[k])}`)
    .join("&");
  return `${method}:${href.pathname ?? ""}?${sorted}`;
}

export function createNavGuard(now: () => number = Date.now) {
  let lastKey = "";
  let lastAt = -Infinity;
  return {
    /** true when the request should go through; records it so an immediate repeat is dropped. */
    allow(key: string, windowMs: number): boolean {
      const t = now();
      if (key === lastKey && t - lastAt < windowMs) return false;
      lastKey = key;
      lastAt = t;
      return true;
    },
    reset() {
      lastKey = "";
      lastAt = -Infinity;
    },
  };
}

type Fn = (...args: any[]) => unknown;

/** Wraps a router method so repeats are dropped. `back`-like methods use the shorter window and ignore arguments. */
export function guardMethod(name: string, fn: Fn, guard: ReturnType<typeof createNavGuard>): Fn {
  const isBack = name === "back" || name === "goBack" || name === "dismiss";
  return (...args: any[]) => {
    const key = isBack ? name : navKey(name, args[0]);
    if (!guard.allow(key, isBack ? BACK_WINDOW_MS : PUSH_WINDOW_MS)) return undefined;
    return fn(...args);
  };
}

export const GUARDED_METHODS = ["push", "navigate", "replace", "back", "goBack", "dismiss"] as const;

/**
 * Makes every method in GUARDED_METHODS on `target` guarded, while still accepting re-binding: expo-router re-assigns
 * the singleton's methods (Object.assign) whenever its provider mounts, so each method becomes an accessor whose setter
 * records the new implementation and whose getter returns the guarded wrapper. Idempotent.
 */
export function installGuard<T extends Record<string, any>>(target: T, guard = createNavGuard()): T {
  if ((target as any).__navGuardInstalled) return target;
  for (const name of GUARDED_METHODS) {
    let impl: Fn = target[name];
    const wrapper = guardMethod(name, (...a) => impl(...a), guard);
    Object.defineProperty(target, name, {
      configurable: true,
      enumerable: true,
      get: () => wrapper,
      set: (next: Fn) => {
        impl = next;
      },
    });
  }
  Object.defineProperty(target, "__navGuardInstalled", { value: true, enumerable: false });
  return target;
}
