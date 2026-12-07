// Admin Report Details — receives the full report (with reportedEntity)
// already fetched by society-reports.tsx, avoiding a duplicate get-by-id API.
import Badge from "@/components/UI/Badge";
import TitleHeader from "@/components/UI/TitleHeader";
import ActionButton from "@/components/inputs/ActionButton";
import ConfirmationModal from "@/components/modals/ConfirmationModal";
import { useToast } from "@/components/common/Toast";
import { Delete, Patch, Post } from "@/lib/httpMethods";
import { parseJsonObjectParam } from "@/lib/routeParams";
import { useTheme } from "@/theme/theme";
import { Get } from "@/lib/httpMethods";
import { allowedReportTransitions, deletedContentMessage, reportActionKeys, type ReportActionKey, reportStatusColor, reportStatusLabel, viewButtonLabel } from "@/lib/reportStatus";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ReportActionSheet, { type ReportSheetAction } from "@/components/admin/ReportActionSheet";
import UserAvatar from "@/components/UI/UserAvatar";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ReportEntity = {
  id?: number | string;
  userRef?: string;
  title?: string;
  content?: string;
  options?: string[];
  location?: string;
  date?: string;
  author?: { name?: string; profileImage?: string | null };
  profileImage?: string | null;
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
  reporter?: { name?: string; profileImage?: string | null };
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

const GREEN = "#15803D";
const RED_ICON = "#DC2626";
const hexA = (hex: string, a: number) => {
  const h = hex.replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};
const statusIcon = (s: string): keyof typeof Ionicons.glyphMap =>
  s === "RESOLVED" ? "checkmark-circle-outline" : s === "REVIEWING" ? "eye-outline" : s === "REJECTED" || s === "DELETED" ? "close-circle-outline" : "time-outline";
const two = (n: number) => String(n).padStart(2, "0");
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours() % 12 || 12;
  return `${two(d.getDate())} ${d.toLocaleString("en-GB", { month: "short" })} ${d.getFullYear()}, ${two(h)}:${two(d.getMinutes())} ${d.getHours() >= 12 ? "PM" : "AM"}`;
};
const fmtStamp = (iso: string) => {
  const d = new Date(iso);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

function InfoLine({ t, icon, label, value }: { t: ReturnType<typeof useTheme>; icon?: keyof typeof Ionicons.glyphMap; label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={styles.infoLine}>
      <View style={styles.infoIcon}>{icon ? <Ionicons name={icon} size={18} color={t.colors.textPrimary} /> : null}</View>
      <Text style={[styles.infoLabel, { color: t.colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: t.colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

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
  const [busy, setBusy] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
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
    setBusyKey(status);
    try {
      await Patch(`/api/admin/reports/${report.id}`, { status });
      setReport((r) => ({ ...r, status, updatedAt: new Date().toISOString() }));
      setSheetOpen(false);
      showToast(`Report marked ${status.toLowerCase()}`, "success");
      void loadActivity();
    } catch (err: any) {
      showToast(err?.message ?? "Failed to update status", "error");
      void loadActivity();
    } finally {
      setBusy(false);
      setBusyKey(null);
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

  // Resolves true on success (the sheet then closes); on failure the sheet keeps the form and the typed text.
  const sendContactMessage = async (text: string): Promise<boolean> => {
    try {
      await Post(`/api/admin/reports/${report.id}/contact-reporter`, { message: text });
      showToast("Message sent successfully.", "success");
      return true;
    } catch (err: any) {
      showToast(err?.message ?? "Failed to send message", "error");
      return false;
    }
  };

  const statusColor = reportStatusColor(report.status);
  const owner = entity?.author?.name ?? (report.targetType === "USER" ? entity?.title : undefined);
  const ownerPhoto = entity?.author?.profileImage ?? entity?.profileImage ?? null;
  const entityHeading = `Reported ${report.targetType.charAt(0) + report.targetType.slice(1).toLowerCase().replace("_", " ")}`;
  const bodyText = entity ? (entity.content || entity.title || "") : "";

  // One entry per key from reportActionKeys (single source of the order and the status rules); each is wired to
  // its real handler. Contact Reporter is rendered first by the sheet itself (it opens the in-sheet message form).
  const handlers: Record<Exclude<ReportActionKey, "CONTACT">, ReportSheetAction> = {
    REVIEWING: { key: "REVIEWING", label: "Mark as Reviewing", icon: "eye-outline", tone: "light", onPress: () => updateStatus("REVIEWING") },
    RESOLVED: { key: "RESOLVED", label: "Mark as Resolved", icon: "checkmark-circle-outline", tone: "solid", onPress: () => updateStatus("RESOLVED") },
    REJECTED: { key: "REJECTED", label: "Mark as Rejected", icon: "close-circle-outline", tone: "danger", onPress: () => { setSheetOpen(false); setConfirmStatus("REJECTED"); } },
    DELETE: { key: "DELETE", label: "Delete Reported Content", icon: "trash-outline", tone: "danger", onPress: () => { setSheetOpen(false); setDeleteVisible(true); } },
  };
  const actionKeys = reportActionKeys(report.status, report.targetType, !!entity);
  const sheetActions: ReportSheetAction[] = actionKeys.filter((k): k is Exclude<ReportActionKey, "CONTACT"> => k !== "CONTACT").map((k) => handlers[k]);
  const showTakeAction = actionKeys.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: t.colors.white, paddingTop: insets.top }]}>
      <TitleHeader title="Report Details" onBackPress={() => router.back()} />
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: showTakeAction ? 16 : 24 + insets.bottom }]} showsVerticalScrollIndicator={false}>
        {/* Summary */}
        <View style={[styles.summary, { backgroundColor: "#FFF8EC", borderColor: "#F8E7C6" }]}>
          <View style={styles.flagBox}>
            <Ionicons name="flag-outline" size={24} color={RED_ICON} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.title, { color: t.colors.textPrimary }]}>Report #{report.id}</Text>
            <Text style={[styles.label, { color: t.colors.textSecondary }]}>Reported on {fmtDate(report.createdAt)}</Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: hexA(statusColor, 0.14), borderColor: hexA(statusColor, 0.4) }]}>
            <Ionicons name={statusIcon(report.status)} size={14} color={statusColor} />
            <Text style={[styles.statusText, { color: statusColor }]}>{reportStatusLabel(report.status)}</Text>
          </View>
        </View>

        {/* Information */}
        <View style={[styles.card, styles.shadow, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <InfoLine t={t} icon="layers-outline" label="Type" value={report.targetType.charAt(0) + report.targetType.slice(1).toLowerCase()} />
          <InfoLine t={t} icon="pricetag-outline" label="Reason" value={report.reason} />
          <InfoLine t={t} icon="person-outline" label="Reported by" value={report.reporter?.name ?? "Unknown"} />
          <InfoLine t={t} icon="calendar-outline" label="Created" value={fmtStamp(report.createdAt)} />
          <InfoLine t={t} icon="refresh-outline" label="Updated" value={fmtStamp(report.updatedAt ?? report.createdAt)} />
          <InfoLine t={t} icon="chatbox-ellipses-outline" label="Details" value={report.description} />
        </View>

        {/* Reported content */}
        <View style={[styles.card, styles.shadow, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <View style={styles.headRow}>
            <View style={styles.headIcon}>
              <Ionicons name="document-text-outline" size={18} color={GREEN} />
            </View>
            <Text style={[styles.heading, { color: t.colors.textPrimary }]} numberOfLines={1}>
              {entityHeading}
            </Text>
            {!entity && <Badge label="Deleted" color={reportStatusColor("DELETED")} size="sm" />}
          </View>
          {entity ? (
            <>
              {!!entity.title && !!entity.content && <Text style={[styles.entityTitle, { color: t.colors.textPrimary }]}>{entity.title}</Text>}
              {!!bodyText && <Text style={[styles.body, { color: t.colors.textPrimary }]}>{bodyText}</Text>}
              {!!entity.options?.length && <InfoLine t={t} label="Options" value={entity.options.join(", ")} />}
              {!!entity.location && <InfoLine t={t} icon="location-outline" label="Location" value={entity.location} />}
              {!!entity.date && <InfoLine t={t} icon="calendar-outline" label="Date" value={entity.date} />}
              <View style={styles.ownerRow}>
                {owner ? (
                  <View style={styles.ownerInfo}>
                    <UserAvatar uri={ownerPhoto} name={owner} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.label, { color: t.colors.textSecondary }]}>{report.targetType === "COMMENT" ? "Comment by" : report.targetType === "USER" ? "User" : "By"}</Text>
                      <Text style={[styles.ownerName, { color: t.colors.textPrimary }]} numberOfLines={1}>
                        {owner}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
                {!!viewLabel && (
                  <Pressable onPress={openContent} disabled={busy} accessibilityRole="button" accessibilityLabel={viewLabel} style={[styles.viewBtn, busy && { opacity: 0.5 }]}>
                    <Ionicons name="eye-outline" size={16} color={GREEN} />
                    <Text style={styles.viewBtnText}>{viewLabel}</Text>
                  </Pressable>
                )}
              </View>
            </>
          ) : (
            <Text style={[styles.label, { color: t.colors.textSecondary, marginTop: 6 }]}>{deletedContentMessage(report.targetType)}</Text>
          )}
        </View>

        {/* Activity */}
        <View style={[styles.card, styles.shadow, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}>
          <View style={styles.headRow}>
            <View style={styles.headIcon}>
              <Ionicons name="time-outline" size={18} color={GREEN} />
            </View>
            <Text style={[styles.heading, { color: t.colors.textPrimary }]}>Activity</Text>
          </View>
          {activity.length === 0 ? (
            <Text style={[styles.label, { color: t.colors.textSecondary }]}>No activity recorded yet.</Text>
          ) : (
            activity.map((a, i) => (
              <View key={String(a.id)} style={styles.activityRow}>
                <View style={styles.timeline}>
                  <View style={[styles.dot, { backgroundColor: reportStatusColor(a.newStatus ?? (a.action === "SUBMITTED" ? "RESOLVED" : "ALL")) }]} />
                  {i < activity.length - 1 ? <View style={[styles.line, { backgroundColor: "#CDE9D6" }]} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: 12 }}>
                  <Text style={[styles.body, { color: t.colors.textPrimary }]}>{describe(a)}</Text>
                  {!!a.remarks && <Text style={[styles.label, { color: t.colors.textSecondary }]}>Remarks: {a.remarks}</Text>}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {showTakeAction && (
        <View style={[styles.footer, { backgroundColor: t.colors.white, borderTopColor: t.colors.border, paddingBottom: insets.bottom + 12 }]}>
          {/* TouchableOpacity + static style: NativeWind v4 (jsxImportSource) drops the function-style prop of Pressable,
              which left this button without background/size (the bug seen on device). */}
          <TouchableOpacity
            onPress={() => !busy && setSheetOpen(true)}
            disabled={busy}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Take Action"
            style={[styles.takeAction, busy && { opacity: 0.6 }]}
          >
            <Ionicons name="hammer-outline" size={20} color="#fff" />
            <Text style={styles.takeActionText}>Take Action</Text>
          </TouchableOpacity>
        </View>
      )}

      <ReportActionSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} actions={sheetActions} busyKey={busyKey} busy={busy} onSubmitContact={showTakeAction ? sendContactMessage : undefined} />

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
  summary: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  flagBox: { width: 48, height: 48, borderRadius: 14, backgroundColor: "#FDECEC", alignItems: "center", justifyContent: "center" },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  statusText: { fontSize: 12.5, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  shadow: { shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  title: { fontSize: 18, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  heading: { flex: 1, fontSize: 16, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  headRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: "#E8F6EC", alignItems: "center", justifyContent: "center" },
  entityTitle: { fontSize: 14, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  body: { fontFamily: "Roboto_400Regular", fontSize: 14, lineHeight: 21, letterSpacing: 0.2 },
  label: { fontFamily: "Roboto_400Regular", fontSize: 12.5, letterSpacing: 0.2 },
  infoLine: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  infoIcon: { width: 20, alignItems: "center", paddingTop: 1 },
  infoLabel: { width: 84, fontFamily: "Roboto_400Regular", fontSize: 13.5, letterSpacing: 0.2 },
  infoValue: { flex: 1, flexShrink: 1, fontFamily: "Roboto_700Bold", fontSize: 13.5, letterSpacing: 0.2 },
  ownerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 4 },
  ownerInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  ownerName: { fontSize: 14, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  viewBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: GREEN },
  viewBtnText: { color: GREEN, fontSize: 13.5, letterSpacing: 0.2, fontFamily: "Roboto_700Bold" },
  activityRow: { flexDirection: "row", gap: 10, alignItems: "stretch" },
  timeline: { alignItems: "center", width: 12, paddingTop: 5 },
  line: { width: 2, flex: 1, marginTop: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  scroll: { flex: 1 },
  // zIndex/elevation keep the bar above anything else laid over the bottom of the screen (e.g. Android overlays).
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, zIndex: 10, elevation: 10 },
  takeAction: { height: 54, borderRadius: 16, backgroundColor: GREEN, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  takeActionText: { color: "#fff", fontSize: 17, letterSpacing: 0.3, fontFamily: "Roboto_700Bold" },
});
