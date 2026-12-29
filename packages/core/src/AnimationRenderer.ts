import { createCanvas, DOMMatrix, ImageData, LottieAnimation, Path2D } from '@napi-rs/canvas';
import type {
    Canvas,
    CanvasGradient,
    CanvasPattern,
    SKRSContext2D,
    SvgCanvas,
} from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import type { AssetManager, AssetItem } from 'animafy-assets';
import { CanvasBuilder } from './CanvasBuilder.js';
import { Easings } from './Easings.js';
import type {
    AnimateOperation,
    CornerRadius,
    CurveSegment,
    DiscordStatus,
    DrawAvatarOperation,
    DrawBadgeOperation,
    DrawCircleOperation,
    DrawCurveOperation,
    DrawGlassRectOperation,
    DrawGradientOperation,
    DrawImageOperation,
    DrawLineOperation,
    DrawLottieOperation,
    DrawOperation,
    DrawParticlesOperation,
    DrawPathOperation,
    DrawPatternOperation,
    DrawPolygonOperation,
    DrawProgressBarOperation,
    DrawRectOperation,
    DrawShimmerOperation,
    DrawTextOperation,
    FrameAnimationContext,
    GradientStop,
    PathDrawOptions,
    PatternFillOptions,
    ShadowStyle,
} from './Operations.js';
import { normalizeFontFamily, resolveFontWeight, type FontWeightValue } from './Fonts.js';
import { type DOMMatrixInit } from './Vector.js';
import { TextSegmenter, SegmentType } from 'animafy-text';
import { EmojiFetcher } from 'animafy-emoji';
import type { GifWorkerPool } from './GifWorkerPool.js';
import crypto from 'node:crypto';

export interface RenderMetrics {
    composeTime: number;
    encodeTime: number;
    totalFrames: number;
    frameHashes?: string[];
}

export interface RenderOptions {
    onMetrics?: (metrics: RenderMetrics) => void;
    fastMode?: boolean;
    /** Output animation format ('webp' | 'gif'). */
    format?: 'webp' | 'gif';
    /** Frames per second (1-60, default: 30). */
    fps?: number;
    /**
     * Encoding quality.
     * For WebP: 1-100 (default 92; 100 = lossless VP8L).
     * For GIF: 1-30 NeuQuant sample factor (default 3; lower = higher color accuracy).
     */
    quality?: number;
    /** Explicit output resolution multiplier (default: 1.0). */
    scale?: number;
    /** Explicit animation duration in milliseconds. */
    duration?: number;
    /** Loop count (0 = infinite loop, default: 0). */
    loop?: number;
    /** Color space for rendering canvases ('srgb' | 'display-p3'). */
    colorSpace?: 'srgb' | 'display-p3';
}

export interface AnimationRendererOptions {
    colorSpace?: 'srgb' | 'display-p3';
    colorType?: 'unorm8' | 'float16';
    isVectorTarget?: boolean;
}

export type RenderTarget =
    | Canvas
    | SvgCanvas
    | { ctx: SKRSContext2D | CanvasRenderingContext2D; width: number; height: number };

/**
 * Copies premultiplied RGBA bytes from `canvas.data()` into a V8-owned
 * transferable Uint8Array and converts semi-transparent pixels back to straight
 * RGBA in a single pass.
 */
export function extractStraightRgbaFrame(canvas: Canvas): { data: Uint8Array; buffer: ArrayBuffer } {
    const src = canvas.data();
    const dst = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i += 4) {
        const a = src[i + 3];
        if (a === 0) {
            continue;
        }
        if (a === 255) {
            dst[i] = src[i];
            dst[i + 1] = src[i + 1];
            dst[i + 2] = src[i + 2];
            dst[i + 3] = 255;
        } else {
            const inv = 255 / a;
            dst[i] = Math.min(255, Math.round(src[i] * inv));
            dst[i + 1] = Math.min(255, Math.round(src[i + 1] * inv));
            dst[i + 2] = Math.min(255, Math.round(src[i + 2] * inv));
            dst[i + 3] = a;
        }
    }
    return { data: dst, buffer: dst.buffer };
}

type LayoutItem =
    | { type: 'text'; content: string; width: number }
    | { type: 'emoji'; asset: AssetItem | null; rawContent: string; isUnicode: boolean; width: number };

interface LayoutLine {
    items: LayoutItem[];
    totalWidth: number;
}

