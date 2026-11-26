// Sindoor Theme System
// Token-based light/dark themes with simple ThemeContext for React Native

import React, { createContext, useContext, useMemo } from 'react';
import { ColorSchemeName, useColorScheme, Dimensions } from 'react-native';
import { manropeFamily } from './fonts';

export type ColorRoles = {
    background: string;
    surface: string;
    surfaceAlt: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    primary: string;
    disablePrimary: string;
    themeTextColor: string;
    lightBackground: string;
    slateColor: string;
    primaryStrong: string;
    primaryWeak: string;
    success: string;
    warning: string;
    error: string;
    focus: string;
    disabled: string;
    skeletonBase: string;
    skeletonHighlight: string;
    gray1: string;

    // ---- Post-login global design system additions (additive; auth screens
    // use assets/constants/auth.constant.ts and never read these) ----
    white: string;
    black: string;
    cardBackground: string;
    text: string; // alias of textPrimary
    secondaryText: string; // alias of textSecondary
    // Centralized post-login brand accent (green) — kept separate from
    // `primary` (orange, still used by pre-existing screens) so this rollout
    // never silently recolors unrelated buttons.
    brand: string;
    brandDark: string;
    brandWeak: string;
    /** Foreground for content sitting on a `brand`-filled surface. */
    onBrand: string;
    heading1: string;
    heading2: string;
    heading3: string;
    heading4: string;
    heading5: string;
    heading6: string;
};

export type Typography = {
    h1: { fontSize: number; lineHeight: number; fontFamily?: string };
    h2: { fontSize: number; lineHeight: number; fontFamily?: string };
    h3: { fontSize: number; lineHeight: number; fontFamily?: string };
    h4: { fontSize: number; lineHeight: number; fontFamily?: string };
    h5: { fontSize: number; lineHeight: number; fontFamily?: string };
    h6: { fontSize: number; lineHeight: number; fontFamily?: string };
    button1: { fontSize: number; lineHeight: number;  };
    buttonText: { fontSize: number; lineHeight: number;  };
    body: { fontSize: number; lineHeight: number; color?: string };
    bodySmall: { fontSize: number; lineHeight: number;  };
    small: { fontSize: number; lineHeight: number;  };
    text: { fontSize: number; lineHeight: number;  };
    label: { fontSize: number; lineHeight: number;  };
    caption: { fontSize: number; lineHeight: number;  };
    iconText: { fontSize: number; lineHeight: number;  };
    // Role tokens — use these instead of hardcoding sizes/weights.
    screenTitle: { fontSize: number; lineHeight: number; fontFamily?: string };
    modalTitle: { fontSize: number; lineHeight: number; fontFamily?: string };
    sectionTitle: { fontSize: number; lineHeight: number; fontFamily?: string };
    cardTitle: { fontSize: number; lineHeight: number; fontFamily?: string };
    input: { fontSize: number; lineHeight: number; fontFamily?: string };
    error: { fontSize: number; lineHeight: number; fontFamily?: string };
    tabLabel: { fontSize: number; lineHeight: number; fontFamily?: string };
    timestamp: { fontSize: number; lineHeight: number; fontFamily?: string };
    fontFamily?: string; // Add font family support
};

export type Spacing = { xs: number; s: number; m: number; l: number; xl: number; xxl: number };

export type Radii = { s: number; m: number; l: number; pill: number; small: number; medium: number; large: number; round: number };

export type IconSizes = {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
};

export type Theme = {
    isDark: boolean;
    colors: ColorRoles;
    typography: Typography;
    spacing: Spacing;
    radii: Radii;
    iconSizes: IconSizes;
    elevation: { card1: any; card2: any; modal: any };
};

export const screenSize = {
    height: Dimensions.get('window').height,
    width: Dimensions.get('window').width,
};


//Global function
export function getWidth(size: any) {
    return (size / 375) * screenSize.width;
}
export function getHeight(size: any) {
    return (size / 812) * screenSize.height;
}


const spacing: Spacing = {
    xs: getWidth(4),
    s: getWidth(8),
    m: getWidth(12),
    l: getWidth(16),
    xl: getWidth(24),
    xxl: getWidth(32)
};
const radii: Radii = {
    s: getWidth(8),
    m: getWidth(12),
    l: getWidth(16),
    pill: getWidth(24),
    // Aliases matching the global-design-system naming (`radius.small` etc.)
    small: getWidth(8),
    medium: getWidth(12),
    large: getWidth(16),
    round: 999,
};
const iconSizes: IconSizes = {
    xs: getWidth(16),
    sm: getWidth(20),
    md: getWidth(24),
    lg: getWidth(28),
    xl: getWidth(44),
    xxl: getWidth(32)
};

