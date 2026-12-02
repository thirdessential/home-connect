// Single source of truth for report status labels/colours/transitions, shared by
// the admin list, admin details and the reporter's My Reports screen.
export type ReportStatus = "PENDING" | "REVIEWING" | "RESOLVED" | "REJECTED" | "DELETED";
export type ReportFilter = "ALL" | ReportStatus;

export const REPORT_FILTERS: ReportFilter[] = ["ALL", "PENDING", "REVIEWING", "RESOLVED", "DELETED", "REJECTED"];

export const reportStatusLabel = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : "");

const COLORS: Record<string, string> = {
  PENDING: "#D97706", // amber
  REVIEWING: "#2563EB", // blue
  RESOLVED: "#16A34A", // green
  DELETED: "#DC2626", // red
  REJECTED: "#DC2626", // red
  ALL: "#64748B", // neutral
};
export const reportStatusColor = (s: string) => COLORS[s?.toUpperCase()] ?? COLORS.ALL;

const NEXT: Record<string, ReportStatus[]> = {
  PENDING: ["REVIEWING", "RESOLVED", "REJECTED", "DELETED"],
  REVIEWING: ["RESOLVED", "REJECTED", "DELETED"],
};
/** Statuses a report may move to; final states (resolved/rejected/deleted) return []. */
export const allowedReportTransitions = (status: string): ReportStatus[] => NEXT[status?.toUpperCase()] ?? [];
export const isFinalReportStatus = (status: string) => allowedReportTransitions(status).length === 0;

const VIEW_LABEL: Record<string, string> = {
  POST: "View Post", POLL: "View Poll", EVENT: "View Event", USER: "View User", BUSINESS: "View Business",
};
export const viewButtonLabel = (type: string) => VIEW_LABEL[type] ?? null;

const DELETED_TEXT: Record<string, string> = {
  POST: "This post has been deleted.", POLL: "This poll has been deleted.", EVENT: "This event has been deleted.",
  USER: "This user account has been deleted.", BUSINESS: "This business account has been deleted.",
};
export const deletedContentMessage = (type: string) => DELETED_TEXT[type] ?? "This content has been deleted.";
