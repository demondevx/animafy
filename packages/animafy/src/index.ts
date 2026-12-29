import { AssetManager, type CacheOptions } from 'animafy-assets';
import {
    CanvasBuilder, GifWorkerPool, TimelineBuilder,
    PdfDocumentBuilder, clearSkiaCache,
    registerFont, registerFontKey, hasFont, loadFontsFromDir,
    setFontAlias, removeFont, removeFonts, removeAllFonts,
    getFontVariationAxes, hasFontVariations,
    type ExportFormat, type ExportOptions,
    type FontFaceDescriptors, type FontKey, type FontVariationAxis,
    type PDFMetadata
} from 'animafy-core';
import * as os from 'os';
import { OmggifDecoder, WebpDecoder } from 'animafy-decoders';
import {
    buildRankCard, buildWelcomeCard, buildProfileCard,
    buildLeaderboardCard, buildLevelUpCard, buildSpotifyCard,
    type RankCardOptions, type WelcomeCardOptions,
    type ProfileCardOptions, type LeaderboardCardOptions,
    type LevelUpCardOptions, type SpotifyCardOptions
} from 'animafy-templates';

export const ANIMAFY_VERSION = '3.1.0';

let hasCheckedForUpdates = false;

function compareSemver(current: string, latest: string): number {
    const parse = (v: string) => v.replace(/^v/, '').split('-')[0].split('.').map(n => Number(n) || 0);
    const [cMaj = 0, cMin = 0, cPat = 0] = parse(current);
    const [lMaj = 0, lMin = 0, lPat = 0] = parse(latest);
    if (lMaj !== cMaj) return lMaj - cMaj;
    if (lMin !== cMin) return lMin - cMin;
    return lPat - cPat;
}

function scheduleUpdateCheck(): void {
    if (hasCheckedForUpdates) return;
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
    hasCheckedForUpdates = true;

    const timer = setTimeout(async () => {
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 2500);
        abortTimer.unref();
        try {
            const res = await fetch('https://registry.npmjs.org/animafy/latest', {
                signal: controller.signal,
                headers: { Accept: 'application/json' }
            });
            if (!res.ok) return;
            const data = (await res.json()) as { version?: string };
            if (data?.version && compareSemver(ANIMAFY_VERSION, data.version) > 0) {
                console.warn(
                    `[Animafy] Update available: v${ANIMAFY_VERSION} -> v${data.version}. Run "npm install animafy@latest" for the latest features and fixes.`
                );
            }
        } catch {
            // Silently ignore network errors or offline environments
        } finally {
            clearTimeout(abortTimer);
        }
    }, 50);
    timer.unref();
}

export interface AnimafyClientOptions {
    cache?: CacheOptions;
    workerPoolSize?: number;
    /** Checks npm once in the background and logs a console warning if a newer version is available (default: true). */
    checkUpdates?: boolean;
}

export interface TemplateExportOptions {
    animated?: boolean;
    /** Output format. Defaults to 'webp' when animated: true, or 'png' when static. */
    format?: ExportFormat;
    renderOptions?: ExportOptions;
}

export class AnimafyClient {
    private readonly assetManager: AssetManager;
    private readonly workerPool: GifWorkerPool;

    constructor(options?: AnimafyClientOptions) {
        this.assetManager = new AssetManager(options?.cache);
        const poolSize = options?.workerPoolSize || Math.min(os.cpus().length, 8);
        this.workerPool = new GifWorkerPool({ size: poolSize });
        if (options?.checkUpdates !== false) {
            scheduleUpdateCheck();
        }
    }

    public canvas(): CanvasBuilder {
        return new CanvasBuilder(this.assetManager, this.workerPool);
    }

    public timeline(): TimelineBuilder {
        return new TimelineBuilder(this.assetManager, this.workerPool);
    }

    /** Creates a fluent multi-page vector PDF builder. */
    public pdf(metadata?: PDFMetadata): PdfDocumentBuilder {
        return new PdfDocumentBuilder(metadata);
    }