// Typography matching HTML: font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif
// fontFamily on each entry resolves to the Manrope weight that matches its
// fontWeight (custom fonts don't reliably synthesize bold, so each weight
// needs its own font file/family rather than relying on `fontWeight` alone).
export const typography: Typography = {
    h1: { fontSize: getWidth(24), lineHeight: getWidth(31), fontFamily: manropeFamily('700') } as any,
    h2: { fontSize: getWidth(22), lineHeight: getWidth(29), fontFamily: manropeFamily('800') } as any,
    h3: { fontSize: getWidth(18), lineHeight: getWidth(24), fontFamily: manropeFamily('700') } as any,
    h4: { fontSize: getWidth(16), lineHeight: getWidth(22), fontFamily: manropeFamily('600') } as any,
    h5: { fontSize: getWidth(15), lineHeight: getWidth(21), fontFamily: manropeFamily('600') } as any,
    h6: { fontSize: getWidth(13), lineHeight: getWidth(18), fontFamily: manropeFamily('600') } as any,
    body: { fontSize: getWidth(16), lineHeight: getHeight(22),  color: '#1F2937', fontFamily: manropeFamily('400') } as any, // color: var(--text)
    bodySmall: { fontSize: getWidth(13), lineHeight: getHeight(19),  fontFamily: manropeFamily('400') } as any,
    button1: { fontSize: getWidth(14), lineHeight: getHeight(20), fontFamily: manropeFamily('600') } as any,
    buttonText: { fontSize: getWidth(14), lineHeight: getHeight(20), fontFamily: manropeFamily('600') } as any,
    text: { fontSize: getWidth(14), lineHeight: getHeight(20),  fontFamily: manropeFamily('400') } as any,
    label: { fontSize: getWidth(13), lineHeight: getHeight(18), fontFamily: manropeFamily('600') } as any,
    caption: { fontSize: getWidth(11), lineHeight: getHeight(15),  fontFamily: manropeFamily('400') } as any,
    small: { fontSize: getWidth(12), lineHeight: getHeight(18),  fontFamily: manropeFamily('400') } as any,
    iconText: { fontSize: getWidth(12), lineHeight: getHeight(16), fontFamily: manropeFamily('600') } as any,
    // Role tokens (single source of truth; uiTheme.typography derives from this object).
    screenTitle: { fontSize: getWidth(18), lineHeight: getHeight(24), fontFamily: manropeFamily('700') } as any,
    modalTitle: { fontSize: getWidth(18), lineHeight: getHeight(24), fontFamily: manropeFamily('700') } as any,
    sectionTitle: { fontSize: getWidth(16), lineHeight: getHeight(22), fontFamily: manropeFamily('700') } as any,
    cardTitle: { fontSize: getWidth(15), lineHeight: getHeight(21), fontFamily: manropeFamily('700') } as any,
    input: { fontSize: getWidth(14), lineHeight: getHeight(20), fontFamily: manropeFamily('400') } as any,
    error: { fontSize: getWidth(12), lineHeight: getHeight(16), fontFamily: manropeFamily('500') } as any,
    tabLabel: { fontSize: getWidth(11), lineHeight: getHeight(14), fontFamily: manropeFamily('600') } as any,
    timestamp: { fontSize: getWidth(11), lineHeight: getHeight(15), fontFamily: manropeFamily('400') } as any,
    fontFamily: manropeFamily('400'), // default/base family (Heading/Label resolve their own per-weight family)
};

const lightColors: ColorRoles = {
    background: '#FCFBF8', // var(--bg) from HTML
    surface: '#FFFFFF', // var(--card) from HTML
    surfaceAlt: '#F1F5F9', // Slate 100 - from web app
    border: '#E2E8F0', // Slate 200 - from web app
    textPrimary: '#1F2937', // var(--text) from HTML - exact match
    textSecondary: '#6B7280', // var(--muted) from HTML - exact match
    primary: '#15803D', // var(--accent) from HTML - exact match
    disablePrimary: '#FDBA74',
    themeTextColor: '#F97316',
    lightBackground: '#FFF7ED',
    slateColor: '#f3f4f6',
    primaryStrong: '#1E40AF', // Blue 800 - from web app
    primaryWeak: '#EFF6FF', // Blue 50 - from web app
    success: '#10B981', // Green 500 - from web app
    warning: '#F59E0B', // Yellow 500 - from web app
    error: '#EF4444', // Red 500 - from web app
    focus: '#2DD4BF', // Teal 400 - from web app
    disabled: '#CBD5E1', // Slate 300
    skeletonBase: '#E2E8F0',
    skeletonHighlight: '#F8FAFC',
    gray1: '#F9FAFB',

    white: '#FFFFFF',
    black: '#000000',
    cardBackground: '#FFFFFF',
    text: '#1F2937',
    secondaryText: '#6B7280',
    brand: '#15803D',
    brandDark: '#166534',
    brandWeak: '#E7F5EC',
    onBrand: '#FFFFFF',
    heading1: '#1F2937',
    heading2: '#1F2937',
    heading3: '#1F2937',
    heading4: '#1F2937',
    heading5: '#1F2937',
    heading6: '#1F2937',
};

