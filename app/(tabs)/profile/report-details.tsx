// Admin Report Details — receives the full report (with reportedEntity)
// already fetched by society-reports.tsx, avoiding a duplicate get-by-id API.
import Badge from "@/components/UI/Badge";
import TitleHeader from "@/components/UI/TitleHeader";
import ActionButton from "@/components/inputs/ActionButton";
import ConfirmationModal from "@/components/modals/ConfirmationModal";
import TextArea from "@/components/inputs/TextArea";
import { useToast } from "@/components/common/Toast";
import { Delete, Patch, Post } from "@/lib/httpMethods";
import { parseJsonObjectParam } from "@/lib/routeParams";
import { useTheme } from "@/theme/theme";
import { Get } from "@/lib/httpMethods";
import { allowedReportTransitions, deletedContentMessage, reportStatusColor, reportStatusLabel, viewButtonLabel } from "@/lib/reportStatus";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ReportEntity = {
  id?: number | string;
  userRef?: string;
  title?: string;
  content?: string;
  options?: string[];
  location?: string;
  date?: string;
  author?: { name?: string };
  feedId?: number | string | null;
  eventId?: number | string | null;
};

type ReportRecord = {
  id: number | string;
  status: string;
  targetType: string;
  targetId?: number | string;
  reason?: string;
  description?: string;
  createdAt: string;
  updatedAt?: string;
  reporter?: { name?: string };
  reportedEntity?: ReportEntity | null;
  reportedTitle?: string | null;
};

type Activity = {
  id: number | string;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  adminName: string | null;
  isYou: boolean;
  remarks: string | null;
  createdAt: string;
};

