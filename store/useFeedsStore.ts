import { CACHE_TTL_MS } from "@/assets/constants/common.constant";
import { Delete, Get, Patch, Post } from "@/lib/httpMethods";
import { createDebouncedStorage } from "@/lib/debouncedStorage";
import { dedupeFeeds, isFeedCacheFresh, persistableFeeds } from "@/lib/feedCache";
import { createInFlightGuard } from "@/lib/inFlightGuard";
import { createLikeCoordinator, isLikedBy, withLiked } from "@/lib/likeSync";
import { isCommentAlreadyGone, reconcileConfirmedComment, removeCommentTree, sameCommentIds } from "@/lib/commentReconcile";
import { FEED_PAGE_SIZE, mergeFeedPage } from "@/lib/feedPaging";
import { hasVoted, revertVote } from "@/lib/pollVote";
import { zustandStorage } from "@/lib/storage";
import { ReportItem } from "@/types/business.type";
import { FeedItem, FeedsState, RsvpUser } from "@/types/feeds.type";
import { AppState } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// One like request per post at a time: rapid taps on the heart can't fire duplicate toggles.
// Applies `fn` to the likes of this feed wherever it is held (home feed, profile feeds, detail), so
// every screen showing it stays in step without a refetch.
const patchLikes = (feedId: string, fn: (likes: any[]) => any[]) => {
    const upd = (f: any) => (f && f._id === feedId ? { ...f, likes: fn(f.likes || []) } : f);
    useFeedsStore.setState((state) => ({
        feeds: state.feeds.map(upd),
        feedsByUser: state.feedsByUser.map(upd),
        feedItem: upd(state.feedItem),
    }));
};
const likeUsers = new Map<string, string>();
const likeCoordinator = createLikeCoordinator<{ success: boolean; feed?: { likes?: any[] } }>({
    send: async (feedId, liked) => {
        const res = await Patch<{ success: boolean; feed?: { likes?: any[] } }>(`/api/feed/${feedId}/like`, { liked });
        if (!res?.success) throw new Error("Failed to update like");
        return res;
    },
    onConfirmed: (feedId, _liked, res, isLatest) => {
        // Server list is truth — but only apply it when no newer tap is pending, or it would
        // briefly undo the user's latest optimistic state.
        if (isLatest && Array.isArray(res.feed?.likes)) patchLikes(feedId, () => res.feed!.likes!);
    },
    onFailed: (feedId, confirmedLiked) => {
        const uid = likeUsers.get(feedId);
        if (uid) patchLikes(feedId, (likes) => withLiked(likes, uid, confirmedLiked));
        useFeedsStore.setState({ error: "Failed to update like" });
    },
});

const markComment = (fid: string, id: string, patch: any) =>
    useFeedsStore.setState((state) => ({
        feeds: state.feeds.map((f) =>
            f._id === fid ? { ...f, comments: (f.comments || []).map((c: any) => (c._id === id ? { ...c, ...patch } : c)) } : f,
        ),
    }));
// Failure keeps the row (flagged) so the user can retry; success swaps in the server list.
const sendComment = async (fid: string, id: string, payload: any) => {
    try {
        const response = await Post<{ success: boolean; comments?: any[]; comment?: any }>(`/api/feed/comment/${fid}`, payload);
        if (!response?.success) throw new Error("Failed to add comment");
        if (response.comment?._id) {
            // Lean answer: swap only THIS pending row for the server's comment (real id + timestamp). Other
            // people's comments keep arriving through comment sync; nothing else in the feed is touched.
            useFeedsStore.setState((state) => ({
                feeds: state.feeds.map((f) =>
                    f._id === fid ? { ...f, comments: reconcileConfirmedComment(f.comments as any[], id, response.comment) } : f,
                ),
            }));
        } else if (Array.isArray(response.comments)) {
            // Older server: it returns the whole thread.
            useFeedsStore.setState((state) => ({
                feeds: state.feeds.map((f) => (f._id === fid ? { ...f, comments: response.comments } : f)),
            }));
        } else {
            throw new Error("Failed to add comment");
        }
    } catch (error) {
        console.error("Failed to add comment:", error);
        markComment(fid, id, { pending: false, failed: true, retryPayload: payload });
        useFeedsStore.setState({ error: "Failed to add comment" });
    }
};

