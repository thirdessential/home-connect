/**
 * Safe programmatic scrolling for FlatList. The index is always re-validated against the list's
 * *current* length at the moment of scrolling (not when it was computed), because data can shrink
 * between the two (optimistic rollback, delete, filter, refresh).
 */

export type ScrollableList = {
  scrollToIndex: (p: { index: number; animated?: boolean; viewPosition?: number }) => void;
  scrollToOffset: (p: { offset: number; animated?: boolean }) => void;
};

export function isValidIndex(index: unknown, length: number): index is number {
  return typeof index === "number" && Number.isInteger(index) && index >= 0 && index < length;
}

type Options = { animated?: boolean; viewPosition?: number };

/** Scroll only if the list is mounted and `index` is valid for the current data. Returns whether it scrolled. */
export function safeScrollToIndex(
  list: ScrollableList | null | undefined,
  getLength: () => number,
  index: number,
  opts: Options = {},
): boolean {
  if (!list || !isValidIndex(index, getLength())) return false;
  list.scrollToIndex({ index, animated: opts.animated ?? true, viewPosition: opts.viewPosition });
  return true;
}

export const MAX_SCROLL_RETRIES = 3;

export type ScrollFailInfo = { index: number; averageItemLength: number };

/**
 * Builds an `onScrollToIndexFailed` handler: jumps near the row, then retries after layout, at most
 * MAX_SCROLL_RETRIES times per target index, revalidating each time. `schedule` is injectable for tests.
 */
export function createScrollFailedHandler(
  getList: () => ScrollableList | null | undefined,
  getLength: () => number,
  opts: Options = {},
  schedule: (fn: () => void) => void = (fn) => {
    requestAnimationFrame(() => requestAnimationFrame(fn));
  },
) {
  let attempts = 0;
  let lastIndex = -1;
  return (info: ScrollFailInfo) => {
    if (info.index !== lastIndex) {
      lastIndex = info.index;
      attempts = 0;
    }
    if (attempts >= MAX_SCROLL_RETRIES) return;
    attempts += 1;
    const list = getList();
    if (!list || !isValidIndex(info.index, getLength())) return;
    list.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
    schedule(() => {
      safeScrollToIndex(getList(), getLength, info.index, opts);
    });
  };
}