const fmt = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  const h = d.getHours() % 12 || 12;
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} at ${p(h)}:${p(d.getMinutes())} ${d.getHours() >= 12 ? "PM" : "AM"}`;
};

// Built from stored rows only — nothing here is hardcoded history.
const describe = (a: Activity) => {
  const who = a.isYou ? "You" : a.adminName ? a.adminName : "A Society Admin";
  const when = fmt(a.createdAt);
  if (a.action === "SUBMITTED") return `This report was submitted on ${when}.`;
  if (a.action === "DELETE_CONTENT") return `${who} deleted the reported content on ${when}.`;
  return `${who} marked this report as ${reportStatusLabel(a.newStatus ?? "")} on ${when}.`;
};

export default function ReportDetailsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { report: raw } = useLocalSearchParams<{ report: string }>();
  // A missing/garbled route param shows an empty state instead of crashing the screen.
  const initial = useMemo(() => parseJsonObjectParam<ReportRecord>(raw), [raw]);
  if (!initial) {
    return (
      <View style={[styles.container, { backgroundColor: t.colors.white, paddingTop: insets.top }]}>
        <TitleHeader title="Report Details" onBackPress={() => router.back()} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text style={[styles.label, { color: t.colors.textSecondary, textAlign: "center" }]}>
            This report could not be opened. Please go back and try again.
          </Text>
        </View>
      </View>
    );
  }
  return <ReportDetails initial={initial} />;
}

function ReportDetails({ initial }: { initial: ReportRecord }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [report, setReport] = useState<ReportRecord>(initial);
  const [entityDeleted, setEntityDeleted] = useState(!initial.reportedEntity);
  const entity = entityDeleted ? null : report.reportedEntity;
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<"REJECTED" | null>(null);
  const [contactVisible, setContactVisible] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<Activity[]>([]);

  const loadActivity = useCallback(async () => {
    try {
      const res = await Get<{ data: Activity[] }>(`/api/admin/reports/${report.id}/activity`);
      setActivity(res?.data ?? []);
    } catch {
      /* history is supplementary; the report itself stays usable */
    }
  }, [report.id]);
  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  const actions = allowedReportTransitions(report.status);
  const title = report.reportedTitle ?? entity?.title ?? entity?.content ?? `${report.targetType} #${report.targetId ?? ""}`;
  const canDeleteContent = useMemo(
    () => actions.includes("DELETED") && ["POST", "POLL", "EVENT", "COMMENT", "BUSINESS", "DEAL", "DAILY_SERVICE"].includes(report.targetType) && !!entity,
    [actions, report.targetType, entity],
  );
  const viewLabel = viewButtonLabel(report.targetType);

  const openContent = () => {
    const type = report.targetType;
    const id = String(report.targetId ?? entity?.id ?? "");
    if (!id) return;
    if (type === "POST" || type === "POLL" || type === "EVENT") {
      router.push({ pathname: "/(tabs)/home", params: { focusId: id, focusType: type, focusNonce: String(Date.now()) } });
    } else if (type === "USER") {
      router.push({ pathname: "/profile/user-profile-screen", params: { id: entity?.userRef ?? id } });
    } else if (type === "BUSINESS") {
      router.push({ pathname: "/(tabs)/directory/business/[id]", params: { id } });
    }
  };

  const updateStatus = async (status: string) => {
    if (busy) return; // duplicate-tap guard; server also rejects conflicting transitions
    setBusy(true);
    try {
      await Patch(`/api/admin/reports/${report.id}`, { status });
      setReport((r) => ({ ...r, status, updatedAt: new Date().toISOString() }));
      showToast(`Report marked ${status.toLowerCase()}`, "success");
      void loadActivity();
    } catch (err: any) {
      showToast(err?.message ?? "Failed to update status", "error");
      void loadActivity();
    } finally {
      setBusy(false);
      setConfirmStatus(null);
    }
  };

  const confirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await Delete(`/api/admin/reports/${report.id}/content`);
      setReport((r) => ({ ...r, status: "DELETED", updatedAt: new Date().toISOString() }));
      setEntityDeleted(true);
      showToast("Reported content deleted", "success");
      void loadActivity();
    } catch (err: any) {
      showToast(err?.message ?? "Failed to delete content", "error");
    } finally {
      setBusy(false);
      setDeleteVisible(false);
    }
  };

  const sendContactMessage = async () => {
    if (!message.trim()) return;
    setBusy(true);
    try {
      await Post(`/api/admin/reports/${report.id}/contact-reporter`, { message: message.trim() });
      showToast("Message sent to reporter", "success");
      setMessage("");
    } catch (err: any) {
      showToast(err?.message ?? "Failed to send message", "error");
    } finally {
      setBusy(false);
      setContactVisible(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: t.colors.white, paddingTop: insets.top }]}>
      <TitleHeader title="Report Details" onBackPress={() => router.back()} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <View style={[styles.card, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <View style={styles.rowLine}>
            <Text style={[styles.heading, { color: t.colors.textPrimary }]}>Report #{report.id}</Text>
            <Badge label={reportStatusLabel(report.status)} color={reportStatusColor(report.status)} size="sm" />
          </View>
          <Text style={[styles.label, { color: t.colors.textSecondary }]}>Type: {report.targetType}</Text>
          <Text style={[styles.label, { color: t.colors.textSecondary }]}>Reason: {report.reason}</Text>
          {!!report.description && <Text style={[styles.label, { color: t.colors.textSecondary }]}>{report.description}</Text>}
          <Text style={[styles.label, { color: t.colors.textSecondary }]}>Created: {new Date(report.createdAt).toLocaleString()}</Text>
          {!!report.updatedAt && (
            <Text style={[styles.label, { color: t.colors.textSecondary }]}>Updated: {new Date(report.updatedAt).toLocaleString()}</Text>
          )}
        </View>

        <View style={[styles.card, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <Text style={[styles.heading, { color: t.colors.textPrimary }]}>Reporter</Text>
          <Text style={[styles.label, { color: t.colors.textSecondary }]}>{report.reporter?.name ?? "Unknown"}</Text>
        </View>

        <View style={[styles.card, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <View style={styles.rowLine}>
            <Text style={[styles.heading, { color: t.colors.textPrimary, flexShrink: 1 }]}>Reported {report.targetType}: {title}</Text>
            {!entity && <Badge label="Deleted" color={reportStatusColor("DELETED")} size="sm" />}
          </View>
          {entity ? (
            <>
              {!!entity.title && <Text style={[styles.label, { color: t.colors.textPrimary }]}>{entity.title}</Text>}
              {!!entity.content && <Text style={[styles.label, { color: t.colors.textSecondary }]}>{entity.content}</Text>}
              {!!entity.options?.length && (
                <Text style={[styles.label, { color: t.colors.textSecondary }]}>Options: {entity.options.join(", ")}</Text>
              )}
              {!!entity.location && <Text style={[styles.label, { color: t.colors.textSecondary }]}>Location: {entity.location}</Text>}
              {!!entity.date && <Text style={[styles.label, { color: t.colors.textSecondary }]}>Date: {entity.date}</Text>}
              {!!entity.author?.name && (
                <Text style={[styles.label, { color: t.colors.textSecondary }]}>
                  {report.targetType === "COMMENT" ? "Comment by: " : "By: "}
                  {entity.author.name}
                </Text>
              )}
              {report.targetType === "COMMENT" && (entity.feedId != null || entity.eventId != null) && (
                <Text style={[styles.label, { color: t.colors.textSecondary }]}>
                  Related {entity.feedId != null ? `Feed #${entity.feedId}` : `Event #${entity.eventId}`}
                </Text>
              )}
            </>
          ) : (
            <Text style={[styles.label, { color: t.colors.textSecondary }]}>{deletedContentMessage(report.targetType)}</Text>
          )}
        </View>

        {!!viewLabel && (
          <ActionButton title={viewLabel} onPress={openContent} disabled={busy || !entity} variant="secondary" leftIconName="eye-outline" />
        )}

        <View style={[styles.card, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <Text style={[styles.heading, { color: t.colors.textPrimary }]}>Activity</Text>
          {activity.map((a) => (
            <View key={String(a.id)} style={styles.activityRow}>
              <View style={[styles.dot, { backgroundColor: reportStatusColor(a.newStatus ?? "ALL") }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: t.colors.textPrimary }]}>{describe(a)}</Text>
                {!!a.remarks && <Text style={[styles.label, { color: t.colors.textSecondary }]}>Remarks: {a.remarks}</Text>}
              </View>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {actions.includes("REVIEWING") && (
            <ActionButton title="Mark as Reviewing" onPress={() => updateStatus("REVIEWING")} disabled={busy} variant="secondary" leftIconName="eye-outline" />
          )}
          {actions.includes("RESOLVED") && (
            <ActionButton title="Mark as Resolved" onPress={() => updateStatus("RESOLVED")} disabled={busy} leftIconName="checkmark-circle-outline" />
          )}
          {actions.includes("REJECTED") && (
            <ActionButton title="Mark as Rejected" onPress={() => setConfirmStatus("REJECTED")} disabled={busy} variant="danger" leftIconName="close-circle-outline" />
          )}
          {canDeleteContent && (
            <ActionButton title="Delete Reported Content" onPress={() => setDeleteVisible(true)} disabled={busy} variant="danger" leftIconName="trash-outline" />
          )}
          <ActionButton
            title={contactVisible ? "Hide Message Box" : "Contact Reporter"}
            onPress={() => setContactVisible((v) => !v)}
            disabled={busy}
            variant="secondary"
          />
          {contactVisible && (
            <View style={[styles.card, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
              <TextArea value={message} onChangeText={setMessage} placeholder="Type your message…" />
              <ActionButton title="Send" onPress={sendContactMessage} disabled={busy || !message.trim()} />
            </View>
          )}
        </View>
      </ScrollView>

      <ConfirmationModal
        visible={!!confirmStatus}
        onClose={() => setConfirmStatus(null)}
        onConfirm={() => updateStatus("REJECTED")}
        title="Reject this report?"
        message="The reporter will be notified. This is a final action."
        confirmText="Reject"
        isDangerous
      />
      <ConfirmationModal
        visible={deleteVisible}
        onClose={() => setDeleteVisible(false)}
        onConfirm={confirmDelete}
        title="Delete reported content?"
        message="This action cannot be undone."
        confirmText="Delete"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12 },
  card: { padding: 12, borderRadius: 12, borderWidth: 1, gap: 4 },
  rowLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", marginBottom: 4 },
  label: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25 },
  actions: { gap: 10, marginTop: 8 },
  activityRow: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
});
