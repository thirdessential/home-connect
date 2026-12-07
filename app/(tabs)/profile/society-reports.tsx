// Admin/Super Admin only — all reports submitted society-wide. Frontend hides
// the nav entry for other roles; backend enforces the real authorization on
// GET /api/admin/reports.
import Badge from "@/components/UI/Badge";
import NoDataCard from "@/components/common/NoDataCard";
import Skeleton from "@/components/UI/Skeleton";
import TitleHeader from "@/components/UI/TitleHeader";
import { Get } from "@/lib/httpMethods";
import { useTheme } from "@/theme/theme";
import { REPORT_FILTERS, ReportFilter, reportStatusColor, reportStatusLabel } from "@/lib/reportStatus";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ReportedEntity = {
  title?: string | null;
  content?: string | null;
  image?: string | null;
  profileImage?: string | null;
  author?: { name: string; profileImage?: string | null } | null;
} | null;

type AdminReport = {
  id: number | string;
  targetType: string;
  targetId: number | string;
  reportedEntity?: ReportedEntity;
  reportedTitle?: string | null;
  contentDeleted?: boolean;
  reason: string;
  description?: string;
  status: string;
  reporter?: { id: number | string; name: string; profileImage?: string | null };
  createdAt: string;
  updatedAt?: string;
};

export default function SocietyReportsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // The dashboard passes the selected society; the backend re-checks that the
  // caller may administer it (403 otherwise) and, for a society admin, always
  // limits the queue to their own society regardless of this param.
  const { societyId } = useLocalSearchParams<{ societyId?: string }>();
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState<ReportFilter>("PENDING");
  const [counts, setCounts] = useState<Record<string, number>>({});
  // Guards against out-of-order responses when tabs are switched quickly.
  const requestSeq = useRef(0);

  const load = useCallback(async (pageToLoad = 1, activeFilter: ReportFilter = filter) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      // Real shape: { success, data: { reports: [...], pagination: { page, totalPages } } }
      const res = await Get<{ success: boolean; data: { reports: AdminReport[]; counts?: Record<string, number>; pagination: { page: number; totalPages: number } } }>(
        `/api/admin/reports?page=${pageToLoad}&limit=20${activeFilter !== "ALL" ? `&status=${activeFilter}` : ""}${societyId ? `&societyId=${encodeURIComponent(String(societyId))}` : ""}`,
      );
      if (seq !== requestSeq.current) return;
      const rows = res?.data?.reports ?? [];
      if (res?.data?.counts) setCounts(res.data.counts);
      setReports((prev) => {
        if (pageToLoad <= 1) return rows;
        const seen = new Set(prev.map((r) => String(r.id)));
        return [...prev, ...rows.filter((r) => !seen.has(String(r.id)))];
      });
      setPage(res?.data?.pagination?.page ?? pageToLoad);
      setTotalPages(res?.data?.pagination?.totalPages ?? 1);
    } catch (err: any) {
      if (seq === requestSeq.current) setError(err?.message ?? "Failed to load reports");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [societyId, filter]);

  // Refetch on focus too, so a moderation action in Report Details is reflected
  // (list + counts) as soon as the admin comes back.
  useFocusEffect(
    useCallback(() => {
      void load(1);
    }, [load]),
  );

  const selectFilter = (f: ReportFilter) => {
    if (f === filter) return;
    setFilter(f);
    setReports([]);
  };

  return (
    <View style={[styles.container, { backgroundColor: t.colors.white, paddingTop: insets.top }]}>
      <TitleHeader title="Society Reports" onBackPress={() => router.back()} />
      <View style={[styles.tabsWrap, { borderBottomColor: t.colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {REPORT_FILTERS.map((f) => {
            const active = f === filter;
            // One selected style for every tab (status colours live only on the row badges).
            const color = t.colors.brand;
            return (
              <TouchableOpacity
                key={f}
                onPress={() => selectFilter(f)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.tab, { borderBottomColor: active ? color : "transparent" }]}
              >
                <Text style={[styles.tabText, { color: active ? color : t.colors.textSecondary }]}>
                  {reportStatusLabel(f)}
                  {counts[f] != null ? ` (${counts[f]})` : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
      {loading && reports.length === 0 ? (
        <View style={styles.skeletons}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={84} borderRadius={12} style={styles.skeleton} />
          ))}
        </View>
      ) : error ? (
        <NoDataCard iconName="alert-circle-outline" message="Couldn't load reports" subText={error} />
      ) : (
        <FlatList
          data={reports}
          extraData={filter}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }, reports.length === 0 && styles.listEmpty]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(1)} />}
          ListEmptyComponent={
            <NoDataCard
              iconName="flag-outline"
              message={filter === "ALL" ? "No reports submitted" : `No ${reportStatusLabel(filter).toLowerCase()} reports`}
              subText="Reports residents submit will appear here."
            />
          }
          renderItem={({ item }) => {
            const entity = item.reportedEntity;
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push({ pathname: "/profile/report-details", params: { report: JSON.stringify(item) } })}
                style={[styles.row, { borderColor: t.colors.border, backgroundColor: t.colors.surface }]}
              >
                <View style={styles.rowTitleLine}>
                  <Text style={[styles.rowTitle, { color: t.colors.textPrimary }]}>
                    {item.targetType}
                    {`: ${item.reportedTitle ?? entity?.title ?? entity?.content ?? `#${item.targetId}`}`}
                    {!entity ? " (Deleted)" : ""}
                  </Text>
                  <Badge label={reportStatusLabel(item.status)} color={reportStatusColor(item.status)} size="sm" />
                </View>
                {!!entity?.content && !!entity?.title && (
                  <Text style={[styles.rowMeta, { color: t.colors.textSecondary }]} numberOfLines={2}>{entity.content}</Text>
                )}
                {!!entity?.author?.name && (
                  <Text style={[styles.rowMeta, { color: t.colors.textSecondary }]}>By: {entity.author.name}</Text>
                )}
                {!!item.reporter?.name && (
                  <Text style={[styles.rowMeta, { color: t.colors.textSecondary }]}>Reported by: {item.reporter.name}</Text>
                )}
                <Text style={[styles.rowMeta, { color: t.colors.textSecondary }]}>Reason: {item.reason}</Text>
                {!!item.description && (
                  <Text style={[styles.rowMeta, { color: t.colors.textSecondary }]}>{item.description}</Text>
                )}
                <Text style={[styles.rowMeta, { color: t.colors.textSecondary }]}>
                  Created: {new Date(item.createdAt).toLocaleString()}
                  {item.updatedAt ? `  •  Updated: ${new Date(item.updatedAt).toLocaleString()}` : ""}
                </Text>
              </TouchableOpacity>
            );
          }}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (!loading && page < totalPages) void load(page + 1);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  skeletons: { paddingHorizontal: 16, paddingTop: 12 },
  skeleton: { marginBottom: 12 },
  list: { paddingHorizontal: 16, paddingTop: 8 },
  listEmpty: { flexGrow: 1, justifyContent: "center" },
  row: { padding: 12, marginBottom: 12, borderRadius: 12, borderWidth: 1, gap: 4 },
  tabsWrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  tabs: { paddingHorizontal: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 3 },
  tabText: { fontSize: 13, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  rowTitleLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowTitle: { fontSize: 15, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", flexShrink: 1 },
  rowMeta: { fontFamily: "Roboto_400Regular", fontSize: 12, letterSpacing: 0.25, marginTop: 1 },
});