const darkColors: ColorRoles = {
    background: '#0F172A', // Slate 900
    surface: '#1E293B', // Slate 800
    surfaceAlt: '#334155', // Slate 700
    border: '#475569', // Slate 600
    textPrimary: '#F8FAFC', // Slate 50 (corrected from #374151 which is Slate 700 and was making text invisible on dark bg)
    textSecondary: '#CBD5E1', // Slate 300
    primary: '#818CF8', // Indigo 400/500 for dark
    disablePrimary: '#a5b4fc',
    themeTextColor: '#C7D2FE',
    lightBackground: '#1E293B',
    slateColor: '#1e293b',
    primaryStrong: '#6366F1',
    primaryWeak: '#111827',
    success: '#10B981',
    warning: '#F59E0B',
    error: '#FB7185',
    focus: '#22D3EE',
    disabled: '#334155',
    skeletonBase: '#334155',
    skeletonHighlight: '#1E293B',
    gray1: '#1F2937',

    white: '#FFFFFF',
    black: '#000000',
    cardBackground: '#1E293B',
    text: '#F8FAFC',
    secondaryText: '#CBD5E1',
    brand: '#22C55E',
    brandDark: '#16A34A',
    brandWeak: '#0F2A1A',
    onBrand: '#052E16',
    heading1: '#F8FAFC',
    heading2: '#F8FAFC',
    heading3: '#F8FAFC',
    heading4: '#F8FAFC',
    heading5: '#F8FAFC',
    heading6: '#F8FAFC',
};

const elevation = (isDark: boolean) => ({
    card1: isDark ? { elevation: 1 } : { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: getWidth(4), shadowOffset: { width: 0, height: getHeight(2) } },
    card2: isDark ? { elevation: 2 } : { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: getWidth(8), shadowOffset: { width: 0, height: getHeight(4) } },
    modal: isDark ? { elevation: 8 } : { shadowColor: '#000', shadowOpacity: 0.24, shadowRadius: getWidth(16), shadowOffset: { width: 0, height: getHeight(8) } },
});

export const buildTheme = (scheme: ColorSchemeName): Theme => {
    const isDark = scheme === 'dark';
    const colors = isDark ? darkColors : lightColors;
    return { isDark, colors, typography, spacing, radii, iconSizes, elevation: elevation(isDark) };
};

const ThemeContext = createContext<Theme | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode; forceScheme?: ColorSchemeName }> = ({ children, forceScheme }) => {
    const scheme = useColorScheme();
    const theme = useMemo(() => buildTheme(forceScheme ?? scheme ?? 'light'), [forceScheme, scheme]);
    return React.createElement(ThemeContext.Provider, { value: theme }, children);
};

export const useTheme = () => {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
    return ctx;
};

export const navFromTheme = (t: Theme) => ({
    dark: t.isDark,
    colors: {
        primary: t.colors.primary,
        background: t.colors.white,
        card: t.colors.surface,
        text: t.colors.textPrimary,
        border: t.colors.border,
        notification: t.colors.primaryStrong,
    },
    // Provide fonts expected by React Navigation v7
    fonts: {
        regular: { fontFamily: manropeFamily('400'), fontWeight: '400' as const },
        medium: { fontFamily: manropeFamily('500'), fontWeight: '500' as const },
        bold: { fontFamily: manropeFamily('700'), fontWeight: '700' as const },
        heavy: { fontFamily: manropeFamily('800'), fontWeight: '800' as const },
    },
});

export const palette = {
    blue: { bg: "#EFF6FF", border: "#3B82F6", title: "#1E40AF", sub: "#1F2937", icon: "#3B82F6" },
    yellow: { bg: "#FEF9C3", border: "#F59E0B", title: "#92400E", sub: "#374151", icon: "#F59E0B" },
    green: { bg: "#DCFCE7", border: "#10B981", title: "#065F46", sub: "#374151", icon: "#10B981" },
};

// ---- Admin Dashboard design tokens (from the static mockup's :root vars) ----
// Reuse `useTheme()` colors wherever an equivalent already exists (brand/
// brandDark for green, surface, border, textPrimary/textSecondary). These are
// only the tokens the base theme doesn't have: the warm cream background,
// the secondary surface tint, and the category accent/tint pairs used for
// badges, stat icon chips and entity tags across the admin dashboard screens.
export const adminDashboardColors = {
    bg: "#FAF8F3",
    surface2: "#F3F1EA",
    textFaint: "#9A9C90",
    greenTint: "#E4F3EA",
    purple: "#6E4FE8",
    purpleTint: "#EFEBFD",
    blue: "#2F5FE0",
    blueTint: "#EAF0FE",
    amber: "#B9741B",
    amberTint: "#FBEEDD",
    red: "#C43D2B",
    redTint: "#FBEAE6",
};

// Mockup's --r-lg/--r-md/--r-sm — literal px radii (not the app's scaled
// `radii` tokens) so cards/pills/inputs match the reference exactly.
export const adminDashboardRadii = { lg: 18, md: 14, sm: 10 };