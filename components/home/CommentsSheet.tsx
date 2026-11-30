import { safeScrollToIndex, createScrollFailedHandler } from "@/lib/safeScroll";
import FormSheetModal from "@/components/modals/FormSheetModal";
import ReportModal from "@/components/modals/ReportModal";
import UserAvatar from "@/components/UI/UserAvatar";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { HomeFeedComment } from "@/types/homeFeed.type";
import { Ionicons } from "@expo/vector-icons";
import { useToast } from "@/components/common/Toast";
import { hapticLight } from "@/lib/haptics";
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
  feedId?: string; // needed to report an individual comment
};

/** Comment thread + composer. Submission is delegated to the caller. */
export default function CommentsSheet({ visible, onClose, comments, onSubmit, feedId, onRetry, onDiscard }: Props) {
  const t = useTheme();
  const { showToast } = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; author: string } | null>(null);
  const currentUserId = useUserStore((st) => st.user?._id);
  const [reportCommentId, setReportCommentId] = useState<string | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  // Synchronous lock — `sending` state alone lags a render, so a fast double
  // tap could slip two requests through.
  const submittingRef = useRef(false);

  // Open the keyboard as soon as the sheet appears. The Modal's slide-in
  // animation swallows an immediate focus() on iOS, hence the short delay.
  useEffect(() => {
    if (!visible) {
      setText("");
      setReplyTo(null);
      return;
    }
    const id = setTimeout(() => inputRef.current?.focus(), Platform.OS === "ios" ? 350 : 0);
    return () => {
      clearTimeout(id);
      // Blur before the Modal's input is torn down so no keyboard event
      // resolves a focused view that no longer exists.
      Keyboard.dismiss();
    };
  }, [visible]);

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

  if (!visible) return null;

  // FormSheetModal's default body is a ScrollView. A FlatList inside that
  // triggers "VirtualizedLists should never be nested inside plain
  // ScrollViews" — so this uses `scroll={false}` (the modal's own escape
  // hatch for exactly this case) and puts the composer in `footer`, which
  // renders as a sibling below the body, not inside it.
  const composer = (
    <View>
      {replyTo && (
        <View style={styles.replyBanner}>
          <Text style={[styles.replyText, { color: t.colors.textSecondary }]} numberOfLines={1}>
            {`Replying to ${replyTo.author}`}
          </Text>
          <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={8}>
            <Ionicons name="close-circle" size={16} color={t.colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}
    <View style={styles.composer}>
      <TextInput
        ref={inputRef}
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
      <Text
        style={[
          styles.counter,
          { color: charCount(text) >= MAX_CHARS ? t.colors.brand : t.colors.textSecondary },
        ]}
      >
        {`${charCount(text)}/${MAX_CHARS}`}
      </Text>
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
          <Text style={[styles.empty, { color: t.colors.textSecondary }]}>
            No comments yet. Be the first to comment.
          </Text>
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
            {!(currentUserId && item.authorId && String(item.authorId) === String(currentUserId)) && (
              <TouchableOpacity onPress={() => setReportCommentId(item.id)} hitSlop={8} style={styles.commentMenu}>
                <Ionicons name="ellipsis-vertical" size={16} color={t.colors.textSecondary} />
              </TouchableOpacity>
            )}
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
    </FormSheetModal>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  reply: { marginLeft: 42 },
  failedRow: { flexDirection: "row", gap: 14, paddingTop: 4 },
  replyBtn: { alignSelf: "flex-start", paddingTop: 4 },
  replyLabel: { fontSize: 12, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  replyBanner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 },
  replyText: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, flex: 1 },
  counter: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, textAlign: "right", marginTop: 4 },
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
