/**
 * Optimistic like coordination, shared by every like surface (feed items and event details).
 *
 * The UI flips instantly; this serialises the network side per key so that rapid taps can never
 * race: at most one request per key is in flight, taps made meanwhile only update the *latest
 * intent*, and once a request lands the coordinator sends one more if the intent has moved on.
 * The final server state therefore always equals the user's last tap, a stale response never
 * overrides a newer intent, and a failure rolls back to the last server-confirmed state.
 */

type Entry = { desired: boolean; confirmed: boolean };

export type LikeCoordinatorOptions<R> = {
  /** Idempotent: ask the server for this end state. */
  send: (key: string, liked: boolean) => Promise<R>;
  /** A request landed. `isLatest` is false when the user has tapped again since it was sent. */
  onConfirmed: (key: string, liked: boolean, result: R, isLatest: boolean) => void;
  /** A request failed: roll the UI back to `confirmedLiked`. */
  onFailed: (key: string, confirmedLiked: boolean, error: unknown) => void;
};

export function createLikeCoordinator<R>(opts: LikeCoordinatorOptions<R>) {
  const entries = new Map<string, Entry>();

  async function drain(key: string, e: Entry) {
    try {
      while (e.confirmed !== e.desired) {
        const target = e.desired;
        const result = await opts.send(key, target);
        e.confirmed = target;
        opts.onConfirmed(key, target, result, e.desired === target);
      }
    } catch (err) {
      const back = e.confirmed;
      entries.delete(key);
      opts.onFailed(key, back, err);
      throw err;
    }
    entries.delete(key);
  }

  return {
    /**
     * Record the user's intent. `previousLiked` is the state before this tap (the last confirmed
     * state if nothing is in flight). Resolves when the chain started by this call settles; calls
     * that join an in-flight chain resolve immediately, so one failure surfaces exactly once.
     */
    request(key: string, liked: boolean, previousLiked: boolean): Promise<void> {
      const running = entries.get(key);
      if (running) {
        running.desired = liked;
        return Promise.resolve();
      }
      const e: Entry = { desired: liked, confirmed: previousLiked };
      entries.set(key, e);
      return drain(key, e);
    },
    isPending: (key: string) => entries.has(key),
    clear: () => entries.clear(),
  };
}

type LikeRef = string | { _id?: string };
const idOf = (l: LikeRef) => (typeof l === "string" ? l : l?._id);

export const isLikedBy = (likes: LikeRef[] | undefined | null, userId: string) =>
  !!likes && likes.some((l) => idOf(l) === userId);

/** Returns `likes` with `userId` present exactly once (liked) or absent (unliked). Never duplicates. */
export function withLiked<T extends LikeRef>(likes: T[] | undefined | null, userId: string, liked: boolean): T[] {
  const rest = (likes ?? []).filter((l) => idOf(l) !== userId);
  return liked ? [...rest, userId as unknown as T] : rest;
}

/** Count adjustment that can never go below zero. */
export const adjustCount = (count: number, delta: 1 | -1) => Math.max(0, (Number.isFinite(count) ? count : 0) + delta);