    public get cache(): AssetManager {
        return this.assetManager;
    }

    /** Clears in-memory asset and Skia native caches without stopping worker threads. */
    public clearCache(): void {
        this.assetManager.clear();
        clearSkiaCache();
    }

    /** Gracefully terminates all background worker threads and clears caches. */
    public async destroy(): Promise<void> {
        this.assetManager.clear();
        clearSkiaCache();
        await this.workerPool.destroy();
    }

    /** Registers a custom .ttf, .otf, or .woff2 font from a file path or Buffer. */
    public registerFont(
        source: string | Buffer,
        familyAlias?: string,
        descriptors?: FontFaceDescriptors
    ): boolean {
        return registerFont(source, familyAlias, descriptors);
    }

    /** Registers a custom font and returns its FontKey handle for later removal, or null on failure. */
    public registerFontKey(
        source: string | Buffer,
        familyAlias?: string,
        descriptors?: FontFaceDescriptors
    ): FontKey | null {
        return registerFontKey(source, familyAlias, descriptors);
    }

    /** Checks whether a font family is available. */
    public hasFont(familyName: string): boolean {
        return hasFont(familyName);
    }

    /** Registers all valid font files inside a directory. */
    public loadFontsFromDir(dirPath: string): number {
        return loadFontsFromDir(dirPath);
    }

    /** Assigns an alias name to an already registered font family. */
    public setFontAlias(fontName: string, alias: string): boolean {
        return setFontAlias(fontName, alias);
    }

    /** Unregisters a single font previously returned by registerFontKey(). */
    public removeFont(key: FontKey): boolean {
        return removeFont(key);
    }

    /** Unregisters multiple fonts in a single batch rebuild. */
    public removeFonts(keys: FontKey[]): number {
        return removeFonts(keys);
    }

    /** Removes all registered custom fonts from GlobalFonts. */
    public removeAllFonts(): number {
        return removeAllFonts();
    }

    /** Returns OpenType variation axes for a registered font style. */
    public getFontVariationAxes(
        familyName: string,
        weight?: number,
        width?: number,
        slant?: number
    ): FontVariationAxis[] {
        return getFontVariationAxes(familyName, weight, width, slant);
    }

    /** Checks whether a registered font style exposes OpenType variation axes. */
    public hasFontVariations(
        familyName: string,
        weight?: number,
        width?: number,
        slant?: number
    ): boolean {
        return hasFontVariations(familyName, weight, width, slant);
    }

    private exportTemplate(builder: CanvasBuilder, opts: TemplateExportOptions): Promise<Buffer> {
        const format = opts.format ?? (opts.animated ? 'webp' : 'png');
        return builder.export(format, opts.renderOptions);
    }

    // --- Built-in Studio Templates ---

    public async rankCard(opts: RankCardOptions & TemplateExportOptions): Promise<Buffer> {
        const builder = this.canvas();
        buildRankCard(builder, opts);
        return this.exportTemplate(builder, opts);
    }

    public async welcomeCard(opts: WelcomeCardOptions & TemplateExportOptions): Promise<Buffer> {
        const builder = this.canvas();
        buildWelcomeCard(builder, opts);
        return this.exportTemplate(builder, opts);
    }

    public async profileCard(opts: ProfileCardOptions & TemplateExportOptions): Promise<Buffer> {
        const builder = this.canvas();
        buildProfileCard(builder, opts);
        return this.exportTemplate(builder, opts);
    }

    public async leaderboardCard(opts: LeaderboardCardOptions & TemplateExportOptions): Promise<Buffer> {
        const builder = this.canvas();
        buildLeaderboardCard(builder, opts);
        return this.exportTemplate(builder, opts);
    }

    public async levelUpCard(opts: LevelUpCardOptions & TemplateExportOptions): Promise<Buffer> {
        const builder = this.canvas();
        buildLevelUpCard(builder, opts);
        return this.exportTemplate(builder, opts);
    }

