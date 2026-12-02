/**
 * Reconcile an optimistic (pending) comment with the server's answer, touching ONLY that one row.
 * - the temp row is swapped in place for the server comment (real id + server timestamp), keeping its position;
 * - if the same server comment is already in the list (it arrived through comment sync first) the temp row is
 *   simply dropped, so the comment can never appear twice;
 * - anything else in the thread is left exactly as it is.
 */
export type CommentLike = { _id: string; [k: string]: any };

/** True when both lists hold the same comments in the same order (by id). A sync that finds nothing new must
 * not write to the store: a write swaps the whole `feeds` array and re-renders every Home subscriber. */
export const sameCommentIds = (a: CommentLike[] | undefined | null, b: CommentLike[] | undefined | null): boolean => {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((c, i) => c._id === y[i]._id);
};

export function reconcileConfirmedComment<T extends CommentLike>(list: T[] | undefined | null, tempId: string, server: T): T[] {
  const items = list ?? [];
  const alreadyThere = items.some((c) => c._id === server._id && c._id !== tempId);
  if (alreadyThere) return items.filter((c) => c._id !== tempId);
  if (!items.some((c) => c._id === tempId)) return items; // temp row was removed by the user meanwhile: do not resurrect it
  // Keep the client's own `user` when the server did not resolve a display name (e.g. a business-only profile), so the
  // author's name never flashes blank between the pending row and the next comment sync.
  return items.map((c) =>
    c._id === tempId ? { ...server, user: server.user?.fullName ? server.user : (c.user ?? server.user), pending: false } : c,
  );
}

/** The thread after deleting `commentId`: that comment and every reply to it (replies are one level deep) are gone. */
export const removeCommentTree = <T extends CommentLike>(list: T[] | undefined | null, commentId: string): T[] =>
  (list ?? []).filter((c) => c._id !== commentId && String(c.parentCommentId ?? "") !== commentId);

/** Number of top-level comments — what the card and the sheet header show as the comment count. */
export const topLevelCommentCount = (list: CommentLike[] | undefined | null): number =>
  (list ?? []).filter((c) => !c.parentCommentId).length;

/** A failed delete that really means "already gone": only the server's own "Comment not found" 404 — never a bare 404
 * (e.g. a backend that does not have the route yet), which must surface as a failure. */
export const isCommentAlreadyGone = (e: { status?: number; message?: string } | null | undefined): boolean =>
  e?.status === 404 && e?.message === "Comment not found";
