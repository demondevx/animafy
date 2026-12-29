import { Path2D, PathOp, combinePaths, roundPath } from 'animafy-core';

export type TemplateColorSpace = 'srgb' | 'display-p3';

export const STUDIO_TEXT_STYLE = {
    fontKerning: 'normal',
    textRendering: 'optimizeLegibility'
} as const;

export const LABEL_TEXT_STYLE = {
    fontKerning: 'normal',
    textRendering: 'optimizeLegibility',
    fontVariantCaps: 'small-caps'
} as const;

/** Builds a clean vector ring (annulus) via Path2D CSG difference for conic accent halos. */
export function createConicRingPath(
    cx: number,
    cy: number,
    innerRadius: number,
    outerRadius: number
): Path2D {
    const outer = new Path2D();
    outer.arc(cx, cy, outerRadius, 0, Math.PI * 2);
    const inner = new Path2D();
    inner.arc(cx, cy, innerRadius, 0, Math.PI * 2);
    return combinePaths(outer, inner, PathOp.Difference);
}

/** Builds a geometric diamond-star emblem using Path2D CSG union and corner rounding. */
export function createCrestPath(cx: number, cy: number, radius: number): Path2D {
    const diamond = new Path2D();
    diamond.moveTo(cx, cy - radius);
    diamond.lineTo(cx + radius, cy);
    diamond.lineTo(cx, cy + radius);
    diamond.lineTo(cx - radius, cy);
    diamond.closePath();

    const s = radius * 0.62;
    const square = new Path2D();
    square.rect(cx - s, cy - s, s * 2, s * 2);

    const merged = combinePaths(diamond, square, PathOp.Union);
    return roundPath(merged, Math.max(1, radius * 0.16));
}

export interface ThemeColors {
    background: string;
    backgroundEnd: string;
    surface: string;
    surfaceGlass: string;
    border: string;
    accent: string;
    accentSecondary: string;
    accentGlow: string;
    primaryText: string;
    secondaryText: string;
    trackBg: string;
}

export type ThemeName =
    | 'neon'
    | 'cyberpunk'
    | 'aurora'
    | 'ocean'
    | 'sunset'
    | 'emerald'
    | 'dark'
    | 'light'
    | 'pastel';

export const THEMES: Record<string, ThemeColors> = {
    neon: {
        background: '#09090F',
        backgroundEnd: '#171126',
        surface: '#13131E',
        surfaceGlass: 'rgba(18, 18, 30, 0.68)',
        border: 'rgba(255, 255, 255, 0.11)',
        accent: '#FF2E63',
        accentSecondary: '#A855F7',
        accentGlow: 'rgba(255, 46, 99, 0.55)',
        primaryText: '#FFFFFF',
        secondaryText: '#94A3B8',
        trackBg: 'rgba(255, 255, 255, 0.08)'
    },
    cyberpunk: {
        background: '#080B1A',
        backgroundEnd: '#1A0B2E',
        surface: '#11162B',
        surfaceGlass: 'rgba(14, 19, 38, 0.68)',
        border: 'rgba(0, 240, 255, 0.20)',
        accent: '#00F0FF',
        accentSecondary: '#FF007F',
        accentGlow: 'rgba(0, 240, 255, 0.55)',
        primaryText: '#F8FAFC',
        secondaryText: '#94A3B8',
        trackBg: 'rgba(0, 240, 255, 0.10)'
    },
    aurora: {
        background: '#06131F',
        backgroundEnd: '#13112C',
        surface: '#0F1C2E',
        surfaceGlass: 'rgba(13, 24, 40, 0.66)',
        border: 'rgba(56, 189, 248, 0.16)',
        accent: '#34D399',
        accentSecondary: '#38BDF8',
        accentGlow: 'rgba(52, 211, 153, 0.50)',
        primaryText: '#F8FAFC',
        secondaryText: '#94A3B8',
        trackBg: 'rgba(255, 255, 255, 0.08)'
    },
    ocean: {
        background: '#070E1E',
        backgroundEnd: '#0F2442',
        surface: '#0E1A32',
        surfaceGlass: 'rgba(14, 26, 50, 0.68)',
        border: 'rgba(96, 165, 250, 0.16)',
        accent: '#3B82F6',
        accentSecondary: '#06B6D4',
        accentGlow: 'rgba(59, 130, 246, 0.55)',
        primaryText: '#FFFFFF',
        secondaryText: '#93C5FD',
        trackBg: 'rgba(255, 255, 255, 0.09)'
    },
    sunset: {
        background: '#160B18',
        backgroundEnd: '#2B1216',
        surface: '#211220',
        surfaceGlass: 'rgba(30, 16, 29, 0.68)',
        border: 'rgba(251, 146, 60, 0.16)',
        accent: '#F97316',
        accentSecondary: '#EC4899',
        accentGlow: 'rgba(249, 115, 22, 0.55)',
        primaryText: '#FFF7ED',
        secondaryText: '#FDBA74',
        trackBg: 'rgba(255, 255, 255, 0.09)'
    },
    emerald: {
        background: '#051510',
        backgroundEnd: '#0B291E',
        surface: '#0C2119',
        surfaceGlass: 'rgba(12, 33, 25, 0.68)',
        border: 'rgba(16, 185, 129, 0.18)',
        accent: '#10B981',
        accentSecondary: '#14B8A6',
        accentGlow: 'rgba(16, 185, 129, 0.55)',
        primaryText: '#ECFDF5',
        secondaryText: '#6EE7B7',
        trackBg: 'rgba(255, 255, 255, 0.09)'
    },
    dark: {
        background: '#0F1117',
        backgroundEnd: '#181B26',
        surface: '#161922',
        surfaceGlass: 'rgba(22, 25, 34, 0.75)',
        border: 'rgba(255, 255, 255, 0.09)',
        accent: '#5865F2',
        accentSecondary: '#818CF8',
        accentGlow: 'rgba(88, 101, 242, 0.50)',
        primaryText: '#F2F3F5',
        secondaryText: '#949BA4',
        trackBg: 'rgba(255, 255, 255, 0.08)'
    },
    light: {
        background: '#EEF2FF',
        backgroundEnd: '#E0E7FF',
        surface: '#FFFFFF',
        surfaceGlass: 'rgba(255, 255, 255, 0.82)',
        border: 'rgba(99, 102, 241, 0.18)',
        accent: '#4F46E5',
        accentSecondary: '#EC4899',
        accentGlow: 'rgba(79, 70, 229, 0.32)',
        primaryText: '#0F172A',
        secondaryText: '#475569',
        trackBg: 'rgba(15, 23, 42, 0.08)'
    },
    pastel: {
        background: '#FFF1F5',
        backgroundEnd: '#F3E8FF',
        surface: '#FFE4EC',
        surfaceGlass: 'rgba(255, 245, 248, 0.80)',
        border: 'rgba(244, 114, 182, 0.25)',
        accent: '#EC4899',
        accentSecondary: '#A855F7',
        accentGlow: 'rgba(236, 72, 153, 0.35)',
        primaryText: '#3B0764',
        secondaryText: '#7E22CE',
        trackBg: 'rgba(88, 28, 135, 0.09)'
    }
};

export function resolveTheme(theme: string, customColors?: Partial<ThemeColors>): ThemeColors {
    const base = THEMES[theme] ?? THEMES.neon;
    if (!customColors) return base;
    return { ...base, ...customColors };
}
