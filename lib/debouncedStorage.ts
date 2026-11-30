/**
 * Write-coalescing wrapper around a Zustand StateStorage: the latest value for
 * a key wins and is written once after `delayMs` of quiet. Pure (the base
 * storage is injected) so it can be unit tested under node.
 *
 *  - a failed write is swallowed (reported to `onError`) instead of becoming an
 *    unhandled promise rejection;
 *  - `flush()` writes any pending value right now (call it when the app goes to
 *    the background, so the last few seconds of changes are not lost).
 */
export type DebouncedStorage = {
  getItem: (name: string) => string | null | Promise<string | null>;
  setItem: (name: string, value: string) => void;
  removeItem: (name: string) => unknown;
  flush: () => void;
};

type BaseStorage = {
  getItem: (name: string) => string | null | Promise<string | null>;
  setItem: (name: string, value: string) => unknown;
  removeItem: (name: string) => unknown;
};

export function createDebouncedStorage(
  base: BaseStorage,
  delayMs = 1500,
  onError: (error: unknown) => void = (e) => console.warn("[debouncedStorage] write failed", e),
): DebouncedStorage {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { name: string; value: string } | null = null;

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const flush = () => {
    clearTimer();
    const job = pending;
    pending = null;
    if (!job) return;
    try {
      Promise.resolve(base.setItem(job.name, job.value)).catch(onError);
    } catch (e) {
      onError(e);
    }
  };

  return {
    getItem: (name) => base.getItem(name),
    setItem: (name, value) => {
      pending = { name, value };
      clearTimer();
      timer = setTimeout(flush, delayMs);
    },
    removeItem: (name) => {
      // A removed key must not be resurrected by a write that was still waiting.
      if (pending?.name === name) {
        pending = null;
        clearTimer();
      }
      return base.removeItem(name);
    },
    flush,
  };
}
