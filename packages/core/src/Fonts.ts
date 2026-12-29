import {
    GlobalFonts,
    FontKey,
    setTextRenderer,
    getTextRenderer,
    type FontFaceDescriptors,
    type FontVariationAxis,
    type TextRenderer,
} from '@napi-rs/canvas';

export { GlobalFonts, FontKey, setTextRenderer, getTextRenderer };
export type { FontFaceDescriptors, FontVariationAxis, TextRenderer };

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
 * Registers a custom .ttf, .otf, or .woff2 font from a file path or Buffer
 * and returns its FontKey handle, or null if registration failed.
 */
export function registerFontKey(
    source: string | Buffer,
    familyAlias?: string,
    descriptors?: FontFaceDescriptors
): FontKey | null {
    if (Buffer.isBuffer(source)) {
        return GlobalFonts.register(source, familyAlias, descriptors);
    }
    return GlobalFonts.registerFromPath(source, familyAlias, descriptors);
}

/**
 * Registers a custom .ttf, .otf, or .woff2 font from a file path or Buffer.
 */
export function registerFont(
    source: string | Buffer,
    familyAlias?: string,
    descriptors?: FontFaceDescriptors
): boolean {
    return registerFontKey(source, familyAlias, descriptors) !== null;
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

/**
 * Assigns an alias name to an already registered font family.
 */
export function setFontAlias(fontName: string, alias: string): boolean {
    return GlobalFonts.setAlias(fontName, alias);
}

/**
 * Unregisters a single font previously returned by registerFontKey().
 */
export function removeFont(key: FontKey): boolean {
    return GlobalFonts.remove(key);
}

/**
 * Unregisters multiple fonts in one batch rebuild.
 */
export function removeFonts(keys: FontKey[]): number {
    return GlobalFonts.removeBatch(keys);
}

/**
 * Removes all registered fonts from GlobalFonts.
 */
export function removeAllFonts(): number {
    return GlobalFonts.removeAll();
}

/**
 * Returns OpenType variation axes for a registered font style, or an empty
 * array if the font is not variable.
 */
export function getFontVariationAxes(
    familyName: string,
    weight = 400,
    width = 5,
    slant = 0
): FontVariationAxis[] {
    return GlobalFonts.getVariationAxes(familyName, weight, width, slant);
}

/**
 * Checks whether a registered font style exposes OpenType variation axes.
 */
export function hasFontVariations(
    familyName: string,
    weight = 400,
    width = 5,
    slant = 0
): boolean {
    return GlobalFonts.hasVariations(familyName, weight, width, slant);
}
