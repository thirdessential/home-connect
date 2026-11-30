/**
 * Navigation double-tap guard: returns a function that answers "should this tap
 * go through?". The first tap passes; further taps inside `windowMs` are
 * ignored, so a quick double tap cannot push the same screen twice or pop two.
 * Pure (injectable clock) so it is unit tested.
 */
export function createTapGuard(windowMs = 700, now: () => number = Date.now) {
  let last = -Infinity;
  return (): boolean => {
    const t = now();
    if (t - last < windowMs) return false;
    last = t;
    return true;
  };
}
