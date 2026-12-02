import { safeScrollToIndex, createScrollFailedHandler } from "@/lib/safeScroll";
import FormSheetModal from "@/components/modals/FormSheetModal";
import ReportModal from "@/components/modals/ReportModal";
import ConfirmationModal from "@/components/modals/ConfirmationModal";
import { usePermissions } from "@/hooks/usePermissions";
import { UserRole } from "@/types/roles";
import { Flag, Trash2 } from "lucide-react-native";
import UserAvatar from "@/components/UI/UserAvatar";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { HomeFeedComment } from "@/types/homeFeed.type";
import { Ionicons } from "@expo/vector-icons";
import { useToast } from "@/components/common/Toast";
import { hapticLight } from "@/lib/haptics";
import { useCommentsSync } from "@/hooks/useCommentsSync";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputInstance,
} from "react-native";

/** Characters (not words) — mirrors FEED_COMMENT_MAX on the server. */
const MAX_CHARS = 200;
// Code-point aware so emoji count once, matching the backend's [...text].length.
const clampChars = (v: string) => {
  const chars = Array.from(v);
  return chars.length > MAX_CHARS ? chars.slice(0, MAX_CHARS).join("") : v;
};
const charCount = (v: string) => Array.from(v).length;

type Props = {
  visible: boolean;
  onClose: () => void;
  comments: HomeFeedComment[];
  onSubmit: (text: string, parentCommentId?: string) => Promise<void>;
  onRetry?: (id: string) => void;
  onDiscard?: (id: string) => void;
  /** Deletes a posted comment (and its replies); rejects with a user-facing message on failure. */
  onDelete?: (id: string) => Promise<void>;
  feedId?: string; // needed to report an individual comment
};

