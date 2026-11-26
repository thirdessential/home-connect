// New global UI system for post-login screens — deliberately separate from
// theme.ts (which stays untouched). Reuses the existing responsive helpers
// instead of duplicating them.
import { getHeight, getWidth } from "./theme";
import { manropeFamily } from "./fonts";
import { typography as baseTypography } from "./theme";

export { getHeight, getWidth };

// The reference screens (Home feed, Event cards, bottom nav active state)
// consistently use this dark green as the brand accent — centralized here so
// changing it in one place updates every Global* component.
export const colors = {
  primary: "#15803D",
  primaryDark: "#166534",
  primaryLight: "#DCFCE7",
  background: "#F8FAF9",
  surface: "#FFFFFF",
  card: "#FFFFFF",
  textPrimary: "#1F2937",
  textSecondary: "#6B7280",
  textMuted: "#9CA3AF",
  border: "#E5E7EB",
  divider: "#F1F5F9",
  white: "#FFFFFF",
  black: "#000000",
  success: "#16A34A",
  warning: "#F59E0B",
  error: "#DC2626",
  orange: "#15803D",
  icon: "#374151",
  disabled: "#D1D5DB",
};

export const darkColors: typeof colors = {
  ...colors,
  background: "#0F172A",
  surface: "#1E293B",
  card: "#1E293B",
  textPrimary: "#F8FAFC",
  textSecondary: "#CBD5E1",
  textMuted: "#94A3B8",
  border: "#334155",
  divider: "#334155",
  icon: "#E5E7EB",
  disabled: "#475569",
};

// Derived from theme.ts so there is ONE type scale. (This file previously carried its own,
// conflicting sizes — e.g. h1 28 vs 24, body 15 vs 16, button 15 vs 14.)
export const typography = {
  h1: baseTypography.h1,
  h2: baseTypography.h2,
  h3: baseTypography.h3,
  h4: baseTypography.h4,
  h5: baseTypography.h5,
  h6: baseTypography.h6,
  body: baseTypography.body,
  bodyMedium: { ...baseTypography.body, fontFamily: manropeFamily("600") },
  bodySmall: baseTypography.bodySmall,
  caption: baseTypography.caption,
  label: baseTypography.label,
  button: baseTypography.button1,
  screenTitle: baseTypography.screenTitle,
  modalTitle: baseTypography.modalTitle,
  sectionTitle: baseTypography.sectionTitle,
  cardTitle: baseTypography.cardTitle,
  input: baseTypography.input,
  error: baseTypography.error,
  tabLabel: baseTypography.tabLabel,
  timestamp: baseTypography.timestamp,
};

export const spacing = {
  xs: getWidth(4),
  sm: getWidth(8),
  md: getWidth(12),
  lg: getWidth(16),
  xl: getWidth(24),
  xxl: getWidth(32),
};

export const radius = {
  sm: getWidth(8),
  md: getWidth(12),
  lg: getWidth(16),
  xl: getWidth(20),
  round: 999,
};

export const dimensions = {
  buttonHeight: getHeight(48),
  inputHeight: getHeight(48),
  iconSm: getWidth(18),
  iconMd: getWidth(22),
  iconLg: getWidth(28),
  screenPadding: getWidth(16),
};

export const uiTheme = {
  colors,
  darkColors,
  typography,
  spacing,
  radius,
  dimensions,
  components: {
    buttonHeight: dimensions.buttonHeight,
    inputHeight: dimensions.inputHeight,
  },
};

export type UiTheme = typeof uiTheme;
