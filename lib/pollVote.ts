/**
 * Pure helpers for optimistic poll voting (used by store/useFeedsStore.ts).
 * A vote is recorded in `feed.votes` as { userId, optionId }; `hasVoted` is the
 * guard that stops a second request while one is in flight (and after success),
 * so a FAILED vote must be fully rolled back or the user can never retry.
 */

type Vote = { userId?: unknown; optionId?: unknown };
type PollOption = { id?: unknown; votes?: number };

/** The voter's id whether `userId` is a string, a populated object or an ObjectId-like. */
export const voterId = (v: Vote | null | undefined): string | undefined => {
  const u = v?.userId;
  if (typeof u === "string") return u;
  if (typeof u !== "object" || u === null) return undefined;
  const populated = u as { _id?: unknown; toString?: () => string };
  return typeof populated._id === "string" ? populated._id : populated.toString?.();
};

export const hasVoted = (votes: Vote[] | undefined, userId: string): boolean =>
  (votes ?? []).some((v) => voterId(v) === userId);

/**
 * Undoes an optimistic vote: decrements the chosen option's count (never below
 * zero) and restores `votes` to what it was before the tap.
 */
export function revertVote<T extends { options?: PollOption[]; votes?: Vote[] }>(
  feed: T,
  optionId: string,
  previousVotes: Vote[] | undefined,
): T {
  return {
    ...feed,
    options: (feed.options ?? []).map((option) =>
      option.id === optionId ? { ...option, votes: Math.max((option.votes || 1) - 1, 0) } : option,
    ),
    votes: previousVotes ?? [],
  };
}