/** Comment thread + composer. Submission is delegated to the caller. */
export default function CommentsSheet({ visible, onClose, comments, onSubmit, feedId, onRetry, onDiscard, onDelete }: Props) {
  const t = useTheme();
  const { showToast } = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; author: string } | null>(null);
  const currentUserId = useUserStore((st) => st.user?._id);
  const [reportCommentId, setReportCommentId] = useState<string | null>(null);
  // ⋮ menu target and delete-confirmation target. Authors get Delete on their own comments/replies; other people's
  // comments keep the direct Report, except for admins, who also get Delete (the server re-checks scope).
  const { hasAnyRole } = usePermissions();
  const isAdmin = hasAnyRole([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  const [menuFor, setMenuFor] = useState<{ id: string; own: boolean } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  // Synchronous lock — `sending` state alone lags a render, so a fast double
  // tap could slip two requests through.
  const submittingRef = useRef(false);

  // First sync of this thread runs in the background; the sheet is already on screen with the cached
  // comments, and only an empty list shows the spinner while that first sync is outstanding.
  const { loading } = useCommentsSync(visible ? (feedId ?? null) : null);

  // Open the keyboard as soon as the sheet appears. The Modal's slide-in animation swallows an
  // immediate focus() on iOS, so iOS focuses from the Modal's onShow instead (see focusOnShow); a
  // fixed 350ms timer used to guess that moment. Android can focus straight away.
  useEffect(() => {
    if (!visible) {
      setText("");
      setReplyTo(null);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (Platform.OS === "android") {
      timers.push(setTimeout(() => inputRef.current?.focus(), 0));
      // Android can focus the field (cursor shows) yet drop the keyboard when the Modal window was not
      // focused yet. If it still is not up shortly after, re-issue the focus once: blur + focus makes
      // the platform request the keyboard again now that the window is ready.
      timers.push(
        setTimeout(() => {
          if (Keyboard.isVisible()) return;
          inputRef.current?.blur();
          inputRef.current?.focus();
        }, 400),
      );
    }
    return () => {
      timers.forEach(clearTimeout);
      // Blur before the Modal's input is torn down so no keyboard event
      // resolves a focused view that no longer exists.
      Keyboard.dismiss();
    };
  }, [visible]);

  // Both platforms: onShow fires once the Modal window is actually up. An Android focus() issued
  // before that (the 0ms timer above) can be dropped, leaving the sheet open without a keyboard.
  const confirmDelete = useCallback(async () => {
    if (!deleteId || !onDelete) return;
    try {
      await onDelete(deleteId);
    } catch (e: any) {
      // The confirm Modal is its own native window above the root toast: close it first, then show the error
      // (a toast shown while it is open would be hidden behind it). The comment stays; the user can retry.
      setDeleteId(null);
      setTimeout(() => showToast(e?.message || "Couldn't delete the comment. Please try again.", "error"), 350);
      return;
    }
    setDeleteId(null); // close first so the modal's own success panel never flashes
    setTimeout(() => showToast("Comment deleted successfully.", "success"), 350);
  }, [deleteId, onDelete, showToast]);

  const focusOnShow = useCallback(() => {
    inputRef.current?.focus();
  }, []);

  const startReply = useCallback((c: HomeFeedComment) => {
    setReplyTo({ id: c.parentId ?? c.id, author: c.author });
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  // Top-level comments, each followed by its replies.
  const rows = useMemo(() => {
    const replies = new Map<string, HomeFeedComment[]>();
    comments.forEach((c) => {
      if (c.parentId) replies.set(c.parentId, [...(replies.get(c.parentId) ?? []), c]);
    });
    return comments
      .filter((c) => !c.parentId)
      .flatMap((c) => [c, ...(replies.get(c.id) ?? [])]);
  }, [comments]);
  const topLevelCount = useMemo(() => comments.filter((c) => !c.parentId).length, [comments]);

  // After the user submits, scroll the new comment (or reply) into view once it shows up in the
  // list. Ids seen before the submit are remembered so only the genuinely new row is targeted, and
  // the flag clears after one scroll — the later temp-id → server-id swap never scrolls again.
  const listRef = useRef<FlatList<HomeFeedComment>>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const awaitingScrollRef = useRef(false);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const onScrollFailed = useMemo(
    () =>
      createScrollFailedHandler(() => listRef.current, () => rowsRef.current.length, { viewPosition: 1 }),
    [],
  );
  useEffect(() => {
    if (awaitingScrollRef.current) {
      const idx = rows.findIndex((r) => !seenIdsRef.current.has(r.id));
      if (idx >= 0) {
        awaitingScrollRef.current = false;
        // Re-validated at scroll time: rows can shrink (optimistic rollback) before the frame runs.
        requestAnimationFrame(() => {
          safeScrollToIndex(listRef.current, () => rowsRef.current.length, idx, { viewPosition: 1 });
        });
      }
    }
    seenIdsRef.current = new Set(rows.map((r) => r.id));
  }, [rows]);

  const handleSend = useCallback(() => {
    const value = text.trim();
    if (!value || submittingRef.current) return;
    submittingRef.current = true;
    hapticLight();
    const parentId = replyTo?.id;
    const prevReply = replyTo;
    seenIdsRef.current = new Set(rows.map((r) => r.id));
    awaitingScrollRef.current = true;
    // Optimistic: the composer clears and the store already shows the comment; the request runs in
    // the background. On failure the draft comes back (unless the user has started a new one).
    setText("");
    setReplyTo(null);
    submittingRef.current = false;
    onSubmit(value, parentId).catch((e: any) => {
      awaitingScrollRef.current = false;
      // Network failures keep a flagged row in the list (Retry / Remove); only a thrown
      // error (e.g. guest block) brings the draft back.
      setText((cur) => (cur ? cur : value));
      setReplyTo((cur) => cur ?? prevReply);
      showToast(e?.message || "Couldn't post. Please try again.", "error");
    });
  }, [text, onSubmit, replyTo, showToast, rows]);

  // The sheet stays mounted and only `visible` toggles, so the native Modal runs its own slide-out and
  // a quick close/reopen reuses the same window. (Returning null here unmounted the Modal mid-keyboard,
  // with no exit animation, which is how a half-open sheet / residual overlay was left behind.)

  // FormSheetModal's default body is a ScrollView. A FlatList inside that
  // triggers "VirtualizedLists should never be nested inside plain
  // ScrollViews" — so this uses `scroll={false}` (the modal's own escape
  // hatch for exactly this case) and puts the composer in `footer`, which
  // renders as a sibling below the body, not inside it.
  const composer = (
    <View>
      {/* Reply banner + character counter share one row ABOVE the input, so nothing sits between the
          input and the keyboard. */}
      <View style={styles.replyBanner}>
        <Text style={[styles.replyText, { color: t.colors.textSecondary }]} numberOfLines={1}>
          {replyTo ? `Replying to ${replyTo.author}` : ""}
        </Text>
        {replyTo && (
          <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={8} style={styles.replyClose}>
            <Ionicons name="close-circle" size={16} color={t.colors.textSecondary} />
          </TouchableOpacity>
        )}
        <Text
          style={[
            styles.counter,
            { color: charCount(text) >= MAX_CHARS ? t.colors.brand : t.colors.textSecondary },
          ]}
        >
          {`${charCount(text)}/${MAX_CHARS}`}
        </Text>
      </View>
    <View style={styles.composer}>
      <TextInput
        ref={inputRef}
        // Android: the input asks for focus itself once it is attached to the Modal window, which is
        // reliable; a focus() from JS right after `visible` flips can fire before that window is ready.
        // iOS focuses from onShow (after the slide-in) because autoFocus is swallowed by the animation.
        autoFocus={Platform.OS === "android"}
        value={text}
        onChangeText={(v) => setText(clampChars(v))}
        placeholder={replyTo ? "Write a reply..." : "Write a comment..."}
        placeholderTextColor={t.colors.textSecondary}
        multiline
        returnKeyType="default"
        style={[
          styles.input,
          {
            color: t.colors.textPrimary,
            backgroundColor: t.colors.surfaceAlt,
            borderColor: t.colors.border,
          },
        ]}
      />
      <TouchableOpacity
        onPress={handleSend}
        disabled={!text.trim() || sending}
        style={[
          styles.send,
          { backgroundColor: t.colors.brand, opacity: !text.trim() || sending ? 0.5 : 1 },
        ]}
      >
        {sending ? (
          <ActivityIndicator size="small" color={t.colors.onBrand} />
        ) : (
          <Ionicons name="send" size={16} color={t.colors.onBrand} />
        )}
      </TouchableOpacity>
    </View>
    </View>
  );

  return (
    <FormSheetModal
      visible={visible}
      onClose={onClose}
      title="Comments"
      subtitle={`${topLevelCount} comment${topLevelCount === 1 ? "" : "s"}`}
      scroll={false}
      fullHeight
      footer={composer}
      onShow={focusOnShow}
    >
      <FlatList
        ref={listRef}
        // Row not measured yet (long thread): jump near it, then bounded, revalidated retries.
        onScrollToIndexFailed={onScrollFailed}
        data={rows}
        keyExtractor={(c) => c.id}
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.empty} color={t.colors.textSecondary} />
          ) : (
            <Text style={[styles.empty, { color: t.colors.textSecondary }]}>
              No comments yet. Be the first to comment.
            </Text>
          )
        }
        renderItem={({ item }) => (
          <View style={[styles.comment, item.parentId ? styles.reply : null]}>
            <UserAvatar uri={item.avatarUrl} name={item.author} userId={item.authorId} size={32} />
            <View style={styles.commentBody}>
              <Text style={[styles.author, { color: t.colors.textPrimary }]}>
                {item.author}
                <Text style={[styles.time, { color: t.colors.textSecondary }]}>
                  {`  ${item.createdAt}`}
                </Text>
              </Text>
              <Text style={[styles.text, { color: t.colors.textSecondary, opacity: item.status === "pending" ? 0.6 : 1 }]}>{item.text}</Text>
              {item.status === "failed" ? (
                <View style={styles.failedRow}>
                  <Text style={[styles.replyLabel, { color: t.colors.error }]}>Couldn't send</Text>
                  <TouchableOpacity onPress={() => onRetry?.(item.id)} hitSlop={8}>
                    <Text style={[styles.replyLabel, { color: t.colors.brand }]}>Retry</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onDiscard?.(item.id)} hitSlop={8}>
                    <Text style={[styles.replyLabel, { color: t.colors.textSecondary }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : (
              <TouchableOpacity onPress={() => startReply(item)} hitSlop={8} style={styles.replyBtn}>
                <Text style={[styles.replyLabel, { color: t.colors.textSecondary }]}>Reply</Text>
              </TouchableOpacity>
              )}
            </View>
            {(() => {
              const own = !!(currentUserId && item.authorId && String(item.authorId) === String(currentUserId));
              // An unsent (pending / failed) row has Retry / Remove instead and no server id to act on.
              if (own && item.status) return null;
              return (
                <TouchableOpacity
                  onPress={() => (own || isAdmin ? setMenuFor({ id: item.id, own }) : setReportCommentId(item.id))}
                  hitSlop={8}
                  style={styles.commentMenu}
                >
                  <Ionicons name="ellipsis-vertical" size={16} color={t.colors.textSecondary} />
                </TouchableOpacity>
              );
            })()}
          </View>
        )}
      />
      {feedId && (
        <ReportModal
          visible={!!reportCommentId}
          onClose={() => setReportCommentId(null)}
          reportType="comment"
          itemId={reportCommentId ?? ""}
          parentId={feedId}
        />
      )}
      {!!menuFor && (
        <FormSheetModal visible onClose={() => setMenuFor(null)} title="Comment Options" compactHeader scroll={false}>
          <View style={styles.menuWrap}>
            {!menuFor.own && (
              <TouchableOpacity
                onPress={() => {
                  setReportCommentId(menuFor.id);
                  setMenuFor(null);
                }}
                style={[styles.menuItem, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.colors.border }]}
              >
                <Flag size={22} strokeWidth={1.75} color={t.colors.textPrimary} />
                <Text style={[styles.menuLabel, { color: t.colors.textPrimary }]}>Report</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => {
                setDeleteId(menuFor.id);
                setMenuFor(null);
              }}
              style={styles.menuItem}
            >
              <Trash2 size={22} strokeWidth={1.75} color="#DC2626" />
              <Text style={[styles.menuLabel, { color: "#DC2626" }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </FormSheetModal>
      )}
      <ConfirmationModal
        visible={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        title="Delete Comment"
        message="Are you sure you want to delete this comment?"
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        autoCloseDelay={0}
      />
    </FormSheetModal>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  menuWrap: { paddingHorizontal: 8, paddingBottom: 4 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 56, paddingVertical: 14 },
  menuLabel: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  reply: { marginLeft: 42 },
  failedRow: { flexDirection: "row", gap: 14, paddingTop: 4 },
  replyBtn: { alignSelf: "flex-start", paddingTop: 4 },
  replyLabel: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  replyBanner: { flexDirection: "row", alignItems: "center", paddingBottom: 6 },
  replyClose: { marginRight: 8 },
  replyText: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, flex: 1 },
  counter: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, textAlign: "right" },
  empty: { textAlign: "center", paddingVertical: 28, fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25 },
  comment: { flexDirection: "row", gap: 10, paddingVertical: 10 },
  commentMenu: { padding: 4, alignSelf: "flex-start" },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  fallback: { alignItems: "center", justifyContent: "center" },
  initial: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  commentBody: { flex: 1 },
  author: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  time: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_400Regular" },
  text: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, lineHeight: 18, marginTop: 2 },
  // FormSheetModal's footer slot already supplies the top border + spacing
  // above this (footerContainer), so this only needs the row layout.
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 96,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25,
  },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