    public async spotifyCard(opts: SpotifyCardOptions & TemplateExportOptions): Promise<Buffer> {
        const builder = this.canvas();
        buildSpotifyCard(builder, opts);
        return this.exportTemplate(builder, opts);
    }
}

export function createAnimafy(options?: AnimafyClientOptions): AnimafyClient {
    const client = new AnimafyClient({
        cache: {
            maxSize: 250,
            ttl: 5 * 60 * 1000,
            ...options?.cache
        },
        workerPoolSize: options?.workerPoolSize,
        checkUpdates: options?.checkUpdates
    });

    client.cache.setGifDecoder(new OmggifDecoder());
    client.cache.setWebpDecoder(new WebpDecoder());
    return client;
}

// Re-export public API surface
export {
    CanvasBuilder, TimelineBuilder, WebpMuxer, Easings,
    AnimationRenderer, extractStraightRgbaFrame,
    DEFAULT_FONT_FAMILY, MONO_FONT_FAMILY,
    GlobalFonts, FontKey, setTextRenderer, getTextRenderer,
    registerFont, registerFontKey, hasFont, loadFontsFromDir,
    setFontAlias, removeFont, removeFonts, removeAllFonts,
    getFontVariationAxes, hasFontVariations,
    clearAllCache, clearSkiaCache,
    PdfDocumentBuilder, PDFDocument, SvgExportFlag, convertSVGTextToPath,
    PngFilter, ChromaSubsampling, buildSvgExportFlag,
    WebCodecsNotInstalledError, loadWebCodecs, isWebCodecsAvailable, exportVideoFrames,
    Path2D, PathOp, FillType, StrokeCap, StrokeJoin,
    DOMMatrix, DOMPoint, DOMRect,
    toPath2D, combinePaths, trimPath, dashPath, roundPath,
    simplifyPath, asWindingPath, strokePath, transformPath
} from 'animafy-core';
export type {
    RenderOptions, RenderMetrics, AnimationRendererOptions, RenderTarget,
    DrawOperation, GradientStop,
    TimelineExportOptions, TransitionEffect, EasingName, EasingFunction,
    TextOptions, AvatarOptions, ImageOptions, RectOptions, RectGradientOptions,
    GlassRectOptions, BadgeOptions, PolygonOptions, ProgressBarOptions,
    ParticleOptions, ShimmerOptions, LottieOptions,
    PathDrawOptions, CurveSegment,
    PatternSource, PatternRepeat, PatternFillOptions, PatternOptions,
    AntialiasMode,
    TextDirectionValue, FontVariantCapsValue, FontKerningValue,
    FontStretchValue, TextRenderingValue,
    FrameAnimationContext, FrameAnimationCallback,
    ShadowStyle, DiscordStatus, BlendModeValue, CornerRadius, FontWeightValue,
    FontFaceDescriptors, FontVariationAxis, TextRenderer,
    PDFMetadata, Rect, AvifConfig, JpegEncodeOptions, PngEncodeOptions,
    ImageMetadata, ConvertToBlobOptions, SvgExportOptions,
    ExportFormat, ExportOptions, PdfRenderablePage,
    VideoExportOptions, VideoFrameRenderContext, VideoFrameProducer,
    WebCodecsVideoFrame, WebCodecsVideoEncoder, WebCodecsMuxer, WebCodecsModule,
    StrokeOptions, DOMMatrix2DInit, DOMMatrixInit
} from 'animafy-core';
export { OmggifDecoder, WebpDecoder } from 'animafy-decoders';
export { THEMES, resolveTheme } from 'animafy-templates';
export type {
    RankCardOptions, WelcomeCardOptions, ProfileCardOptions,
    LeaderboardCardOptions, LeaderboardEntry, LevelUpCardOptions,
    SpotifyCardOptions, ThemeColors, ThemeName
} from 'animafy-templates';
