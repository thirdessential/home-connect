// Bottom-sheet prompts shared by the Deals screens: reason prompt (cancel / refuse / report issue),
// rate seller, broadcast, extend delivery and the three-dots action menu. Each prompt validates with
// the pure rules in lib/dealUi, blocks double submits and shows the server message inline on failure.

import GlobalInput from "@/components/UI/GlobalInput";
import { DatePickerField } from "@/components/form/DatePickerField";
import ActionButton from "@/components/inputs/ActionButton";
import FormSheetModal from "@/components/modals/FormSheetModal";
import { dealErrorMessage } from "@/lib/dealErrors";
import { formatYmd, istToday, ymdToLocalDate } from "@/lib/dealForm";
import {
  BROADCAST_MESSAGE_MAX,
  BROADCAST_TITLE_MAX,
  RATING_FEEDBACK_MAX,
  REASON_MAX,
  validateBroadcast,
  validateExtension,
  validateRating,
  validateReason,
  minExtensionYmd,
  type DealMenuItem,
} from "@/lib/dealUi";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { InlineError, Stars } from "./Primitives";

/** Runs `fn` once at a time; returns [busy, run]. A second call while busy is ignored. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run] as const;
}

const Counter = ({ n, max }: { n: number; max: number }) => {
  const t = useTheme();
  return <Text style={{ alignSelf: "flex-end", fontSize: 12, letterSpacing: 0.25, color: t.colors.secondaryText, marginTop: -8, marginBottom: 8 }}>{n}/{max}</Text>;
};

// ---- Reason prompt ------------------------------------------------------------------------------

export function ReasonPrompt({
  visible,
  title,
  message,
  label = "Reason",
  placeholder = "Tell us why…",
  confirmText,
  danger,
  minLength = 3,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  message?: string;
  label?: string;
  placeholder?: string;
  confirmText: string;
  danger?: boolean;
  minLength?: number;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const t = useTheme();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSubmit();

  useEffect(() => {
    if (visible) {
      setReason("");
      setError(null);
    }
  }, [visible]);

  const submit = () =>
    run(async () => {
      const problem = validateReason(reason, minLength);
      if (problem) return setError(problem);
      try {
        await onSubmit(reason.trim());
        onClose();
      } catch (e) {
        setError(dealErrorMessage(e));
      }
    });

  return (
    <FormSheetModal
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title={title}
      compactHeader
      footer={
        <ActionButton
          title={confirmText}
          onPress={submit}
          loading={busy}
          disabled={busy}
          variant={danger ? "danger" : "primary"}
          size="lg"
          fullWidth
          containerStyle={danger ? undefined : { backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }}
        />
      }
    >
      <View style={{ paddingTop: 8 }}>
        {message ? <Text style={[t.typography.body, { color: t.colors.secondaryText, marginBottom: 12 }]}>{message}</Text> : null}
        <GlobalInput
          textArea
          label={`${label} *`}
          placeholder={placeholder}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            if (error) setError(null);
          }}
          maxLength={REASON_MAX}
          multiline
          numberOfLines={4}
          error={error ?? undefined}
        />
        <Counter n={reason.length} max={REASON_MAX} />
      </View>
    </FormSheetModal>
  );
}

// ---- Rate seller ----------------------------------------------------------------------------------

export function RateSellerModal({
  visible,
  sellerName,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  sellerName?: string;
  onClose: () => void;
  onSubmit: (stars: number, feedback: string) => Promise<void>;
}) {
  const t = useTheme();
  const [stars, setStars] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSubmit();

  useEffect(() => {
    if (visible) {
      setStars(0);
      setFeedback("");
      setError(null);
    }
  }, [visible]);

  const submit = () =>
    run(async () => {
      const problems = validateRating(stars, feedback);
      if (problems.stars || problems.feedback) return setError(problems.stars ?? problems.feedback ?? null);
      try {
        await onSubmit(stars, feedback.trim());
        onClose();
      } catch (e) {
        setError(dealErrorMessage(e));
      }
    });

  return (
    <FormSheetModal
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title="Rate Seller"
      compactHeader
      footer={
        <ActionButton title="Submit Rating" onPress={submit} loading={busy} disabled={busy} size="lg" fullWidth containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }} />
      }
    >
      <View style={{ paddingTop: 8, gap: 12 }}>
        <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>
          {sellerName ? `How was your experience with ${sellerName}?` : "How was your experience with this seller?"}
        </Text>
        <Stars
          value={stars}
          onChange={(n) => {
            setStars(n);
            setError(null);
          }}
          size={36}
        />
        <GlobalInput
          textArea
          label="Feedback (optional)"
          placeholder="Share a few words about the product and delivery"
          value={feedback}
          onChangeText={setFeedback}
          maxLength={RATING_FEEDBACK_MAX}
          multiline
          numberOfLines={4}
        />
        <InlineError message={error} />
      </View>
    </FormSheetModal>
  );
}

// ---- Broadcast ------------------------------------------------------------------------------------

export function BroadcastModal({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (body: { message: string; title?: string }) => Promise<void>;
}) {
  const t = useTheme();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<{ message?: string; title?: string; server?: string }>({});
  const [busy, run] = useSubmit();

  useEffect(() => {
    if (visible) {
      setTitle("");
      setMessage("");
      setErrors({});
    }
  }, [visible]);

  const submit = () =>
    run(async () => {
      const problems = validateBroadcast(message, title);
      if (problems.message || problems.title) return setErrors(problems);
      try {
        await onSubmit({ message: message.trim(), ...(title.trim() ? { title: title.trim() } : {}) });
        onClose();
      } catch (e) {
        setErrors({ server: dealErrorMessage(e) });
      }
    });

  return (
    <FormSheetModal
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title="Send Broadcast"
      compactHeader
      footer={
        <ActionButton title="Send to all buyers" onPress={submit} loading={busy} disabled={busy} size="lg" fullWidth leftIconName="megaphone-outline" containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }} />
      }
    >
      <View style={{ paddingTop: 8 }}>
        <Text style={[t.typography.body, { color: t.colors.secondaryText, marginBottom: 12 }]}>
          Sends a notification to everyone who has an active order on this deal.
        </Text>
        <GlobalInput label="Title (optional)" placeholder="e.g. Delivery update" value={title} onChangeText={setTitle} maxLength={BROADCAST_TITLE_MAX} error={errors.title} />
        <GlobalInput
          textArea
          label="Message *"
          placeholder="Write your message"
          value={message}
          onChangeText={(v) => {
            setMessage(v);
            if (errors.message) setErrors((e) => ({ ...e, message: undefined }));
          }}
          maxLength={BROADCAST_MESSAGE_MAX}
          multiline
          numberOfLines={4}
          error={errors.message}
        />
        <Counter n={message.length} max={BROADCAST_MESSAGE_MAX} />
        <InlineError message={errors.server} />
      </View>
    </FormSheetModal>
  );
}

// ---- Extend delivery ------------------------------------------------------------------------------

export function ExtendDeliveryModal({
  visible,
  originalDate,
  currentDate,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  originalDate: string;
  currentDate: string;
  onClose: () => void;
  onSubmit: (body: { newDate: string; reason: string }) => Promise<void>;
}) {
  const t = useTheme();
  const [newDate, setNewDate] = useState("");
  const [reason, setReason] = useState("");
  const [stage, setStage] = useState<"form" | "confirm">("form");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [errors, setErrors] = useState<{ newDate?: string; reason?: string; server?: string }>({});
  const [busy, run] = useSubmit();

  useEffect(() => {
    if (visible) {
      setNewDate("");
      setReason("");
      setStage("form");
      setPickerOpen(false);
      setErrors({});
    }
  }, [visible]);

  const minDate = minExtensionYmd(currentDate, istToday());

  const review = () => {
    const problems = validateExtension(currentDate, newDate, reason);
    if (problems.newDate || problems.reason) return setErrors(problems);
    setErrors({});
    setStage("confirm");
  };

  const confirm = () =>
    run(async () => {
      try {
        await onSubmit({ newDate, reason: reason.trim() });
        onClose();
      } catch (e) {
        setErrors({ server: dealErrorMessage(e) });
        setStage("form");
      }
    });

  return (
    <FormSheetModal
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title="Extend Delivery"
      compactHeader
      footer={
        stage === "form" ? (
          <ActionButton title="Review" onPress={review} size="lg" fullWidth containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }} />
        ) : (
          <View style={{ gap: 8 }}>
            <ActionButton title="Confirm & notify buyers" onPress={confirm} loading={busy} disabled={busy} size="lg" fullWidth containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }} />
            <ActionButton title="Back" onPress={() => setStage("form")} variant="outline" size="lg" fullWidth disabled={busy} />
          </View>
        )
      }
    >
      <View style={{ paddingTop: 8 }}>
        <View style={{ flexDirection: "row", gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Original date</Text>
            <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{formatYmd(originalDate)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Current date</Text>
            <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{formatYmd(currentDate)}</Text>
          </View>
        </View>
        {stage === "form" ? (
          <>
            <DatePickerField
              label="New delivery date *"
              value={newDate}
              onChange={(d) => {
                setNewDate(d);
                setPickerOpen(false);
                setErrors((e) => ({ ...e, newDate: undefined }));
              }}
              minimumDate={ymdToLocalDate(minDate)}
              error={errors.newDate}
              show={pickerOpen}
              setShow={setPickerOpen}
            />
            <GlobalInput
              textArea
              label="Reason *"
              placeholder="Let buyers know why the date is moving"
              value={reason}
              onChangeText={(v) => {
                setReason(v);
                if (errors.reason) setErrors((e) => ({ ...e, reason: undefined }));
              }}
              maxLength={REASON_MAX}
              multiline
              numberOfLines={3}
              error={errors.reason}
            />
          </>
        ) : (
          <View style={{ backgroundColor: t.colors.brandWeak, borderRadius: 12, padding: 14, gap: 6 }}>
            <Text style={[t.typography.body, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>
              Move delivery from {formatYmd(currentDate)} to {formatYmd(newDate)}?
            </Text>
            <Text style={[t.typography.small, { color: t.colors.text }]}>Reason: {reason.trim()}</Text>
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Every buyer with an active order will be notified.</Text>
          </View>
        )}
        <InlineError message={errors.server} />
      </View>
    </FormSheetModal>
  );
}

// ---- Three-dots menu -----------------------------------------------------------------------------

export function DealMenuSheet({
  visible,
  items,
  onClose,
  onSelect,
}: {
  visible: boolean;
  items: DealMenuItem[];
  onClose: () => void;
  onSelect: (item: DealMenuItem) => void;
}) {
  const t = useTheme();
  return (
    <FormSheetModal visible={visible} onClose={onClose} title="Deal options" compactHeader showHandle>
      <View style={{ paddingBottom: 4 }}>
        {items.map((it) => (
          <Pressable
            key={it.action}
            accessibilityRole="button"
            accessibilityLabel={it.label}
            onPress={() => onSelect(it)}
            style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 }}
          >
            <Ionicons name={it.icon as keyof typeof Ionicons.glyphMap} size={22} color={it.danger ? t.colors.error : t.colors.text} />
            <Text style={[t.typography.body, { color: it.danger ? t.colors.error : t.colors.text, fontFamily: "Roboto_700Bold" }]}>{it.label}</Text>
          </Pressable>
        ))}
      </View>
    </FormSheetModal>
  );
}

// ---- Confirmation -------------------------------------------------------------------------------

/** Yes/No sheet for a single async action; shows the server error inline and stays open on failure. */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmText,
  danger,
  children,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmText: string;
  danger?: boolean;
  children?: React.ReactNode;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSubmit();

  useEffect(() => {
    if (visible) setError(null);
  }, [visible]);

  const confirm = () =>
    run(async () => {
      try {
        await onConfirm();
        onClose();
      } catch (e) {
        setError(dealErrorMessage(e));
      }
    });

  return (
    <FormSheetModal
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title={title}
      compactHeader
      footer={
        <View style={{ gap: 8 }}>
          <ActionButton
            title={confirmText}
            onPress={confirm}
            loading={busy}
            disabled={busy}
            variant={danger ? "danger" : "primary"}
            size="lg"
            fullWidth
            containerStyle={danger ? undefined : { backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium }}
          />
          <ActionButton title="Not now" onPress={onClose} variant="outline" size="lg" fullWidth disabled={busy} />
        </View>
      }
    >
      <View style={{ paddingTop: 8, gap: 10 }}>
        <Text style={[t.typography.body, { color: t.colors.text }]}>{message}</Text>
        {children}
        <InlineError message={error} />
      </View>
    </FormSheetModal>
  );
}
