/**
 * Memoise a pure mapper per INPUT OBJECT identity (WeakMap, so nothing leaks) and shallow-equal extra args.
 * Used by Home: the store replaces only the feed that changed, so every other feed keeps its identity and
 * its already-mapped render item. The mapper MUST be pure in (object, ...args).
 */
export function memoByObject<O extends object, A extends unknown[], R>(map: (o: O, ...args: A) => R) {
  const cache = new WeakMap<O, { args: A; value: R }>();
  return (o: O, ...args: A): R => {
    const hit = cache.get(o);
    if (hit && hit.args.length === args.length && hit.args.every((a, i) => Object.is(a, args[i]))) return hit.value;
    const value = map(o, ...args);
    cache.set(o, { args, value });
    return value;
  };
}
