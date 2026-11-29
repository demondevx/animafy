import { GlobalFonts } from '@napi-rs/canvas';

export const DEFAULT_FONT_FAMILY =
    'Inter, "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, "Noto Sans", "Liberation Sans", sans-serif';

export const MONO_FONT_FAMILY =
    '"JetBrains Mono", "Cascadia Code", Consolas, "SFMono-Regular", "Liberation Mono", "Courier New", monospace';

export type FontWeightValue =
    | number
    | 'thin'
    | 'light'
    | 'normal'
    | 'regular'
    | 'medium'
    | 'semibold'
    | 'bold'
    | 'extrabold'
    | 'black';

export function resolveFontWeight(weight?: FontWeightValue): number {
    if (typeof weight === 'number') {
        return Math.max(100, Math.min(900, Math.round(weight)));
    }
    switch (weight) {
        case 'thin': return 200;
        case 'light': return 300;
        case 'medium': return 500;
        case 'semibold': return 600;
        case 'bold': return 700;
        case 'extrabold': return 800;
        case 'black': return 900;
        case 'normal':
        case 'regular':
        default:
            return 400;
    }
}

/**
 * Normalizes generic CSS font family keywords ('sans-serif', 'monospace')
 * into explicit modern OS font stacks so Skia never picks unintended condensed fonts (e.g. Agency FB).
 */
export function normalizeFontFamily(fontFamily?: string): string {
    if (!fontFamily) return DEFAULT_FONT_FAMILY;
    const trimmed = fontFamily.trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'sans-serif') {
        return DEFAULT_FONT_FAMILY;
    }
    if (trimmed.toLowerCase() === 'monospace') {
        return MONO_FONT_FAMILY;
    }
    return trimmed;
}

/**
 * Registers a custom .ttf, .otf, or .woff2 font from a file path or Buffer.
 */
export function registerFont(source: string | Buffer, familyAlias?: string): boolean {
    if (Buffer.isBuffer(source)) {
        return GlobalFonts.register(source, familyAlias) !== null;
    }
    return GlobalFonts.registerFromPath(source, familyAlias) !== null;
}

/**
 * Checks whether a font family is registered and available to the rendering engine.
 */
export function hasFont(familyName: string): boolean {
    return GlobalFonts.has(familyName);
}

/**
 * Registers all valid font files found inside a directory.
 */
export function loadFontsFromDir(dirPath: string): number {
    return GlobalFonts.loadFontsFromDir(dirPath);
}
