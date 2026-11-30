/**
 * Reconcile an optimistic (pending) comment with the server's answer, touching ONLY that one row.
 * - the temp row is swapped in place for the server comment (real id + server timestamp), keeping its position;
 * - if the same server comment is already in the list (it arrived through comment sync first) the temp row is
 *   simply dropped, so the comment can never appear twice;
 * - anything else in the thread is left exactly as it is.
 */
export type CommentLike = { _id: string; [k: string]: any };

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