interface PrefixTrackedState {
    hasActiveFilter: boolean;
    hasActiveShadow: boolean;
    activeOpacity: number;
    activeBlend: string;
    hasTransform: boolean;
    hasClip: boolean;
    hasLineDash: boolean;
    hasAntialias: boolean;
}

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export class AnimationRenderer {
    private static readonly lottieCache = new Map<string, LottieAnimation>();

    private readonly ctx: SKRSContext2D;
    private readonly assetManager: AssetManager;
    private readonly targetWidth: number;
    private readonly targetHeight: number;
    private readonly sourceCanvas: Canvas | null;
    private readonly colorSpace?: 'srgb' | 'display-p3';
    private readonly isVectorTarget: boolean;
    private readonly scratchCanvas: Canvas;
    private readonly scratchCtx: SKRSContext2D;
    private glassBackdropCanvas: Canvas | null = null;
    private glassBackdropCtx: SKRSContext2D | null = null;
    private lottieOffscreenCanvas: Canvas | null = null;
    private lottieOffscreenCtx: SKRSContext2D | null = null;

    constructor(
        target: RenderTarget,
        assetManager: AssetManager,
        private readonly workerPool?: GifWorkerPool,
        options?: AnimationRendererOptions
    ) {
        this.assetManager = assetManager;
        this.colorSpace = options?.colorSpace;

        const ctxOptions =
            options?.colorSpace || options?.colorType
                ? {
                    ...(options.colorSpace ? { colorSpace: options.colorSpace } : {}),
                    ...(options.colorType ? { colorType: options.colorType } : {})
                }
                : undefined;

        if ('getContext' in target) {
            this.ctx = (ctxOptions
                ? target.getContext('2d', ctxOptions)
                : target.getContext('2d')) as SKRSContext2D;
            this.targetWidth = target.width;
            this.targetHeight = target.height;
            this.sourceCanvas = typeof (target as Canvas).data === 'function' ? (target as Canvas) : null;
        } else {
            this.ctx = target.ctx as SKRSContext2D;
            this.targetWidth = target.width;
            this.targetHeight = target.height;
            this.sourceCanvas = null;
        }

        this.isVectorTarget = options?.isVectorTarget ?? (this.sourceCanvas === null);

        if ('imageSmoothingEnabled' in this.ctx) {
            this.ctx.imageSmoothingEnabled = true;
            this.ctx.imageSmoothingQuality = 'high';
        }

        this.scratchCanvas = createCanvas(1, 1);
        this.scratchCtx = this.scratchCanvas.getContext(
            '2d',
            this.colorSpace ? { colorSpace: this.colorSpace } : undefined
        );
        this.scratchCtx.imageSmoothingEnabled = true;
        this.scratchCtx.imageSmoothingQuality = 'high';
    }

    public static clearLottieCache(): void {
        AnimationRenderer.lottieCache.clear();
    }

    public static async renderStaticToContext(
        ctx: SKRSContext2D | CanvasRenderingContext2D,
        width: number,
        height: number,
        operations: ReadonlyArray<DrawOperation>,
        backgroundColor: string | undefined,
        assetManager: AssetManager,
        isVectorTarget: boolean = true
    ): Promise<void> {
        const renderer = new AnimationRenderer(
            { ctx, width, height },
            assetManager,
            undefined,
            { isVectorTarget }
        );
        await renderer.loadAssets(operations);
        renderer.renderStatic(operations, backgroundColor);
    }

    private getLottieCacheKey(source: string, resourcePath?: string): string {
        return resourcePath ? `${source}::${resourcePath}` : source;
    }

    private async resolveLottie(source: string, resourcePath?: string): Promise<LottieAnimation | null> {
        const cacheKey = this.getLottieCacheKey(source, resourcePath);
        const cached = AnimationRenderer.lottieCache.get(cacheKey);
        if (cached) return cached;

        try {
            let anim: LottieAnimation;
            const loadOpts = resourcePath ? { resourcePath } : undefined;
            if (source.startsWith('inline:')) {
                anim = LottieAnimation.loadFromData(source.slice('inline:'.length), loadOpts);
            } else if (/^https?:\/\//i.test(source)) {
                const res = await fetch(source);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const text = await res.text();
                anim = LottieAnimation.loadFromData(text, loadOpts);
            } else if (resourcePath) {
                const raw = await readFile(source, 'utf8');
                anim = LottieAnimation.loadFromData(raw, { resourcePath });
            } else {
                anim = LottieAnimation.loadFromFile(source);
            }
            if (AnimationRenderer.lottieCache.size >= 100) {
                const firstKey = AnimationRenderer.lottieCache.keys().next().value;
                if (firstKey !== undefined) AnimationRenderer.lottieCache.delete(firstKey);
            }
            AnimationRenderer.lottieCache.set(cacheKey, anim);
            return anim;
        } catch (err: any) {
            console.error(`Failed to load Lottie animation:`, err.message);
            return null;
        }
    }

    public async loadAssets(operations: ReadonlyArray<DrawOperation>): Promise<void> {
        const promises: Promise<unknown>[] = [];
        const enqueueUrl = (url?: string | null, silentFallback: boolean = false) => {
            if (!url) return;
            promises.push(this.assetManager.resolve(url).catch((e: any) => {
                if (!silentFallback) {
                    console.error(`Failed to load asset ${url}:`, e.message);
                }
                return null;
            }));
        };

        const enqueuePatternSource = (pattern?: PatternFillOptions) => {
            if (pattern && typeof pattern.source === 'string') {
                enqueueUrl(pattern.source);
            }
        };

        const enqueueTextEmojis = (text: string) => {
            const segments = TextSegmenter.segment(text);
            for (const seg of segments) {
                if (seg.type === SegmentType.UnicodeEmoji) {
                    enqueueUrl(EmojiFetcher.getTwemojiUrl(seg.content), true);
                } else if (seg.type === SegmentType.CustomEmoji && seg.id) {
                    enqueueUrl(EmojiFetcher.getDiscordEmojiUrl(seg.id, seg.animated), false);
                }
            }
        };

        const scanOperations = (ops: ReadonlyArray<DrawOperation>, depth: number = 0) => {
            if (depth > 3) return;
            for (const op of ops) {
                if (op.type === 'avatar') {
                    enqueueUrl(op.url);
                    enqueueUrl(op.decorationUrl);
                } else if (op.type === 'image') {
                    enqueueUrl(op.url);
                } else if (op.type === 'pattern') {
                    if (typeof op.source === 'string') {
                        enqueueUrl(op.source);
                    }
                } else if (op.type === 'rect') {
                    enqueuePatternSource(op.pattern);
                } else if (op.type === 'path' || op.type === 'curve') {
                    enqueuePatternSource(op.options.pattern);
                } else if (op.type === 'text' || op.type === 'badge') {
                    enqueueTextEmojis(op.text);
                } else if (op.type === 'lottie') {
                    promises.push(this.resolveLottie(op.source, op.options.resourcePath));
                } else if (op.type === 'animate') {
                    // Probe procedural callback at progress=1 so any dynamic image/emoji URLs are preloaded
                    const probeBuilder = new CanvasBuilder(this.assetManager);
                    probeBuilder.setSize(this.targetWidth, this.targetHeight);
                    if (this.colorSpace) probeBuilder.setColorSpace(this.colorSpace);
                    op.callback(probeBuilder, {
                        progress: 1,
                        timeMs: op.durationMs ?? 1500,
                        frameIndex: 0,
                        totalFrames: 1,
                        durationMs: op.durationMs ?? 1500,
                        width: this.targetWidth,
                        height: this.targetHeight,
                        ease: Easings
                    });
                    scanOperations(probeBuilder.getOperations(), depth + 1);
                }
            }
        };

        scanOperations(operations);
        await Promise.all(promises);
    }

    public renderStatic(operations: ReadonlyArray<DrawOperation>, backgroundColor?: string): void {
        const staticState: FrameAnimationContext = {
            progress: 1,
            timeMs: 0,
            frameIndex: 0,
            totalFrames: 1,
            durationMs: 1000,
            width: this.targetWidth,
            height: this.targetHeight,
            ease: Easings
        };
        this.renderFrameAt(operations, backgroundColor, staticState, true);
    }

    private resetFrameContextState(): void {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.setLineDash([]);
        this.ctx.lineDashOffset = 0;
        if ('antialias' in this.ctx) {
            this.ctx.antialias = 'default';
        }
    }

    public renderFrameAt(
        operations: ReadonlyArray<DrawOperation>,
        backgroundColor: string | undefined,
        state: FrameAnimationContext,
        isStaticRender: boolean = false
    ): void {
        this.ctx.save();
        try {
            this.resetFrameContextState();
            this.ctx.clearRect(0, 0, this.targetWidth, this.targetHeight);
            this.fillBackground(backgroundColor);

            for (const op of operations) {
                this.executeOperation(op, state, isStaticRender);
            }
        } finally {
            this.ctx.restore();
        }
    }

    private isAssetUrlAnimated(url?: string): boolean {
        if (!url) return false;
        const asset = this.assetManager.getCached(url);
        return Boolean(asset && 'frames' in asset && asset.frames.length > 1);
    }

    private isTextAnimated(text: string): boolean {
        const segments = TextSegmenter.segment(text);
        for (const seg of segments) {
            if (seg.type === SegmentType.CustomEmoji && seg.id && seg.animated) {
                const url = EmojiFetcher.getDiscordEmojiUrl(seg.id, true);
                if (this.isAssetUrlAnimated(url)) return true;
            }
        }
        return false;
    }

    public isOperationAnimated(op: DrawOperation): boolean {
        if (
            op.type === 'animate' ||
            op.type === 'particles' ||
            op.type === 'shimmer' ||
            op.type === 'lottie'
        ) {
            return true;
        }
        if (op.type === 'avatar') {
            return this.isAssetUrlAnimated(op.url) || this.isAssetUrlAnimated(op.decorationUrl);
        }
        if (op.type === 'image') {
            return this.isAssetUrlAnimated(op.url);
        }
        if (op.type === 'pattern') {
            return typeof op.source === 'string' && this.isAssetUrlAnimated(op.source);
        }
        if (op.type === 'rect') {
            return Boolean(op.pattern && typeof op.pattern.source === 'string' && this.isAssetUrlAnimated(op.pattern.source));
        }
        if (op.type === 'path' || op.type === 'curve') {
            return Boolean(op.options.pattern && typeof op.options.pattern.source === 'string' && this.isAssetUrlAnimated(op.options.pattern.source));
        }
        if (op.type === 'text' || op.type === 'badge') {
            return this.isTextAnimated(op.text);
        }
        return false;
    }

    public hasAnyAnimatedOperations(operations: ReadonlyArray<DrawOperation>): boolean {
        return operations.some(op => this.isOperationAnimated(op));
    }

    private computeStaticPrefixCount(operations: ReadonlyArray<DrawOperation>): number {
        let safeBoundary = 0;
        const stateStack: PrefixTrackedState[] = [];
        let current: PrefixTrackedState = {
            hasActiveFilter: false,
            hasActiveShadow: false,
            activeOpacity: 1,
            activeBlend: 'source-over',
            hasTransform: false,
            hasClip: false,
            hasLineDash: false,
            hasAntialias: false
        };

        for (let i = 0; i < operations.length; i++) {
            const op = operations[i];
            if (this.isOperationAnimated(op)) {
                break;
            }

            switch (op.type) {
                case 'pushState':
                    stateStack.push({ ...current });
                    break;
                case 'popState':
                    if (stateStack.length > 0) {
                        current = stateStack.pop()!;
                    }
                    break;
                case 'filter':
                    current.hasActiveFilter = op.filter !== 'none';
                    break;
                case 'clearFilter':
                    current.hasActiveFilter = false;
                    break;
                case 'shadow':
                    current.hasActiveShadow = op.blur > 0 || op.offsetX !== 0 || op.offsetY !== 0;
                    break;
                case 'clearShadow':
                    current.hasActiveShadow = false;
                    break;
                case 'opacity':
                    current.activeOpacity = op.value;
                    break;
                case 'blendMode':
                    current.activeBlend = op.mode;
                    break;
                case 'translate':
                case 'rotate':
                case 'scale':
                case 'transform':
                case 'setTransform':
                    current.hasTransform = true;
                    break;
                case 'resetTransform':
                    current.hasTransform = false;
                    break;
                case 'clipPath':
                    current.hasClip = true;
                    break;
                case 'setLineDash':
                    current.hasLineDash = op.segments.length > 0 || (op.offset ?? 0) !== 0;
                    break;
                case 'setAntialias':
                    current.hasAntialias = op.mode !== 'default';
                    break;
            }

            if (
                stateStack.length === 0 &&
                !current.hasActiveFilter &&
                !current.hasActiveShadow &&
                current.activeOpacity === 1 &&
                current.activeBlend === 'source-over' &&
                !current.hasTransform &&
                !current.hasClip &&
                !current.hasLineDash &&
                !current.hasAntialias
            ) {
                safeBoundary = i + 1;
            }
        }

        return safeBoundary;
    }

    public detectMaxDuration(operations: ReadonlyArray<DrawOperation>): number {
        let maxDuration = 0;

        const checkUrl = (url?: string) => {
            if (!url) return;
            const asset = this.assetManager.getCached(url);
            if (asset && 'duration' in asset && asset.duration > maxDuration) {
                maxDuration = asset.duration;
            }
        };

        const checkText = (text: string) => {
            const segments = TextSegmenter.segment(text);
            for (const seg of segments) {
                if (seg.type === SegmentType.CustomEmoji && seg.id && seg.animated) {
                    checkUrl(EmojiFetcher.getDiscordEmojiUrl(seg.id, true));
                }
            }
        };

        for (const op of operations) {
            if (op.type === 'avatar') {
                checkUrl(op.url);
                checkUrl(op.decorationUrl);
            } else if (op.type === 'image') {
                checkUrl(op.url);
            } else if (op.type === 'pattern') {
                if (typeof op.source === 'string') checkUrl(op.source);
            } else if (op.type === 'rect') {
                if (op.pattern && typeof op.pattern.source === 'string') checkUrl(op.pattern.source);
            } else if (op.type === 'path' || op.type === 'curve') {
                if (op.options.pattern && typeof op.options.pattern.source === 'string') {
                    checkUrl(op.options.pattern.source);
                }
            } else if (op.type === 'text' || op.type === 'badge') {
                checkText(op.text);
            } else if (op.type === 'animate') {
                maxDuration = Math.max(maxDuration, op.durationMs ?? 1600);
            } else if (op.type === 'particles') {
                maxDuration = Math.max(maxDuration, op.options.durationMs ?? 2000);
            } else if (op.type === 'shimmer') {
                maxDuration = Math.max(maxDuration, op.options.durationMs ?? 1600);
            } else if (op.type === 'lottie') {
                const cacheKey = this.getLottieCacheKey(op.source, op.options.resourcePath);
                const lottie = AnimationRenderer.lottieCache.get(cacheKey);
                if (lottie && lottie.duration > 0) {
                    const speed = Math.max(0.1, op.options.speed ?? 1);
                    maxDuration = Math.max(maxDuration, Math.round((lottie.duration * 1000) / speed));
                }
            }
        }

        return maxDuration;
    }

    private drawCanvasSource(
        targetCtx: SKRSContext2D,
        source: Canvas,
        dx: number,
        dy: number,
        dw?: number,
        dh?: number
    ): void {
        if (typeof targetCtx.drawCanvas === 'function') {
            if (dw !== undefined && dh !== undefined) {
                targetCtx.drawCanvas(source, dx, dy, dw, dh);
            } else {
                targetCtx.drawCanvas(source, dx, dy);
            }
        } else {
            if (dw !== undefined && dh !== undefined) {
                targetCtx.drawImage(source, dx, dy, dw, dh);
            } else {
                targetCtx.drawImage(source, dx, dy);
            }
        }
    }

    public async renderAnimated(
        operations: ReadonlyArray<DrawOperation>,
        backgroundColor?: string,
        options?: RenderOptions
    ): Promise<Buffer> {
        if (!this.sourceCanvas) {
            throw new Error('renderAnimated requires a raster Canvas target');
        }

        let maxDuration = options?.duration ?? this.detectMaxDuration(operations);
        if (maxDuration <= 0) maxDuration = 1200;

        const isFast = options?.fastMode === true;
        const format = options?.format ?? 'gif';
        const defaultFps = isFast ? 15 : 30;
        const fps = Math.max(1, Math.min(60, options?.fps ?? defaultFps));
        const delayMs = Math.max(16, Math.round(1000 / fps));
        const totalFrames = Math.max(1, Math.ceil(maxDuration / delayMs));

        const scale = options?.scale ?? (isFast ? 0.5 : 1);
        const exportWidth = Math.max(1, Math.floor(this.targetWidth * scale));
        const exportHeight = Math.max(1, Math.floor(this.targetHeight * scale));
        const effectiveColorSpace = options?.colorSpace ?? this.colorSpace;

        const needsScaling = exportWidth !== this.targetWidth || exportHeight !== this.targetHeight;
        const exportCanvas = needsScaling ? createCanvas(exportWidth, exportHeight) : this.sourceCanvas;
        const exportCtx = needsScaling
            ? exportCanvas.getContext('2d', effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined)
            : this.ctx;
        if (needsScaling) {
            exportCtx.imageSmoothingEnabled = true;
            exportCtx.imageSmoothingQuality = 'high';
        }

        if (!this.workerPool) {
            throw new Error('Worker pool is required for animated encoding');
        }

        const session = await this.workerPool.acquire(exportWidth, exportHeight, isFast, {
            format,
            quality: options?.quality,
            repeat: options?.loop ?? 0
        });

        let composeTime = 0;
        let encodeTime = 0;
        const frameHashes: string[] = [];

        const staticPrefixCount = this.computeStaticPrefixCount(operations);
        let staticBaseCanvas: Canvas | null = null;
        if (staticPrefixCount > 0 && totalFrames > 1) {
            staticBaseCanvas = createCanvas(this.targetWidth, this.targetHeight);
            const staticRenderer = new AnimationRenderer(
                staticBaseCanvas,
                this.assetManager,
                undefined,
                effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
            );
            staticRenderer.renderStatic(operations.slice(0, staticPrefixCount), backgroundColor);
        }

        const dynamicOperations = staticBaseCanvas
            ? operations.slice(staticPrefixCount)
            : operations;

        try {
            for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
                const composeStart = performance.now();

                this.ctx.save();
                try {
                    this.resetFrameContextState();
                    this.ctx.clearRect(0, 0, this.targetWidth, this.targetHeight);

                    if (staticBaseCanvas) {
                        this.drawCanvasSource(this.ctx, staticBaseCanvas, 0, 0);
                    } else {
                        this.fillBackground(backgroundColor);
                    }

                    const timeMs = frameIndex * delayMs;
                    const progress = totalFrames > 1 ? frameIndex / (totalFrames - 1) : 1;
                    const state: FrameAnimationContext = {
                        progress,
                        timeMs,
                        frameIndex,
                        totalFrames,
                        durationMs: maxDuration,
                        width: this.targetWidth,
                        height: this.targetHeight,
                        ease: Easings
                    };

                    for (const op of dynamicOperations) {
                        this.executeOperation(op, state, false);
                    }
                } finally {
                    this.ctx.restore();
                }

                if (needsScaling) {
                    exportCtx.clearRect(0, 0, exportWidth, exportHeight);
                    this.drawCanvasSource(exportCtx, this.sourceCanvas, 0, 0, exportWidth, exportHeight);
                }

                const { data, buffer } = extractStraightRgbaFrame(exportCanvas);

                if (options?.onMetrics) {
                    const hash = crypto.createHash('sha256').update(data).digest('hex');
                    frameHashes.push(hash);
                }

                composeTime += performance.now() - composeStart;

                const encodeAddStart = performance.now();
                await session.addFrame(
                    buffer,
                    exportWidth,
                    exportHeight,
                    delayMs,
                    true
                );
                encodeTime += performance.now() - encodeAddStart;

                await new Promise(resolve => setImmediate(resolve));
            }

            const encodeFinishStart = performance.now();
            const buffer = await session.finish();
            encodeTime += performance.now() - encodeFinishStart;

            if (options?.onMetrics) {
                options.onMetrics({ composeTime, encodeTime, totalFrames, frameHashes });
            }

            return buffer;
        } finally {
            this.workerPool.release(session);
        }
    }

    private fillBackground(backgroundColor?: string): void {
        if (backgroundColor) {
            this.ctx.fillStyle = backgroundColor;
            this.ctx.fillRect(0, 0, this.targetWidth, this.targetHeight);
        }
    }

    public executeOperation(
        op: DrawOperation,
        state: FrameAnimationContext,
        isStaticRender: boolean = false
    ): void {
        switch (op.type) {
            case 'rect':
                this.renderRect(op, state.timeMs);
                break;

            case 'glassRect':
                this.renderGlassRect(op);
                break;

            case 'badge':
                this.renderBadge(op, state.timeMs);
                break;

            case 'polygon':
                this.renderPolygon(op);
                break;

            case 'text':
                this.renderText(op, state.timeMs);
                break;

            case 'avatar':
                this.renderAvatar(op, state.timeMs);
                break;

            case 'image':
                this.renderImage(op, state.timeMs);
                break;

            case 'gradient':
                this.renderGradient(op);
                break;

            case 'circle':
                this.renderCircle(op);
                break;

            case 'line':
                this.renderLine(op);
                break;

            case 'progressBar':
                this.renderProgressBar(op);
                break;

            case 'path':
                this.renderPath(op, state.timeMs);
                break;

            case 'clipPath':
                this.applyClipPath(op.path, op.fillRule);
                break;

            case 'curve':
                this.renderCurve(op, state.timeMs);
                break;

            case 'custom':
                this.ctx.save();
                try {
                    op.callback(this.ctx, this.targetWidth, this.targetHeight);
                } finally {
                    this.ctx.restore();
                }
                break;

            case 'pattern':
                this.renderPattern(op, state.timeMs);
                break;

            case 'animate':
                this.renderProceduralAnimate(op, state, isStaticRender);
                break;

            case 'particles':
                this.renderParticles(op, state, isStaticRender);
                break;

            case 'shimmer':
                this.renderShimmer(op, state, isStaticRender);
                break;

            case 'lottie':
                this.renderLottie(op, state, isStaticRender);
                break;

            case 'blendMode':
                this.ctx.globalCompositeOperation = op.mode;
                break;

            case 'pushState':
                this.ctx.save();
                break;

            case 'popState':
                this.ctx.restore();
                break;

            case 'filter':
                this.ctx.filter = op.filter;
                break;

            case 'clearFilter':
                this.ctx.filter = 'none';
                break;

            case 'shadow':
                this.ctx.shadowOffsetX = op.offsetX;
                this.ctx.shadowOffsetY = op.offsetY;
                this.ctx.shadowBlur = op.blur;
                this.ctx.shadowColor = op.color;
                break;

            case 'clearShadow':
                this.ctx.shadowOffsetX = 0;
                this.ctx.shadowOffsetY = 0;
                this.ctx.shadowBlur = 0;
                this.ctx.shadowColor = 'transparent';
                break;

            case 'opacity':
                this.ctx.globalAlpha = op.value;
                break;

            case 'translate':
                this.ctx.translate(op.x, op.y);
                break;

            case 'rotate':
                this.ctx.rotate(op.angleRad);
                break;

            case 'scale':
                this.ctx.scale(op.x, op.y);
                break;

            case 'transform':
                this.ctx.transform(op.a, op.b, op.c, op.d, op.e, op.f);
                break;

            case 'setTransform':
                if (typeof op.matrixOrA === 'number') {
                    this.ctx.setTransform(
                        op.matrixOrA,
                        op.b ?? 0,
                        op.c ?? 0,
                        op.d ?? 1,
                        op.e ?? 0,
                        op.f ?? 0
                    );
                } else {
                    this.ctx.setTransform(DOMMatrix.fromMatrix(op.matrixOrA as DOMMatrixInit));
                }
                break;

            case 'resetTransform':
                this.ctx.resetTransform();
                break;

            case 'setLineDash':
                this.ctx.setLineDash(op.segments);
                if (op.offset !== undefined) {
                    this.ctx.lineDashOffset = op.offset;
                }
                break;

            case 'setAntialias':
                if ('antialias' in this.ctx) {
                    this.ctx.antialias = op.mode;
                }
                break;

            case 'annotateLinkUrl':
                if (typeof (this.ctx as any).annotateLinkUrl === 'function') {
                    (this.ctx as any).annotateLinkUrl(op.left, op.top, op.right, op.bottom, op.url);
                }
                break;

            case 'annotateNamedDestination':
                if (typeof (this.ctx as any).annotateNamedDestination === 'function') {
                    (this.ctx as any).annotateNamedDestination(op.x, op.y, op.name);
                }
                break;

            case 'annotateLinkToDestination':
                if (typeof (this.ctx as any).annotateLinkToDestination === 'function') {
                    (this.ctx as any).annotateLinkToDestination(op.left, op.top, op.right, op.bottom, op.name);
                }
                break;
        }
    }

    private renderProceduralAnimate(
        op: AnimateOperation,
        state: FrameAnimationContext,
        isStaticRender: boolean
    ): void {
        const subBuilder = new CanvasBuilder(this.assetManager);
        subBuilder.setSize(this.targetWidth, this.targetHeight);
        if (this.colorSpace) subBuilder.setColorSpace(this.colorSpace);

        const effectiveState: FrameAnimationContext = isStaticRender
            ? { ...state, progress: 1 }
            : state;

        op.callback(subBuilder, effectiveState);

        this.ctx.save();
        for (const subOp of subBuilder.getOperations()) {
            this.executeOperation(subOp, effectiveState, isStaticRender);
        }
        this.ctx.restore();
    }

    private renderParticles(
        op: DrawParticlesOperation,
        state: FrameAnimationContext,
        isStaticRender: boolean
    ): void {
        const opts = op.options;
        const rx = opts.x ?? 0;
        const ry = opts.y ?? 0;
        const rw = opts.width ?? this.targetWidth;
        const rh = opts.height ?? this.targetHeight;
        const count = Math.max(1, Math.min(250, opts.count ?? 26));
        const style = opts.style ?? 'sparkles';
        const colors = opts.colors && opts.colors.length > 0
            ? opts.colors
            : ['#FF3366', '#A855F7', '#38BDF8', '#FFFFFF'];
        const minSize = opts.minSize ?? (style === 'orbs' ? 18 : 2);
        const maxSize = opts.maxSize ?? (style === 'orbs' ? 56 : 5.5);
        const baseOpacity = Math.max(0, Math.min(1, opts.opacity ?? 0.75));
        const rand = mulberry32(opts.seed ?? 1337);

        const loopT = isStaticRender ? 0.35 : (state.progress % 1);

        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.rect(rx, ry, rw, rh);
        this.ctx.clip();

        if (style === 'orbs' || style === 'sparkles' || style === 'embers') {
            this.ctx.globalCompositeOperation = 'screen';
        }

        for (let i = 0; i < count; i++) {
            const u0 = rand();
            const v0 = rand();
            const phase = rand();
            const size = minSize + rand() * (maxSize - minSize);
            const color = colors[Math.floor(rand() * colors.length)];
            const swayAmp = (rand() - 0.5) * 32;

            const t = (loopT + phase) % 1;

            if (style === 'sparkles') {
                const px = rx + u0 * rw + Math.sin(t * Math.PI * 2) * (swayAmp * 0.35);
                const py = ry + v0 * rh + Math.cos(t * Math.PI * 2) * 8;
                const twinkle = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
                const alpha = baseOpacity * (0.15 + 0.85 * twinkle);
                const curSize = size * (0.55 + 0.65 * twinkle);

                this.ctx.globalAlpha = alpha;
                this.ctx.fillStyle = color;

                // Crisp 4-point star sparkle
                this.ctx.beginPath();
                this.ctx.moveTo(px, py - curSize * 1.8);
                this.ctx.quadraticCurveTo(px, py, px + curSize * 1.8, py);
                this.ctx.quadraticCurveTo(px, py, px, py + curSize * 1.8);
                this.ctx.quadraticCurveTo(px, py, px - curSize * 1.8, py);
                this.ctx.quadraticCurveTo(px, py, px, py - curSize * 1.8);
                this.ctx.closePath();
                this.ctx.fill();
            } else if (style === 'embers') {
                const vy = ((v0 - t + 1) % 1);
                const px = rx + u0 * rw + Math.sin(t * Math.PI * 2) * swayAmp;
                const py = ry + vy * rh;
                const edgeFade = Math.sin(vy * Math.PI);

                this.ctx.globalAlpha = baseOpacity * edgeFade;
                const grad = this.ctx.createRadialGradient(px, py, 0, px, py, size * 2);
                grad.addColorStop(0, color);
                grad.addColorStop(1, 'rgba(0,0,0,0)');
                this.ctx.fillStyle = grad;
                this.ctx.beginPath();
                this.ctx.arc(px, py, size * 2, 0, Math.PI * 2);
                this.ctx.fill();
            } else if (style === 'confetti') {
                const vy = (v0 + t) % 1;
                const px = rx + u0 * rw + Math.sin(t * Math.PI * 2) * swayAmp;
                const py = ry + vy * rh;
                const edgeFade = Math.sin(vy * Math.PI);
                const rot = t * Math.PI * 4 + phase * Math.PI * 2;
                const flip = Math.max(0.2, Math.abs(Math.cos(rot)));

                this.ctx.save();
                this.ctx.globalAlpha = baseOpacity * edgeFade;
                this.ctx.translate(px, py);
                this.ctx.rotate(rot * 0.5);
                this.ctx.fillStyle = color;
                this.ctx.fillRect(-size, -size * 0.5 * flip, size * 2, size * flip);
                this.ctx.restore();
            } else if (style === 'orbs') {
                const px = rx + u0 * rw + Math.sin(t * Math.PI * 2) * 36;
                const py = ry + v0 * rh + Math.cos(t * Math.PI * 2) * 24;
                const pulse = 0.65 + 0.35 * Math.sin(t * Math.PI * 2);

                this.ctx.globalAlpha = baseOpacity * 0.45 * pulse;
                const grad = this.ctx.createRadialGradient(px, py, 0, px, py, size);
                grad.addColorStop(0, color);
                grad.addColorStop(1, 'rgba(0,0,0,0)');
                this.ctx.fillStyle = grad;
                this.ctx.beginPath();
                this.ctx.arc(px, py, size, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }

        this.ctx.restore();
    }

    private renderShimmer(
        op: DrawShimmerOperation,
        state: FrameAnimationContext,
        isStaticRender: boolean
    ): void {
        const opts = op.options;
        const intensity = Math.max(0, Math.min(1, opts.intensity ?? 0.28));
        if (intensity <= 0) return;

        const t = isStaticRender ? 0.65 : state.progress;
        const bandW = opts.bandWidth ?? Math.max(60, op.width * 0.32);
        const sweepStart = op.x - bandW * 1.5;
        const sweepEnd = op.x + op.width + bandW * 1.5;
        const center = sweepStart + (sweepEnd - sweepStart) * t;
        const tilt = Math.tan(((opts.angle ?? 22) * Math.PI) / 180) * op.height;

        this.ctx.save();
        if (opts.radius !== undefined) {
            this.drawRoundedRect(op.x, op.y, op.width, op.height, opts.radius);
        } else {
            this.ctx.beginPath();
            this.ctx.rect(op.x, op.y, op.width, op.height);
        }
        this.ctx.clip();

        const grad = this.ctx.createLinearGradient(
            center - bandW / 2 - tilt / 2,
            op.y,
            center + bandW / 2 + tilt / 2,
            op.y + op.height
        );
        const peakColor = opts.color ?? `rgba(255, 255, 255, ${intensity})`;
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(0.5, peakColor);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        this.ctx.fillStyle = grad;
        this.ctx.fillRect(op.x, op.y, op.width, op.height);
        this.ctx.restore();
    }

    private renderLottie(
        op: DrawLottieOperation,
        state: FrameAnimationContext,
        isStaticRender: boolean
    ): void {
        const cacheKey = this.getLottieCacheKey(op.source, op.options.resourcePath);
        const lottie = AnimationRenderer.lottieCache.get(cacheKey);
        if (!lottie) return;

        let normPos: number;
        if (isStaticRender) {
            normPos = Math.max(0, Math.min(1, op.options.staticProgress ?? 0.5));
        } else if (lottie.duration > 0) {
            const speed = Math.max(0.1, op.options.speed ?? 1);
            normPos = ((state.timeMs * speed) / (lottie.duration * 1000)) % 1;
        } else {
            normPos = state.progress % 1;
        }

        lottie.seek(normPos);

        const needsOffscreenIsolation =
            !this.isVectorTarget &&
            this.sourceCanvas !== null &&
            (op.options.opacity !== undefined || Boolean(op.options.shadow));

        if (!needsOffscreenIsolation) {
            this.ctx.save();
            if (op.options.opacity !== undefined) {
                this.ctx.globalAlpha *= Math.max(0, Math.min(1, op.options.opacity));
            }
            this.applyShadow(op.options.shadow);
            lottie.render(this.ctx, { x: op.x, y: op.y, width: op.width, height: op.height });
            this.ctx.restore();
            return;
        }

        const targetW = Math.max(1, Math.round(op.width));
        const targetH = Math.max(1, Math.round(op.height));

        if (!this.lottieOffscreenCanvas || !this.lottieOffscreenCtx) {
            this.lottieOffscreenCanvas = createCanvas(targetW, targetH);
            this.lottieOffscreenCtx = this.lottieOffscreenCanvas.getContext(
                '2d',
                this.colorSpace ? { colorSpace: this.colorSpace } : undefined
            );
        } else if (
            this.lottieOffscreenCanvas.width !== targetW ||
            this.lottieOffscreenCanvas.height !== targetH
        ) {
            this.lottieOffscreenCanvas.width = targetW;
            this.lottieOffscreenCanvas.height = targetH;
        }

        this.lottieOffscreenCtx.clearRect(0, 0, targetW, targetH);
        lottie.render(this.lottieOffscreenCtx, { x: 0, y: 0, width: targetW, height: targetH });

        this.ctx.save();
        if (op.options.opacity !== undefined) {
            this.ctx.globalAlpha *= Math.max(0, Math.min(1, op.options.opacity));
        }
        this.applyShadow(op.options.shadow);
        this.drawCanvasSource(this.ctx, this.lottieOffscreenCanvas, op.x, op.y, op.width, op.height);
        this.ctx.restore();
    }

    private resolvePatternFill(patternOpts: PatternFillOptions, timeMs: number): CanvasPattern | null {
        let drawable: unknown = null;
        if (typeof patternOpts.source === 'string') {
            const asset = this.assetManager.getCached(patternOpts.source);
            if (!asset) return null;
            drawable = this.getAssetDrawableAndDimensions(asset, timeMs).source;
        } else if (!Buffer.isBuffer(patternOpts.source)) {
            drawable = patternOpts.source;
        }
        if (!drawable) return null;

        const pattern = this.ctx.createPattern(drawable as any, patternOpts.repeat ?? 'repeat');
        if (!pattern) return null;

        if (patternOpts.transform) {
            pattern.setTransform(DOMMatrix.fromMatrix(patternOpts.transform as DOMMatrixInit));
        }
        return pattern;
    }

    private renderPattern(op: DrawPatternOperation, timeMs: number): void {
        const pattern = this.resolvePatternFill(
            {
                source: op.source,
                repeat: op.options.repeat,
                transform: op.options.transform
            },
            timeMs
        );
        if (!pattern) return;

        this.ctx.save();
        if (op.options.opacity !== undefined) {
            this.ctx.globalAlpha *= Math.max(0, Math.min(1, op.options.opacity));
        }
        this.applyShadow(op.options.shadow);
        this.ctx.fillStyle = pattern;
        if (op.options.radius !== undefined) {
            this.drawRoundedRect(op.x, op.y, op.width, op.height, op.options.radius);
            this.ctx.fill();
        } else {
            this.ctx.fillRect(op.x, op.y, op.width, op.height);
        }
        this.ctx.restore();
    }

    private applyClipPath(path: Path2D | string, fillRule?: 'nonzero' | 'evenodd'): void {
        const pathObj = path instanceof Path2D ? path : new Path2D(path);
        this.ctx.clip(pathObj, fillRule ?? 'nonzero');
    }

    private renderPath(op: DrawPathOperation, timeMs: number): void {
        const pathObj = op.path instanceof Path2D ? op.path : new Path2D(op.path);
        this.renderPath2DWithOptions(pathObj, op.options, timeMs);
    }

    private renderCurve(op: DrawCurveOperation, timeMs: number): void {
        const pathObj = new Path2D();
        for (const seg of op.segments) {
            this.appendCurveSegment(pathObj, seg);
        }
        this.renderPath2DWithOptions(pathObj, op.options, timeMs);
    }

    private appendCurveSegment(path: Path2D, seg: CurveSegment): void {
        switch (seg.type) {
            case 'moveTo':
                path.moveTo(seg.x, seg.y);
                break;
            case 'lineTo':
                path.lineTo(seg.x, seg.y);
                break;
            case 'bezierCurveTo':
                path.bezierCurveTo(seg.cp1x, seg.cp1y, seg.cp2x, seg.cp2y, seg.x, seg.y);
                break;
            case 'quadraticCurveTo':
                path.quadraticCurveTo(seg.cpx, seg.cpy, seg.x, seg.y);
                break;
            case 'arcTo':
                path.arcTo(seg.x1, seg.y1, seg.x2, seg.y2, seg.radius);
                break;
            case 'ellipse':
                path.ellipse(
                    seg.x,
                    seg.y,
                    seg.radiusX,
                    seg.radiusY,
                    seg.rotation ?? 0,
                    seg.startAngle ?? 0,
                    seg.endAngle ?? Math.PI * 2,
                    seg.anticlockwise ?? false
                );
                break;
            case 'arc':
                path.arc(
                    seg.x,
                    seg.y,
                    seg.radius,
                    seg.startAngle,
                    seg.endAngle,
                    seg.anticlockwise ?? false
                );
                break;
            case 'rect':
                path.rect(seg.x, seg.y, seg.width, seg.height);
                break;
            case 'roundRect':
                path.roundRect(seg.x, seg.y, seg.width, seg.height, seg.radius);
                break;
            case 'closePath':
                path.closePath();
                break;
        }
    }

    private renderPath2DWithOptions(pathObj: Path2D, opts: PathDrawOptions, timeMs: number): void {
        this.ctx.save();
        if (opts.opacity !== undefined) {
            this.ctx.globalAlpha *= Math.max(0, Math.min(1, opts.opacity));
        }
        this.applyShadow(opts.shadow);

        let fillStyle: string | CanvasGradient | CanvasPattern | null = null;
        if (opts.pattern) {
            fillStyle = this.resolvePatternFill(opts.pattern, timeMs);
        } else if (opts.gradient) {
            const [left, top, right, bottom] = pathObj.computeTightBounds();
            const bw = Math.max(1, right - left);
            const bh = Math.max(1, bottom - top);
            fillStyle = this.createGradientObject(
                opts.gradient.type ?? 'linear',
                left,
                top,
                bw,
                bh,
                opts.gradient.stops,
                opts.gradient.angle ?? 0,
                opts.gradient.centerX,
                opts.gradient.centerY,
                opts.gradient.startAngle
            );
        } else if (opts.fillColor && opts.fillColor !== 'transparent') {
            fillStyle = opts.fillColor;
        }

        if (fillStyle) {
            this.ctx.fillStyle = fillStyle;
            this.ctx.fill(pathObj, opts.fillRule ?? 'nonzero');
        }

        if (opts.strokeColor && (opts.strokeWidth ?? 1) > 0) {
            if (fillStyle) {
                this.ctx.shadowBlur = 0;
                this.ctx.shadowColor = 'transparent';
            }
            if (opts.lineCap) this.ctx.lineCap = opts.lineCap;
            if (opts.lineJoin) this.ctx.lineJoin = opts.lineJoin;
            if (opts.miterLimit !== undefined) this.ctx.miterLimit = opts.miterLimit;
            if (opts.lineDash) this.ctx.setLineDash(opts.lineDash);
            if (opts.lineDashOffset !== undefined) this.ctx.lineDashOffset = opts.lineDashOffset;

            this.ctx.strokeStyle = opts.strokeColor;
            this.ctx.lineWidth = opts.strokeWidth ?? 1;
            this.ctx.stroke(pathObj);
        }

        this.ctx.restore();
    }

    private renderPolygon(op: DrawPolygonOperation): void {
        if (op.points.length < 2) return;
        const opts = op.options;

        this.ctx.save();
        this.applyShadow(opts.shadow);
        if (opts.lineCap) this.ctx.lineCap = opts.lineCap;
        if (opts.lineJoin) this.ctx.lineJoin = opts.lineJoin;
        if (opts.lineDash) this.ctx.setLineDash(opts.lineDash);
        if (opts.lineDashOffset !== undefined) this.ctx.lineDashOffset = opts.lineDashOffset;

        let minX = op.points[0].x;
        let maxX = op.points[0].x;
        let minY = op.points[0].y;
        let maxY = op.points[0].y;

        this.ctx.beginPath();
        this.ctx.moveTo(op.points[0].x, op.points[0].y);
        for (let i = 1; i < op.points.length; i++) {
            const p = op.points[i];
            this.ctx.lineTo(p.x, p.y);
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }
        if (opts.closePath !== false) {
            this.ctx.closePath();
        }

        if (opts.fillColor || opts.gradient) {
            this.ctx.fillStyle = opts.gradient
                ? this.createGradientObject(
                    'linear',
                    minX,
                    minY,
                    Math.max(1, maxX - minX),
                    Math.max(1, maxY - minY),
                    opts.gradient,
                    0
                )
                : opts.fillColor!;
            this.ctx.fill();
        }

        if (opts.strokeColor && (opts.strokeWidth ?? 2) > 0) {
            this.ctx.strokeStyle = opts.strokeColor;
            this.ctx.lineWidth = opts.strokeWidth ?? 2;
            this.ctx.stroke();
        }

        this.ctx.restore();
    }

    private applyShadow(shadow?: ShadowStyle): void {
        if (!shadow) return;
        this.ctx.shadowOffsetX = shadow.offsetX ?? 0;
        this.ctx.shadowOffsetY = shadow.offsetY ?? 0;
        this.ctx.shadowBlur = shadow.blur;
        this.ctx.shadowColor = shadow.color;
    }

    private createGradientObject(
        type: 'linear' | 'radial' | 'conic',
        x: number,
        y: number,
        width: number,
        height: number,
        stops: GradientStop[],
        angleDeg: number = 0,
        centerX?: number,
        centerY?: number,
        startAngleRad?: number
    ): CanvasGradient {
        let gradient: CanvasGradient;
        if (type === 'linear') {
            const angle = (angleDeg * Math.PI) / 180;
            const cx = x + width / 2;
            const cy = y + height / 2;
            const len = Math.sqrt(width * width + height * height) / 2;
            gradient = this.ctx.createLinearGradient(
                cx - Math.cos(angle) * len,
                cy - Math.sin(angle) * len,
                cx + Math.cos(angle) * len,
                cy + Math.sin(angle) * len
            );
        } else if (type === 'conic') {
            const cx = centerX ?? (x + width / 2);
            const cy = centerY ?? (y + height / 2);
            const rad = startAngleRad !== undefined ? startAngleRad : (angleDeg * Math.PI) / 180;
            gradient = this.ctx.createConicGradient(rad, cx, cy);
        } else {
            const cx = centerX ?? (x + width / 2);
            const cy = centerY ?? (y + height / 2);
            const r = Math.max(1, Math.max(width, height) / 2);
            gradient = this.ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        }

        for (const stop of stops) {
            gradient.addColorStop(Math.max(0, Math.min(1, stop.offset)), stop.color);
        }
        return gradient;
    }

    private renderRect(op: DrawRectOperation, timeMs: number): void {
        this.ctx.save();
        if (op.opacity !== undefined) {
            this.ctx.globalAlpha *= Math.max(0, Math.min(1, op.opacity));
        }
        this.applyShadow(op.shadow);

        let fillStyle: string | CanvasGradient | CanvasPattern | null = null;
        if (op.pattern) {
            fillStyle = this.resolvePatternFill(op.pattern, timeMs);
        } else if (op.gradient) {
            fillStyle = this.createGradientObject(
                op.gradient.type ?? 'linear',
                op.x,
                op.y,
                op.width,
                op.height,
                op.gradient.stops,
                op.gradient.angle ?? 0,
                op.gradient.centerX,
                op.gradient.centerY,
                op.gradient.startAngle
            );
        } else if (op.color !== 'transparent') {
            fillStyle = op.color;
        }

        if (fillStyle !== null) {
            this.ctx.fillStyle = fillStyle;
            if (op.radius !== undefined) {
                this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
                this.ctx.fill();
            } else {
                this.ctx.fillRect(op.x, op.y, op.width, op.height);
            }
        }

        if (op.strokeColor && (op.strokeWidth ?? 1) > 0) {
            this.ctx.shadowBlur = 0;
            this.ctx.shadowColor = 'transparent';
            this.ctx.strokeStyle = op.strokeColor;
            this.ctx.lineWidth = op.strokeWidth ?? 1;
            if (op.lineDash) this.ctx.setLineDash(op.lineDash);
            if (op.lineDashOffset !== undefined) this.ctx.lineDashOffset = op.lineDashOffset;
            const inset = (op.strokeWidth ?? 1) / 2;
            if (op.radius !== undefined) {
                this.drawRoundedRect(
                    op.x + inset,
                    op.y + inset,
                    Math.max(0, op.width - inset * 2),
                    Math.max(0, op.height - inset * 2),
                    op.radius
                );
                this.ctx.stroke();
            } else {
                this.ctx.strokeRect(
                    op.x + inset,
                    op.y + inset,
                    Math.max(0, op.width - inset * 2),
                    Math.max(0, op.height - inset * 2)
                );
            }
        }

        this.ctx.restore();
    }

    private renderGlassRect(op: DrawGlassRectOperation): void {
        if (this.isVectorTarget || this.sourceCanvas === null) {
            if (op.shadow) {
                this.ctx.save();
                this.applyShadow(op.shadow);
                this.ctx.fillStyle = op.tintColor;
                this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
                this.ctx.fill();
                this.ctx.restore();
            }

            this.ctx.save();
            this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
            this.ctx.clip();

            this.ctx.fillStyle = op.tintColor;
            this.ctx.fillRect(op.x, op.y, op.width, op.height);

            if (op.highlight) {
                const sheen = this.ctx.createLinearGradient(op.x, op.y, op.x, op.y + op.height * 0.6);
                sheen.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
                sheen.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
                this.ctx.fillStyle = sheen;
                this.ctx.fillRect(op.x, op.y, op.width, op.height * 0.6);
            }

            this.ctx.restore();

            if (op.borderWidth > 0) {
                this.ctx.save();
                this.ctx.strokeStyle = op.borderColor;
                this.ctx.lineWidth = op.borderWidth;
                const inset = op.borderWidth / 2;
                this.drawRoundedRect(
                    op.x + inset,
                    op.y + inset,
                    Math.max(0, op.width - inset * 2),
                    Math.max(0, op.height - inset * 2),
                    op.radius
                );
                this.ctx.stroke();
                this.ctx.restore();
            }
            return;
        }

        if (!this.glassBackdropCanvas || !this.glassBackdropCtx) {
            this.glassBackdropCanvas = createCanvas(this.targetWidth, this.targetHeight);
            this.glassBackdropCtx = this.glassBackdropCanvas.getContext(
                '2d',
                this.colorSpace ? { colorSpace: this.colorSpace } : undefined
            );
        } else if (
            this.glassBackdropCanvas.width !== this.targetWidth ||
            this.glassBackdropCanvas.height !== this.targetHeight
        ) {
            this.glassBackdropCanvas.width = this.targetWidth;
            this.glassBackdropCanvas.height = this.targetHeight;
        }

        this.glassBackdropCtx.clearRect(0, 0, this.targetWidth, this.targetHeight);
        this.drawCanvasSource(this.glassBackdropCtx, this.sourceCanvas, 0, 0);

        if (op.shadow) {
            this.ctx.save();
            this.applyShadow(op.shadow);
            this.ctx.fillStyle = '#000000';
            this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
            this.ctx.fill();
            this.ctx.restore();
        }

        this.ctx.save();
        this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
        this.ctx.clip();

        if (op.blur > 0) {
            this.ctx.filter = `blur(${op.blur}px) saturate(135%)`;
        }
        this.drawCanvasSource(this.ctx, this.glassBackdropCanvas, 0, 0);
        this.ctx.filter = 'none';

        this.ctx.fillStyle = op.tintColor;
        this.ctx.fillRect(op.x, op.y, op.width, op.height);

        if (op.highlight) {
            const sheen = this.ctx.createLinearGradient(op.x, op.y, op.x, op.y + op.height * 0.6);
            sheen.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
            sheen.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
            this.ctx.fillStyle = sheen;
            this.ctx.fillRect(op.x, op.y, op.width, op.height * 0.6);
        }

        this.ctx.restore();

        if (op.borderWidth > 0) {
            this.ctx.save();
            this.ctx.strokeStyle = op.borderColor;
            this.ctx.lineWidth = op.borderWidth;
            const inset = op.borderWidth / 2;
            this.drawRoundedRect(
                op.x + inset,
                op.y + inset,
                Math.max(0, op.width - inset * 2),
                Math.max(0, op.height - inset * 2),
                op.radius
            );
            this.ctx.stroke();
            this.ctx.restore();
        }
    }

    private renderGradient(op: DrawGradientOperation): void {
        this.ctx.save();
        this.ctx.fillStyle = this.createGradientObject(
            op.gradientType,
            op.x,
            op.y,
            op.width,
            op.height,
            op.stops,
            op.angle ?? 0,
            op.centerX,
            op.centerY,
            op.startAngle
        );
        if (op.radius !== undefined) {
            this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
            this.ctx.fill();
        } else {
            this.ctx.fillRect(op.x, op.y, op.width, op.height);
        }
        this.ctx.restore();
    }

    private renderCircle(op: DrawCircleOperation): void {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(op.x, op.y, op.radius, 0, Math.PI * 2);

        if (op.fillColor) {
            this.ctx.fillStyle = op.fillColor;
            this.ctx.fill();
        }
        if (op.strokeColor) {
            if (op.lineDash) this.ctx.setLineDash(op.lineDash);
            if (op.lineDashOffset !== undefined) this.ctx.lineDashOffset = op.lineDashOffset;
            this.ctx.strokeStyle = op.strokeColor;
            this.ctx.lineWidth = op.strokeWidth ?? 2;
            this.ctx.stroke();
        }
        this.ctx.restore();
    }

    private renderLine(op: DrawLineOperation): void {
        this.ctx.save();
        this.ctx.strokeStyle = op.color;
        this.ctx.lineWidth = op.lineWidth;
        if (op.lineCap) this.ctx.lineCap = op.lineCap;
        if (op.lineDash) this.ctx.setLineDash(op.lineDash);
        if (op.lineDashOffset !== undefined) this.ctx.lineDashOffset = op.lineDashOffset;
        this.ctx.beginPath();
        this.ctx.moveTo(op.x1, op.y1);
        this.ctx.lineTo(op.x2, op.y2);
        this.ctx.stroke();
        this.ctx.restore();
    }

    private renderProgressBar(op: DrawProgressBarOperation): void {
        this.ctx.save();
        const radius = op.radius ?? op.height / 2;

        this.ctx.fillStyle = op.bgColor;
        this.drawRoundedRect(op.x, op.y, op.width, op.height, radius);
        this.ctx.fill();

        const fillWidth = op.width * op.progress;
        if (fillWidth > 0.5) {
            const fillStyle = op.gradient
                ? this.createGradientObject(
                    'linear',
                    op.x,
                    op.y,
                    Math.max(op.width * 0.25, fillWidth),
                    op.height,
                    op.gradient,
                    0
                )
                : op.barColor;

            if (op.glowColor && (op.glowBlur ?? 12) > 0) {
                this.ctx.save();
                this.ctx.shadowColor = op.glowColor;
                this.ctx.shadowBlur = op.glowBlur ?? 12;
                this.ctx.fillStyle = fillStyle;
                const clampedR = Math.min(radius, fillWidth / 2, op.height / 2);
                this.drawRoundedRect(op.x, op.y, Math.max(clampedR * 2, fillWidth), op.height, clampedR);
                this.ctx.fill();
                this.ctx.restore();
            }

            this.ctx.save();
            this.drawRoundedRect(op.x, op.y, op.width, op.height, radius);
            this.ctx.clip();

            this.ctx.fillStyle = fillStyle;
            const innerR = Math.min(radius, op.height / 2);
            if (fillWidth >= innerR * 2) {
                this.drawRoundedRect(op.x, op.y, fillWidth, op.height, innerR);
                this.ctx.fill();
            } else {
                this.ctx.fillRect(op.x, op.y, fillWidth, op.height);
            }

            if (op.gloss !== false) {
                const glossGrad = this.ctx.createLinearGradient(op.x, op.y, op.x, op.y + op.height);
                glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
                glossGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)');
                glossGrad.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
                this.ctx.fillStyle = glossGrad;
                this.ctx.fillRect(op.x, op.y, fillWidth, op.height);
            }

            this.ctx.restore();
        }

        if (op.borderColor && (op.borderWidth ?? 1) > 0) {
            this.ctx.strokeStyle = op.borderColor;
            this.ctx.lineWidth = op.borderWidth ?? 1;
            const inset = (op.borderWidth ?? 1) / 2;
            this.drawRoundedRect(
                op.x + inset,
                op.y + inset,
                Math.max(0, op.width - inset * 2),
                Math.max(0, op.height - inset * 2),
                radius
            );
            this.ctx.stroke();
        }

        this.ctx.restore();
    }

    private drawRoundedRect(x: number, y: number, w: number, h: number, r: CornerRadius): void {
        this.ctx.beginPath();
        if (typeof this.ctx.roundRect === 'function') {
            this.ctx.roundRect(x, y, w, h, r);
        } else {
            const rad = Array.isArray(r) ? r[0] : r;
            const clamped = Math.min(rad, w / 2, h / 2);
            this.ctx.moveTo(x + clamped, y);
            this.ctx.arcTo(x + w, y, x + w, y + h, clamped);
            this.ctx.arcTo(x + w, y + h, x, y + h, clamped);
            this.ctx.arcTo(x, y + h, x, y, clamped);
            this.ctx.arcTo(x, y, x + w, y, clamped);
            this.ctx.closePath();
        }
    }

    private getAssetDrawableAndDimensions(
        asset: AssetItem,
        timeMs: number
    ): { source: Canvas | Exclude<AssetItem, import('animafy-assets').AnimatedAsset>; width: number; height: number } {
        if ('frames' in asset) {
            const localTime = asset.duration > 0 ? timeMs % asset.duration : 0;
            let elapsed = 0;
            let targetFrame = asset.frames[0];

            for (const frame of asset.frames) {
                elapsed += frame.delay;
                if (localTime < elapsed) {
                    targetFrame = frame;
                    break;
                }
            }

            if (this.scratchCanvas.width !== asset.width || this.scratchCanvas.height !== asset.height) {
                this.scratchCanvas.width = asset.width;
                this.scratchCanvas.height = asset.height;
            }
            const imgData = new ImageData(targetFrame.data, asset.width, asset.height);
            this.scratchCtx.putImageData(imgData, 0, 0);

            return { source: this.scratchCanvas, width: asset.width, height: asset.height };
        }

        return { source: asset, width: asset.width, height: asset.height };
    }

    private drawFittedAsset(
        asset: AssetItem,
        x: number,
        y: number,
        width: number,
        height: number,
        fit: 'fill' | 'cover' | 'contain',
        timeMs: number
    ): void {
        const { source, width: srcW, height: srcH } = this.getAssetDrawableAndDimensions(asset, timeMs);
        if (srcW <= 0 || srcH <= 0) return;

        if (fit === 'cover') {
            const scale = Math.max(width / srcW, height / srcH);
            const sw = width / scale;
            const sh = height / scale;
            const sx = (srcW - sw) / 2;
            const sy = (srcH - sh) / 2;
            this.ctx.drawImage(source as any, sx, sy, sw, sh, x, y, width, height);
        } else if (fit === 'contain') {
            const scale = Math.min(width / srcW, height / srcH);
            const dw = srcW * scale;
            const dh = srcH * scale;
            const dx = x + (width - dw) / 2;
            const dy = y + (height - dh) / 2;
            this.ctx.drawImage(source as any, dx, dy, dw, dh);
        } else {
            this.ctx.drawImage(source as any, x, y, width, height);
        }
    }

    private renderImage(op: DrawImageOperation, timeMs: number): void {
        const asset = this.assetManager.getCached(op.url);
        if (!asset) return;

        this.ctx.save();
        if (op.opacity !== undefined) {
            this.ctx.globalAlpha *= Math.max(0, Math.min(1, op.opacity));
        }
        if (op.imageSmoothingEnabled !== undefined) {
            this.ctx.imageSmoothingEnabled = op.imageSmoothingEnabled;
        }
        if (op.imageSmoothingQuality !== undefined) {
            this.ctx.imageSmoothingQuality = op.imageSmoothingQuality;
        }

        if (op.shadow) {
            this.ctx.save();
            this.applyShadow(op.shadow);
            this.ctx.fillStyle = '#000000';
            if (op.radius !== undefined) {
                this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
                this.ctx.fill();
            } else {
                this.ctx.fillRect(op.x, op.y, op.width, op.height);
            }
            this.ctx.restore();
        }

        this.ctx.save();
        if (op.radius !== undefined) {
            this.drawRoundedRect(op.x, op.y, op.width, op.height, op.radius);
            this.ctx.clip();
        }

        this.drawFittedAsset(asset, op.x, op.y, op.width, op.height, op.fit ?? 'fill', timeMs);
        this.ctx.restore();

        if (op.borderColor && (op.borderWidth ?? 1) > 0) {
            this.ctx.strokeStyle = op.borderColor;
            this.ctx.lineWidth = op.borderWidth ?? 1;
            const inset = (op.borderWidth ?? 1) / 2;
            if (op.radius !== undefined) {
                this.drawRoundedRect(
                    op.x + inset,
                    op.y + inset,
                    Math.max(0, op.width - inset * 2),
                    Math.max(0, op.height - inset * 2),
                    op.radius
                );
                this.ctx.stroke();
            } else {
                this.ctx.strokeRect(
                    op.x + inset,
                    op.y + inset,
                    Math.max(0, op.width - inset * 2),
                    Math.max(0, op.height - inset * 2)
                );
            }
        }

        this.ctx.restore();
    }

    private renderAvatar(op: DrawAvatarOperation, timeMs: number): void {
        const asset = this.assetManager.getCached(op.url);
        const r = op.radius;
        const diameter = r * 2;
        const drawX = op.x - r;
        const drawY = op.y - r;
        const isRounded = op.shape === 'rounded';
        const cornerR = op.roundedRadius ?? Math.round(r * 0.45);

        const traceAvatarPath = (radOffset: number = 0) => {
            const currR = r + radOffset;
            this.ctx.beginPath();
            if (isRounded) {
                this.drawRoundedRect(
                    op.x - currR,
                    op.y - currR,
                    currR * 2,
                    currR * 2,
                    cornerR + radOffset
                );
            } else {
                this.ctx.arc(op.x, op.y, currR, 0, Math.PI * 2);
            }
        };

        if (op.glowColor && (op.glowBlur ?? 18) > 0) {
            this.ctx.save();
            this.ctx.shadowColor = op.glowColor;
            this.ctx.shadowBlur = op.glowBlur ?? 18;
            this.ctx.fillStyle = op.backgroundColor ?? '#111118';
            traceAvatarPath(0);
            this.ctx.fill();
            this.ctx.restore();
        }

        this.ctx.save();
        traceAvatarPath(0);
        this.ctx.clip();

        if (op.backgroundColor) {
            this.ctx.fillStyle = op.backgroundColor;
            this.ctx.fillRect(drawX, drawY, diameter, diameter);
        }

        if (asset) {
            this.drawFittedAsset(asset, drawX, drawY, diameter, diameter, 'cover', timeMs);
        } else {
            this.ctx.fillStyle = '#2B2D31';
            this.ctx.fillRect(drawX, drawY, diameter, diameter);
        }
        this.ctx.restore();

        const borderWidth = op.borderWidth ?? (op.borderColor || op.borderGradient ? 3 : 0);
        if (borderWidth > 0 && (op.borderColor || op.borderGradient)) {
            this.ctx.save();
            this.ctx.lineWidth = borderWidth;
            this.ctx.strokeStyle = op.borderGradient
                ? this.createGradientObject('linear', drawX, drawY, diameter, diameter, op.borderGradient, 135)
                : (op.borderColor ?? '#FF3366');
            traceAvatarPath(borderWidth / 2);
            this.ctx.stroke();
            this.ctx.restore();
        }

        if (op.decorationUrl) {
            const decAsset = this.assetManager.getCached(op.decorationUrl);
            if (decAsset) {
                const decSize = diameter * 1.2;
                this.drawFittedAsset(
                    decAsset,
                    op.x - decSize / 2,
                    op.y - decSize / 2,
                    decSize,
                    decSize,
                    'contain',
                    timeMs
                );
            }
        }

        if (op.status) {
            this.renderDiscordStatus(
                op.x + r * 0.7071,
                op.y + r * 0.7071,
                Math.max(7, Math.round(r * 0.25)),
                op.status,
                op.statusBgColor ?? '#16161F'
            );
        }
    }

    private renderDiscordStatus(
        cx: number,
        cy: number,
        statusRadius: number,
        status: DiscordStatus,
        cutoutColor: string
    ): void {
        this.ctx.save();
        const cutoutWidth = Math.max(3, Math.round(statusRadius * 0.36));

        this.ctx.beginPath();
        this.ctx.arc(cx, cy, statusRadius + cutoutWidth, 0, Math.PI * 2);
        this.ctx.fillStyle = cutoutColor;
        this.ctx.fill();

        const colors: Record<DiscordStatus, string> = {
            online: '#23A55A',
            idle: '#F0B232',
            dnd: '#F23F43',
            streaming: '#593695',
            offline: '#80848E'
        };

        this.ctx.beginPath();
        this.ctx.arc(cx, cy, statusRadius, 0, Math.PI * 2);
        this.ctx.fillStyle = colors[status];
        this.ctx.fill();

        if (status === 'idle') {
            this.ctx.beginPath();
            this.ctx.arc(
                cx - statusRadius * 0.32,
                cy - statusRadius * 0.32,
                statusRadius * 0.72,
                0,
                Math.PI * 2
            );
            this.ctx.fillStyle = cutoutColor;
            this.ctx.fill();
        } else if (status === 'dnd') {
            const barW = statusRadius * 1.15;
            const barH = Math.max(2, statusRadius * 0.38);
            this.ctx.fillStyle = '#FFFFFF';
            this.drawRoundedRect(cx - barW / 2, cy - barH / 2, barW, barH, barH / 2);
            this.ctx.fill();
        } else if (status === 'streaming') {
            const s = statusRadius * 0.48;
            this.ctx.fillStyle = '#FFFFFF';
            this.ctx.beginPath();
            this.ctx.moveTo(cx - s * 0.65, cy - s * 0.85);
            this.ctx.lineTo(cx + s * 0.95, cy);
            this.ctx.lineTo(cx - s * 0.65, cy + s * 0.85);
            this.ctx.closePath();
            this.ctx.fill();
        } else if (status === 'offline') {
            this.ctx.beginPath();
            this.ctx.arc(cx, cy, statusRadius * 0.5, 0, Math.PI * 2);
            this.ctx.fillStyle = cutoutColor;
            this.ctx.fill();
        }

        this.ctx.restore();
    }

    private renderBadge(op: DrawBadgeOperation, timeMs: number): void {
        const opts = op.options;
        const fontSize = opts.fontSize ?? 13;
        const fontWeight = opts.fontWeight ?? 'bold';
        const fontFamily = opts.fontFamily;
        const padX = opts.paddingX ?? 12;
        const padY = opts.paddingY ?? 6;
        const letterSpacing = opts.letterSpacing ?? 0.5;

        const textOp: DrawTextOperation = {
            type: 'text',
            text: op.text,
            x: 0,
            y: 0,
            fontSize,
            fontFamily: normalizeFontFamily(fontFamily),
            fontWeight,
            color: opts.textColor ?? '#FFFFFF',
            letterSpacing,
            baseline: 'middle'
        };

        const segments = TextSegmenter.segment(op.text);
        const lines = this.layoutTextLines(segments, textOp);
        const contentWidth = lines[0]?.totalWidth ?? 0;

        const badgeWidth = contentWidth + padX * 2;
        const badgeHeight = fontSize + padY * 2;
        const radius = opts.radius ?? badgeHeight / 2;

        let boxX = op.x;
        if (opts.align === 'center') boxX -= badgeWidth / 2;
        else if (opts.align === 'right') boxX -= badgeWidth;

        this.renderRect(
            {
                type: 'rect',
                x: boxX,
                y: op.y,
                width: badgeWidth,
                height: badgeHeight,
                color: opts.bgColor ?? 'rgba(255, 51, 102, 0.16)',
                gradient: opts.gradient ? { type: 'linear', stops: opts.gradient, angle: 0 } : undefined,
                radius,
                strokeColor: opts.borderColor ?? 'rgba(255, 255, 255, 0.14)',
                strokeWidth: opts.borderWidth ?? 1,
                shadow: opts.shadow
            },
            timeMs
        );

        this.renderText(
            {
                ...textOp,
                x: boxX + padX,
                y: op.y + badgeHeight / 2 + 1
            },
            timeMs
        );
    }

    private buildFontString(
        size: number,
        family?: string,
        weight?: FontWeightValue,
        style?: 'normal' | 'italic'
    ): string {
        const w = resolveFontWeight(weight);
        const s = style === 'italic' ? 'italic ' : '';
        const fam = normalizeFontFamily(family);
        return `${s}${w} ${size}px ${fam}`;
    }

    private applyTextStyles(op: DrawTextOperation): string {
        const fontStr = this.buildFontString(op.fontSize, op.fontFamily, op.fontWeight, op.fontStyle);
        this.ctx.font = fontStr;
        if (op.letterSpacing !== undefined) {
            this.ctx.letterSpacing = `${op.letterSpacing}px`;
        }
        if (op.wordSpacing !== undefined) {
            this.ctx.wordSpacing = typeof op.wordSpacing === 'number' ? `${op.wordSpacing}px` : op.wordSpacing;
        }
        if (op.fontVariationSettings !== undefined && 'fontVariationSettings' in this.ctx) {
            this.ctx.fontVariationSettings = op.fontVariationSettings;
        }
        if (op.fontFeatureSettings !== undefined && 'fontFeatureSettings' in this.ctx) {
            this.ctx.fontFeatureSettings = op.fontFeatureSettings;
        }
        if (op.direction !== undefined) {
            this.ctx.direction = op.direction;
        }
        if (op.fontVariantCaps !== undefined) {
            this.ctx.fontVariantCaps = op.fontVariantCaps;
        }
        if (op.fontKerning !== undefined) {
            this.ctx.fontKerning = op.fontKerning;
        }
        if (op.fontStretch !== undefined) {
            this.ctx.fontStretch = op.fontStretch;
        }
        if (op.textRendering !== undefined) {
            this.ctx.textRendering = op.textRendering;
        }
        if (op.lang !== undefined) {
            this.ctx.lang = op.lang;
        }
        return fontStr;
    }

    private renderText(op: DrawTextOperation, timeMs: number): void {
        if (!op.text) return;

        this.ctx.save();
        try {
            const fontStr = this.applyTextStyles(op);
            this.ctx.textBaseline = op.baseline ?? 'alphabetic';
            this.applyShadow(op.shadow);

            const segments = TextSegmenter.segment(op.text);
            const lines = this.layoutTextLines(segments, op);

            let currentY = op.y;
            const lineHeight = op.fontSize * (op.lineHeight ?? 1.38);

            for (const line of lines) {
                let startX = op.x;
                if (op.align === 'center') {
                    startX = op.x - line.totalWidth / 2;
                } else if (op.align === 'right') {
                    startX = op.x - line.totalWidth;
                }

                const fillStyle = op.gradient
                    ? this.createGradientObject(
                        'linear',
                        startX,
                        currentY - op.fontSize,
                        Math.max(1, line.totalWidth),
                        op.fontSize * 1.2,
                        op.gradient.stops,
                        op.gradient.angle ?? 0
                    )
                    : op.color;

                let currentX = startX;
                for (const item of line.items) {
                    if (item.type === 'text') {
                        this.ctx.font = fontStr;
                        if (op.strokeColor && (op.strokeWidth ?? 0) > 0) {
                            this.ctx.strokeStyle = op.strokeColor;
                            this.ctx.lineWidth = op.strokeWidth!;
                            this.ctx.lineJoin = 'round';
                            this.ctx.strokeText(item.content, currentX, currentY);
                        }
                        this.ctx.fillStyle = fillStyle;
                        this.ctx.fillText(item.content, currentX, currentY);
                        currentX += item.width;
                    } else if (item.type === 'emoji') {
                        const emojiSize = op.fontSize;
                        let emojiY = currentY - emojiSize * 0.82;
                        if (op.baseline === 'middle') emojiY = currentY - emojiSize / 2;
                        else if (op.baseline === 'top') emojiY = currentY;
                        else if (op.baseline === 'bottom') emojiY = currentY - emojiSize;

                        if (item.asset) {
                            this.drawFittedAsset(item.asset, currentX, emojiY, emojiSize, emojiSize, 'contain', timeMs);
                        } else if (item.isUnicode) {
                            // Offline / air-gapped fallback: render crisp native OS Color Emoji glyph
                            this.ctx.save();
                            this.ctx.font = `${op.fontSize}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
                            this.ctx.fillStyle = '#FFFFFF';
                            this.ctx.fillText(item.rawContent, currentX, currentY);
                            this.ctx.restore();
                        }
                        currentX += item.width;
                    }
                }
                currentY += lineHeight;
            }
        } finally {
            this.ctx.restore();
        }
    }

    private truncateTextToFit(text: string, maxWidth: number): { text: string; width: number } {
        const fullW = this.ctx.measureText(text).width;
        if (fullW <= maxWidth) return { text, width: fullW };

        const ellipsis = '...';
        const ellipsisW = this.ctx.measureText(ellipsis).width;
        if (ellipsisW >= maxWidth) return { text: '', width: 0 };

        const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
        const graphemes = Array.from(segmenter.segment(text), g => g.segment);

        let acc = '';
        for (const g of graphemes) {
            const next = acc + g;
            if (this.ctx.measureText(next).width + ellipsisW > maxWidth) {
                break;
            }
            acc = next;
        }

        const result = acc.trimEnd() + ellipsis;
        return { text: result, width: this.ctx.measureText(result).width };
    }

    private layoutTextLines(
        segments: ReturnType<typeof TextSegmenter.segment>,
        op: DrawTextOperation
    ): LayoutLine[] {
        this.ctx.save();
        try {
            this.applyTextStyles(op);

            const maxWidth = op.maxWidth;
            const emojiWidth = op.fontSize;
            const lines: LayoutLine[] = [{ items: [], totalWidth: 0 }];

            const pushItem = (item: LayoutItem) => {
                const active = lines[lines.length - 1];
                active.items.push(item);
                active.totalWidth += item.width;
            };

            for (const seg of segments) {
                if (seg.type === SegmentType.Text) {
                    const parts = seg.content.split('\n');
                    for (let i = 0; i < parts.length; i++) {
                        if (i > 0) {
                            lines.push({ items: [], totalWidth: 0 });
                        }
                        if (parts[i].length === 0) continue;

                        if (!maxWidth) {
                            const w = this.ctx.measureText(parts[i]).width;
                            pushItem({ type: 'text', content: parts[i], width: w });
                        } else if (op.maxLines === 1 && op.ellipsis !== false) {
                            const remaining = Math.max(0, maxWidth - lines[lines.length - 1].totalWidth);
                            const truncated = this.truncateTextToFit(parts[i], remaining);
                            if (truncated.text) {
                                pushItem({ type: 'text', content: truncated.text, width: truncated.width });
                            }
                        } else {
                            const words = parts[i].split(/(\s+)/);
                            for (const word of words) {
                                if (word.length === 0) continue;
                                const wordWidth = this.ctx.measureText(word).width;
                                const active = lines[lines.length - 1];

                                if (active.totalWidth + wordWidth > maxWidth && active.totalWidth > 0) {
                                    lines.push({ items: [], totalWidth: 0 });
                                }

                                const targetLine = lines[lines.length - 1];
                                if (word.trim().length === 0 && targetLine.totalWidth === 0) {
                                    continue;
                                }

                                if (wordWidth > maxWidth && op.ellipsis !== false) {
                                    const fit = this.truncateTextToFit(word, maxWidth);
                                    pushItem({ type: 'text', content: fit.text, width: fit.width });
                                } else {
                                    pushItem({ type: 'text', content: word, width: wordWidth });
                                }
                            }
                        }
                    }
                } else {
                    let url: string | null = null;
                    if (seg.type === SegmentType.UnicodeEmoji) {
                        url = EmojiFetcher.getTwemojiUrl(seg.content);
                    } else if (seg.type === SegmentType.CustomEmoji && seg.id) {
                        url = EmojiFetcher.getDiscordEmojiUrl(seg.id, seg.animated);
                    }

                    const asset = url ? this.assetManager.getCached(url) ?? null : null;
                    const active = lines[lines.length - 1];

                    if (maxWidth && active.totalWidth + emojiWidth > maxWidth && active.totalWidth > 0) {
                        if (op.maxLines === 1 && op.ellipsis !== false) {
                            break;
                        }
                        lines.push({ items: [], totalWidth: 0 });
                    }

                    pushItem({
                        type: 'emoji',
                        asset,
                        rawContent: seg.content,
                        isUnicode: seg.type === SegmentType.UnicodeEmoji,
                        width: emojiWidth
                    });
                }
            }

            if (op.maxLines !== undefined && lines.length > op.maxLines) {
                lines.length = op.maxLines;
                if (op.ellipsis !== false && lines.length > 0) {
                    const lastLine = lines[lines.length - 1];
                    const ellipsisText = '...';
                    const ellipsisW = this.ctx.measureText(ellipsisText).width;
                    while (
                        maxWidth &&
                        lastLine.items.length > 0 &&
                        lastLine.totalWidth + ellipsisW > maxWidth
                    ) {
                        const popped = lastLine.items.pop()!;
                        lastLine.totalWidth -= popped.width;
                        if (popped.type === 'text' && maxWidth - lastLine.totalWidth > ellipsisW) {
                            const fit = this.truncateTextToFit(popped.content, maxWidth - lastLine.totalWidth);
                            lastLine.items.push({ type: 'text', content: fit.text, width: fit.width });
                            lastLine.totalWidth += fit.width;
                            return lines;
                        }
                    }
                    lastLine.items.push({ type: 'text', content: ellipsisText, width: ellipsisW });
                    lastLine.totalWidth += ellipsisW;
                }
            }

            return lines;
        } finally {
            this.ctx.restore();
        }
    }
}