// Persisting the whole feed list on every tap (twice per like: optimistic + server result) blocked
// the JS thread with a large JSON.stringify + storage write. Coalesce writes: latest state wins.
const commentSyncGuard = createInFlightGuard();
const commentDeleteGuard = createInFlightGuard();
// A rejected write is caught (never an unhandled rejection) and pending state is flushed when the
// app leaves the foreground, so the last second of changes is not lost if the OS then kills it.
const debouncedFeedStorage = createDebouncedStorage(zustandStorage, 1500);
AppState.addEventListener("change", (state) => {
    if (state !== "active") debouncedFeedStorage.flush();
});

// Event items are exempt from the age rule (the server's feed query decides which
// events show, so ongoing/completed ones stay) — see lib/feedCache.ts.
// Posts never expire by age; the cache only de-duplicates (see lib/feedCache.ts).
const pruneExpiredFeeds = (feeds: FeedItem[]) => dedupeFeeds(feeds);

const mergeFeeds = (cached: FeedItem[], latest: FeedItem[]) => {
    const byId = new Map<string, FeedItem>();
    [...latest, ...cached].forEach((feed) => {
        if (feed?._id && !byId.has(feed._id)) byId.set(feed._id, feed);
    });
    return [...byId.values()].sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return bTime - aTime;
    });
};

