import { AssetManager, type CacheOptions } from 'animafy-assets';
import {
    CanvasBuilder, GifWorkerPool, TimelineBuilder,
    registerFont, hasFont, loadFontsFromDir,
    type RenderOptions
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

export const ANIMAFY_VERSION = '3.0.1';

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
    /** Output format ('webp' | 'gif' | 'png'). Defaults to 'webp' when animated: true, or 'png' when static. */
    format?: 'webp' | 'gif' | 'png';
    renderOptions?: RenderOptions;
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

    public get cache(): AssetManager {
        return this.assetManager;
    }

    /** Gracefully terminates all background worker threads and clears caches. */
    public async destroy(): Promise<void> {
        this.assetManager.clear();
        await this.workerPool.destroy();
    }

    /** Registers a custom .ttf, .otf, or .woff2 font from a file path or Buffer. */
    public registerFont(source: string | Buffer, familyAlias?: string): boolean {
        return registerFont(source, familyAlias);
    }

    /** Checks whether a font family is available. */
    public hasFont(familyName: string): boolean {
        return hasFont(familyName);
    }

    /** Registers all valid font files inside a directory. */
    public loadFontsFromDir(dirPath: string): number {
        return loadFontsFromDir(dirPath);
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
        workerPoolSize: options?.workerPoolSize
    });

    client.cache.setGifDecoder(new OmggifDecoder());
    client.cache.setWebpDecoder(new WebpDecoder());
    return client;
}

// Re-export public API surface
export {
    CanvasBuilder, TimelineBuilder, WebpMuxer, Easings,
    DEFAULT_FONT_FAMILY, MONO_FONT_FAMILY,
    registerFont, hasFont, loadFontsFromDir
} from 'animafy-core';
export type {
    RenderOptions, RenderMetrics, DrawOperation, GradientStop,
    TimelineExportOptions, TransitionEffect, EasingName, EasingFunction,
    TextOptions, AvatarOptions, ImageOptions, RectOptions,
    GlassRectOptions, BadgeOptions, PolygonOptions, ProgressBarOptions,
    ParticleOptions, ShimmerOptions, LottieOptions,
    FrameAnimationContext, FrameAnimationCallback,
    ShadowStyle, DiscordStatus, BlendModeValue, CornerRadius, FontWeightValue
} from 'animafy-core';
export { OmggifDecoder, WebpDecoder } from 'animafy-decoders';
export { THEMES, resolveTheme } from 'animafy-templates';
export type {
    RankCardOptions, WelcomeCardOptions, ProfileCardOptions,
    LeaderboardCardOptions, LeaderboardEntry, LevelUpCardOptions,
    SpotifyCardOptions, ThemeColors, ThemeName
} from 'animafy-templates';