export const useFeedsStore = create<FeedsState>()(
    persist(
        (set, get) => ({
            feeds: [],
            loading: false,
            error: null,
            feedsByUser: [],
            lastFetchedAt: null,
            cachedSocietyId: null,
            feedsNextCursor: null,
            feedsHasMore: false,
            loadingMoreFeeds: false,

            isCacheValid: (societyId: string) => {
                const { cachedSocietyId, feeds, lastFetchedAt } = get();
                if (!cachedSocietyId || feeds.length === 0) return false;
                if (cachedSocietyId !== societyId) return false;
                // Only decides whether to refetch (based on fetch time); never hides old posts.
                return isFeedCacheFresh(lastFetchedAt, CACHE_TTL_MS);
            },

            fetchFeedsBySociety: async (societyId: string, force = false) => {
                // Use cache if valid and not forced
                if (!force && get().isCacheValid(societyId)) return;

                const cachedFeeds = get().cachedSocietyId === societyId
                    ? pruneExpiredFeeds(get().feeds)
                    : [];
                if (cachedFeeds.length !== get().feeds.length) {
                    set({ feeds: cachedFeeds });
                }
                set({ loading: true, error: null });
                try {
                    const response = await Get<{ code: number; feeds: FeedItem[]; hasMore?: boolean; nextCursor?: string | null }>(
                        `/api/feed/getfeeds/${societyId}?limit=${FEED_PAGE_SIZE}`,
                    );
                    if (response?.code === 200) {
                        set({
                            // Paging: an older server ignores `limit` and sends no cursor, which simply means "no more pages".
                            feedsNextCursor: response.nextCursor ?? null,
                            feedsHasMore: Boolean(response.hasMore && response.nextCursor),
                            loadingMoreFeeds: false,
                            // Cache = last successful API response (cancelled events and
                            // registration-closed upcoming ones are excluded by the server;
                            // ongoing/completed events are kept and shown disabled).
                            feeds: pruneExpiredFeeds(Array.isArray(response.feeds) ? response.feeds : []),
                            loading: false,
                            lastFetchedAt: Date.now(),   // ← stamp the cache
                            cachedSocietyId: societyId,
                        });
                    } else {
                        set({ error: "Failed to fetch feeds", loading: false });
                    }
                } catch {
                    set({ error: "Failed to fetch feeds", loading: false });
                }
            },

            // Older page of the Home feed (infinite scroll). One request at a time; a page that overlaps what we
            // already hold (e.g. a post created meanwhile) is merged without duplicates. Failure is silent and the
            // user can simply scroll again: nothing already on screen is touched.
            loadMoreFeeds: async (societyId: string) => {
                const { feedsHasMore, feedsNextCursor, loadingMoreFeeds, cachedSocietyId } = get();
                if (!feedsHasMore || !feedsNextCursor || loadingMoreFeeds || cachedSocietyId !== societyId) return;
                set({ loadingMoreFeeds: true });
                try {
                    const response = await Get<{ code: number; feeds: FeedItem[]; hasMore?: boolean; nextCursor?: string | null }>(
                        `/api/feed/getfeeds/${societyId}?limit=${FEED_PAGE_SIZE}&before=${encodeURIComponent(feedsNextCursor)}`,
                    );
                    if (response?.code === 200 && Array.isArray(response.feeds) && get().cachedSocietyId === societyId) {
                        set((state) => ({
                            feeds: mergeFeedPage(state.feeds, pruneExpiredFeeds(response.feeds)),
                            feedsNextCursor: response.nextCursor ?? null,
                            feedsHasMore: Boolean(response.hasMore && response.nextCursor),
                            loadingMoreFeeds: false,
                        }));
                    } else {
                        set({ loadingMoreFeeds: false });
                    }
                } catch {
                    set({ loadingMoreFeeds: false });
                }
            },

            getFeedsByUserId: async (userId: string) => {
                set({ loading: true, error: null });
                try {
                    const response = await Get<{ success: boolean; feeds: FeedItem[] }>(
                        `/api/feed/user/${userId}`,
                    );
                    if (response?.success) {
                        set({ feedsByUser: response.feeds, loading: false });
                    } else {
                        set({ error: "Failed to fetch user feeds", loading: false });
                    }
                } catch {
                    set({ error: "Failed to fetch user feeds", loading: false });
                }
            },
            setFeedsByUser: (feeds: FeedItem[]) => {
                set({ feedsByUser: feeds });
            },
            createFeed: async (feed: Partial<FeedItem>) => {
                set({ loading: true, error: null });
                try {
                    const response = await Post<{
                        code: number;
                        feed: FeedItem;
                        success: boolean;
                    }>(`/api/feed/create`, feed);
                    if (response?.code === 201 && response.success) {
                        set((state) => {
                            const tempFeedIndex = state.feeds.findIndex((f) =>
                                f._id.startsWith("temp-"),
                            );
                            if (tempFeedIndex !== -1) {
                                const tempFeed = state.feeds[tempFeedIndex];
                                const mergedFeed = {
                                    ...response.feed,
                                    user:
                                        typeof response.feed.user === "string" &&
                                            typeof tempFeed.user === "object"
                                            ? tempFeed.user
                                            : response.feed.user,
                                };
                                const newFeeds = [...state.feeds];
                                newFeeds[tempFeedIndex] = mergedFeed;
                                return { feedItem: mergedFeed, feeds: newFeeds, loading: false };
                            } else {
                                return {
                                    feedItem: response.feed,
                                    feeds: [response.feed, ...state.feeds],
                                    loading: false,
                                };
                            }
                        });
                    } else {
                        // Drop the optimistic temp item — leaving it in place made
                        // a failed create look successful until the next real
                        // fetch silently replaced the list without it.
                        const message = (response as any)?.message || "Failed to create feed";
                        set((state) => ({
                            feeds: state.feeds.filter((f) => !f._id.startsWith("temp-")),
                            error: message,
                            loading: false,
                        }));
                        throw new Error(message);
                    }
                } catch (err) {
                    set((state) => ({
                        feeds: state.feeds.filter((f) => !f._id.startsWith("temp-")),
                        error: "Failed to create feed",
                        loading: false,
                    }));
                    throw err;
                }
            },
            addFeedOptimistically: (feed: FeedItem) => {
                set((state) => ({ feeds: [feed, ...state.feeds] }));
            },
            // Optimistic like/unlike: the icon and count flip synchronously; the request runs behind
            // lib/likeSync's per-item coordinator (one in flight, final state = last tap, rollback to
            // the last confirmed state on failure). Rejects once after rolling back so the caller can
            // show feedback.
            toggleLike: (feedId: string, userId: string) => {
                const feed =
                    get().feeds.find((f) => f._id === feedId) ??
                    get().feedsByUser.find((f) => f._id === feedId) ??
                    (get().feedItem?._id === feedId ? get().feedItem : undefined);
                if (!feed) return Promise.resolve();
                const was = isLikedBy(feed.likes as any, userId);
                likeUsers.set(feedId, userId);
                patchLikes(feedId, (likes) => withLiked(likes, userId, !was));
                return likeCoordinator.request(feedId, !was, was);
            },
            getFeedById: async (feedId: string) => {
                set({ loading: true, error: null });
                try {
                    const response = await Get<{ code: number; feed: FeedItem }>(
                        `/api/feed/getFeed/${feedId}`,
                    );
                    if (response?.code === 200) {
                        set({ feedItem: response.feed, loading: false });
                    } else {
                        set({ error: "Failed to fetch feeds", loading: false });
                    }
                } catch {
                    set({ error: "Failed to fetch feeds", loading: false });
                }
            },
            updateFeed: async (feedId: string, data: Partial<FeedItem>) => {
                set({ loading: true, error: null });
                try {
                    const response = await Patch<{ code: number; feed: FeedItem }>(
                        `/api/feed/update/${feedId}`,
                        data,
                    );
                    if (response?.code === 200) {
                        set({ feedItem: response.feed, loading: false });
                    } else {
                        set({ error: "Failed to update feed", loading: false });
                    }
                } catch (error) {
                    console.error("Feed update error:", error);
                    set({ error: "Failed to update feed", loading: false });
                }
            },
            // Local-only removal (no API call) for items the server already deleted/cancelled
            // through another endpoint (events); also prunes the persisted cache.
            pruneFeedLocal: ({ feedId, eventId }: { feedId?: string; eventId?: string | number }) => {
                const hit = (f: FeedItem) =>
                    (feedId != null && f._id === feedId) ||
                    (eventId != null && String(f.mysqlEventId) === String(eventId));
                set((state) => ({
                    feeds: state.feeds.filter((f) => !hit(f)),
                    feedsByUser: state.feedsByUser.filter((f) => !hit(f)),
                }));
            },
            removeFeed: async (feedId: string) => {
                try {
                    const response = await Delete<{ success: boolean; message: string }>(
                        `/api/feed/${feedId}`,
                    );
                    if (response?.success) {
                        set((state) => ({
                            feeds: state.feeds.filter((f) => f._id !== feedId),
                            feedsByUser: state.feedsByUser.filter((f) => f._id !== feedId),
                            error: null,
                        }));
                        return true;
                    }
                    set({ error: response?.message || "Failed to delete feed" });
                    return false;
                } catch (error) {
                    console.error("Feed deletion error:", error);
                    set({ error: error instanceof Error ? error.message : "Failed to delete feed" });
                    return false;
                }
            },
            addComment: async (feedId, comment) => {
                // Optimistic: the comment shows immediately as a temp row, then is swapped for the
                // server's list. On failure the row stays, flagged `failed`, with Retry / Remove.
                const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                const userId = comment?.userId ?? comment?.user?._id;
                const tempComment = {
                    _id: tempId,
                    user: comment?.user ?? { _id: userId },
                    text: comment?.text,
                    parentCommentId: comment?.parentCommentId ?? null,
                    createdAt: new Date().toISOString(),
                    pending: true,
                };
                set((state) => ({
                    feeds: state.feeds.map((f) =>
                        f._id === feedId ? { ...f, comments: [...(f.comments || []), tempComment] } : f,
                    ),
                }));
                const payload = {
                    userId,
                    text: comment?.text,
                    // Idempotency key: a manual Retry re-sends the SAME clientId, so if the first request actually
                    // reached the server (response lost) the server returns that comment instead of adding a second.
                    clientId: tempId,
                    // Ask for the lean answer (just this comment). Servers that do not know the flag ignore it.
                    lean: true,
                    ...(comment?.parentCommentId ? { parentCommentId: comment.parentCommentId } : {}),
                };
                await sendComment(feedId, tempId, payload);
            },
            // Re-sends a failed comment in place (same temp row, so a retry can never double-post).
            retryComment: async (feedId, tempId) => {
                const row = get().feeds.find((f) => f._id === feedId)?.comments?.find((c: any) => c._id === tempId) as any;
                if (!row?.failed || !row.retryPayload) return;
                markComment(feedId, tempId, { pending: true, failed: false });
                await sendComment(feedId, tempId, row.retryPayload);
            },
            discardComment: (feedId, tempId) =>
                set((state) => ({
                    feeds: state.feeds.map((f) =>
                        f._id === feedId ? { ...f, comments: (f.comments || []).filter((c: any) => c._id !== tempId) } : f,
                    ),
                })),
            // Deletes a posted comment (the server checks ownership / moderation scope). The row and its replies leave
            // the store only after the server confirmed, so the count and the list never run ahead of the backend.
            // Rejects with the server's message on failure; a second call for the same comment while one is in flight
            // is ignored. An unsent (pending/failed) row exists only locally and is simply discarded.
            deleteComment: async (feedId, commentId) => {
                const row = get().feeds.find((f) => f._id === feedId)?.comments?.find((c: any) => c._id === commentId) as any;
                if (row?.pending || row?.failed) {
                    get().discardComment(feedId, commentId);
                    return;
                }
                await commentDeleteGuard.run(`${feedId}:${commentId}`, async () => {
                    try {
                        await Delete(`/api/feed/comment/${feedId}/${commentId}`);
                    } catch (e: any) {
                        // Already deleted elsewhere (owner on another device, a moderator): drop it locally too.
                        if (!isCommentAlreadyGone(e)) throw e;
                    }
                    set((state) => ({
                        feeds: state.feeds.map((f) =>
                            f._id === feedId
                                ? { ...f, comments: removeCommentTree(f.comments as any[], commentId) }
                                : f,
                        ),
                    }));
                });
            },
            // Pulls only this thread's comments (other users' new comments) without rebuilding the feed.
            // Skipped while one of our own optimistic comments is in flight so it can't be clobbered or
            // duplicated; the POST response replaces the list when it lands. Returns false on failure.
            syncComments: async (feedId) => {
                const r = await commentSyncGuard.run(feedId, async () => {
                    const current = get().feeds.find((f) => f._id === feedId);
                    if (!current || (current.comments || []).some((c: any) => c.pending || c.failed)) return true;
                    const response = await Get<{ success: boolean; comments: any[] }>(`/api/feed/comment/${feedId}`);
                    if (!response?.success || !Array.isArray(response.comments)) return false;
                    // Nothing new: skip the write (it would re-render the whole Home list while the sheet opens).
                    const latest = get().feeds.find((f) => f._id === feedId);
                    if (latest && sameCommentIds(latest.comments, response.comments)) return true;
                    set((state) => ({
                        feeds: state.feeds.map((f) => {
                            if (f._id !== feedId) return f;
                            // A comment posted while this request was in flight must survive.
                            if ((f.comments || []).some((c: any) => c.pending || c.failed)) return f;
                            const same =
                                (f.comments || []).length === response.comments.length &&
                                (f.comments || []).every((c: any, i: number) => c._id === response.comments[i]._id);
                            return same ? f : { ...f, comments: response.comments };
                        }),
                    }));
                    return true;
                });
                return r ?? true;
            },
            addReply: (feedId, commentId, reply) =>
                set((state) => ({
                    feeds: state.feeds.map((f) =>
                        f._id === feedId
                            ? {
                                ...f,
                                comments: (f.comments || []).map((c: any) =>
                                    c._id === commentId
                                        ? { ...c, replies: [...(c.replies || []), reply] }
                                        : c,
                                ),
                            }
                            : f,
                    ),
                })),
            votePoll: async (feedId: string, optionId: string, userId: string) => {
                // Snapshot for revert-on-failure, and guard against a duplicate
                // tap firing a second request while the first is in flight.
                const prevFeed = get().feeds.find((f) => f._id === feedId);
                if (hasVoted(prevFeed?.votes, userId)) return;

                // Optimistic: bump the count AND record "my vote" immediately —
                // components (e.g. Home's PollFeedCard) derive the selected/
                // voted state from `votes`, not just the option counts, so
                // without this the UI visibly waited for the API round-trip.
                set((state) => ({
                    feeds: state.feeds.map((f) => {
                        if (f._id === feedId && f.type === "poll" && f.options) {
                            return {
                                ...f,
                                options: f.options.map((option: any) => {
                                    if (option.id === optionId) {
                                        return { ...option, votes: (option.votes || 0) + 1 };
                                    }
                                    return option;
                                }),
                                votes: [
                                    ...(f.votes || []).filter((v: any) => {
                                        const vid = typeof v.userId === "string" ? v.userId : v.userId?._id ?? v.userId?.toString();
                                        return vid !== userId;
                                    }),
                                    { userId, optionId },
                                ],
                            };
                        }
                        return f;
                    }),
                }));
                try {
                    const response = await Post<{
                        success: boolean;
                        message: string;
                        totalVotes: number;
                        results: {
                            optionId: string;
                            optionName: string;
                            voteCount: number;
                            percentage: number;
                        }[];
                        userVote: { userId: string; optionId: string };
                        code: number;
                    }>(`/api/feed/vote/${feedId}`, { userId, optionId });
                    if (response?.code === 200 && response.success) {
                        set((state) => ({
                            feeds: state.feeds.map((f) => {
                                if (f._id === feedId && f.type === "poll" && f.options) {
                                    return {
                                        ...f,
                                        options: f.options.map((option: any) => {
                                            const result = response.results.find(
                                                (r) => r.optionId === option.id || r.optionName === option.name,
                                            );
                                            if (result) {
                                                return { ...option, votes: result.voteCount, percentage: result.percentage };
                                            }
                                            return option;
                                        }),
                                        totalVotes: response.totalVotes,
                                        votes: [
                                            ...(f.votes || []).filter((v: any) => {
                                                const vid =
                                                    typeof v.userId === "string"
                                                        ? v.userId
                                                        : v.userId?._id ?? v.userId?.toString();
                                                return vid !== userId;
                                            }),
                                            { userId, optionId },
                                        ],
                                    };
                                }
                                return f;
                            }),
                        }));
                    } else {
                        set((state) => ({
                            feeds: state.feeds.map((f) =>
                                f._id === feedId && f.type === "poll" && f.options ? revertVote(f, optionId, prevFeed?.votes) : f,
                            ),
                            error: response?.message || "Failed to submit vote",
                        }));
                    }
                } catch (error) {
                    console.error("Poll voting error:", error);
                    // Roll back the count AND the recorded vote: leaving { userId, optionId } in
                    // `votes` made the guard above reject every retry after a failed request.
                    set((state) => ({
                        feeds: state.feeds.map((f) =>
                            f._id === feedId && f.type === "poll" && f.options ? revertVote(f, optionId, prevFeed?.votes) : f,
                        ),
                        error: "Failed to submit vote",
                    }));
                }
            },
            addOrUpdateRSVP: async (feedId: string, rsvpData: RsvpUser) => {
                set({ loading: true, error: null });
                set((state) => ({
                    feeds: state.feeds.map((f) =>
                        f._id === feedId
                            ? {
                                ...f,
                                rsvps: (f.rsvps || []).map((r) =>
                                    r.userId === rsvpData.userId ? { ...r, ...rsvpData } : r,
                                ),
                            }
                            : f,
                    ),
                    feedItem:
                        state.feedItem?._id === feedId
                            ? {
                                ...state.feedItem,
                                rsvps: (state.feedItem.rsvps || []).map((r) =>
                                    r.userId === rsvpData.userId ? { ...r, ...rsvpData } : r,
                                ),
                            }
                            : state.feedItem,
                }));
                try {
                    const response = await Post<{
                        success: boolean;
                        code: number;
                        rsvps: RsvpUser[];
                        message: string;
                    }>(`/api/feed/rsvp/${feedId}`, rsvpData);
                    // console.log("addOrUpdateRSVP response:", response);
                    if (response?.success && response?.code === 200) {
                        set((state) => ({
                            feeds: state.feeds.map((f) =>
                                f._id === feedId ? { ...f, rsvps: response.rsvps } : f,
                            ),
                            feedItem:
                                state.feedItem?._id === feedId
                                    ? { ...state.feedItem, rsvps: response.rsvps }
                                    : state.feedItem,
                            loading: false,
                        }));
                    } else {
                        set({ error: response?.message || "Failed to add or update RSVP", loading: false });
                    }
                } catch (error) {
                    set({
                        error: error instanceof Error ? error.message : "Failed to add or update RSVP",
                        loading: false,
                    });
                }
            },
            removeRSVP: async (feedId: string, userId: string) => {
                set({ loading: true, error: null });
                try {
                    const response = await Delete<{
                        success: boolean;
                        code: number;
                        message: string;
                        rsvps: RsvpUser[];
                        registeredParticipants: number;
                    }>(`/api/feed/rsvp/${feedId}`, { userId });
                    if (response?.success && response?.code === 200) {
                        set((state) => ({
                            feeds: state.feeds.map((f) =>
                                f._id === feedId
                                    ? { ...f, rsvps: response.rsvps, registeredParticipants: response.registeredParticipants }
                                    : f,
                            ),
                            feedItem:
                                state.feedItem?._id === feedId
                                    ? { ...state.feedItem, rsvps: response.rsvps, registeredParticipants: response.registeredParticipants }
                                    : state.feedItem,
                            loading: false,
                        }));
                    } else {
                        set({ error: response?.message || "Failed to remove RSVP", loading: false });
                    }
                } catch (error) {
                    console.error("removeRSVP error:", error);
                    set({
                        error: error instanceof Error ? error.message : "Failed to remove RSVP",
                        loading: false,
                    });
                }
            },
            reportFeed: async (feedId: string, userId: string, reason: string) => {
                set({ loading: true, error: null });
                try {
                    const response = await Post<{
                        success: boolean;
                        code: number;
                        message: string;
                        totalReportCount: number;
                        reports: ReportItem[];
                    }>(`/api/feed/report/${feedId}`, { userId, reason });
                    if (response?.success && response?.code === 200) {
                        set((state) => ({
                            feeds: state.feeds.map((f) =>
                                f._id === feedId
                                    ? { ...f, report: response.reports, totalReportCount: response.totalReportCount }
                                    : f,
                            ),
                            feedItem:
                                state.feedItem?._id === feedId
                                    ? { ...state.feedItem, report: response.reports, totalReportCount: response.totalReportCount }
                                    : state.feedItem,
                            loading: false,
                        }));
                    } else {
                        const errorMsg = response?.message || "Failed to report feed";
                        set({ error: errorMsg, loading: false });
                        throw new Error(errorMsg);
                    }
                } catch (error) {
                    const errorMsg = error instanceof Error ? error.message : "Failed to report feed";
                    set({ error: errorMsg, loading: false });
                    throw error;
                }
            },
            // Centralized report API — targetId/targetType per backend contract.
            // JWT identifies the reporter; no userId/feedId in the payload.
            reportComment: async (_feedId: string, commentId: string, _userId: string, reason: string) => {
                set({ loading: true, error: null });
                try {
                    await Post<{ id: number }>("/api/reports", {
                        targetType: "COMMENT",
                        targetId: commentId,
                        reason,
                    });
                    set({ loading: false });
                } catch (error) {
                    const errorMsg = error instanceof Error ? error.message : "Failed to report comment";
                    set({ error: errorMsg, loading: false });
                    throw error;
                }
            },
            addReview: async (feedId: string, reviewData: { userId: string; rating: number; comment: string }) => {
                set({ loading: true, error: null });
                try {
                    const response = await Post<{
                        success: boolean;
                        code: number;
                        message: string;
                        reviews: any[];
                    }>(`/api/feed/review/${feedId}`, reviewData);
                    if (response?.success && response?.code === 200) {
                        set((state) => ({
                            feeds: state.feeds.map((f) =>
                                f._id === feedId ? { ...f, reviews: response.reviews } : f,
                            ),
                            feedItem:
                                state.feedItem?._id === feedId
                                    ? { ...state.feedItem, reviews: response.reviews }
                                    : state.feedItem,
                            loading: false,
                        }));
                    } else {
                        set({ error: response?.message || "Failed to add review", loading: false });
                    }
                } catch (error) {
                    const errorMsg = error instanceof Error ? error.message : "Failed to add review";
                    set({ error: errorMsg, loading: false });
                    throw error;
                }
            },
            clear: () => set({
                feeds: [],
                feedItem: undefined,
                feedsByUser: [],
                loading: false,
                error: null,
                lastFetchedAt: null,
                cachedSocietyId: null,
                feedsNextCursor: null,
                feedsHasMore: false,
                loadingMoreFeeds: false,
            }),
        }),
        {
            name: "feeds-store",
            // Use the shared adapter, not AsyncStorage directly — it guards the
            // `window is not defined` throw on web/SSR.
            storage: createJSONStorage(() => debouncedFeedStorage),
            partialize: (state) => ({
                // Only the newest page is written to disk; the full list stays in memory.
                feeds: persistableFeeds(state.feeds),
                lastFetchedAt: state.lastFetchedAt,
                cachedSocietyId: state.cachedSocietyId,
            }),
            onRehydrateStorage: () => (state, err) => {
                if (state) {
                    const feeds = pruneExpiredFeeds(state.feeds);
                    if (feeds.length !== state.feeds.length) {
                        useFeedsStore.setState({ feeds });
                    }
                }
                if (err) console.warn("Feeds store hydration error", err);
            },
        }
    )
);
