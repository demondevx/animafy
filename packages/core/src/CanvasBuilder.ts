import { createCanvas } from '@napi-rs/canvas';
import type { AssetManager } from 'animafy-assets';
import { AnimationRenderer, type RenderOptions } from './AnimationRenderer.js';
import { DEFAULT_FONT_FAMILY } from './Fonts.js';
import type { GifWorkerPool } from './GifWorkerPool.js';
import type {
    AvatarOptions, BadgeOptions, BlendModeValue, CornerRadius, DrawOperation,
    FrameAnimationCallback, GlassRectOptions, GradientStop, ImageOptions,
    LottieOptions, ParticleOptions, PolygonOptions, ProgressBarOptions,
    RectOptions, ShimmerOptions, TextOptions
} from './Operations.js';

export class CanvasBuilder {
    private width = 800;
    private height = 400;
    private backgroundColor?: string;
    private readonly operations: DrawOperation[] = [];

    constructor(
        private readonly assetManager: AssetManager,
        private readonly workerPool?: GifWorkerPool
    ) {}

    public setSize(width: number, height: number): this {
        this.width = width;
        this.height = height;
        return this;
    }

    /** Stored as dedicated state so it always fills the final canvas dimensions regardless of call order. */
    public setBackground(color: string): this {
        this.backgroundColor = color;
        return this;
    }

    private resolveAssetSource(source: string | Buffer): string {
        return Buffer.isBuffer(source) ? this.assetManager.registerBuffer(source) : source;
    }

    public drawAvatar(
        url: string | Buffer,
        x: number,
        y: number,
        radius: number,
        options?: AvatarOptions
    ): this {
        this.operations.push({
            type: 'avatar',
            url: this.resolveAssetSource(url),
            x,
            y,
            radius,
            shape: options?.shape,
            roundedRadius: options?.roundedRadius,
            borderColor: options?.borderColor,
            borderGradient: options?.borderGradient,
            borderWidth: options?.borderWidth,
            glowColor: options?.glowColor,
            glowBlur: options?.glowBlur,
            backgroundColor: options?.backgroundColor,
            status: options?.status,
            statusBgColor: options?.statusBgColor,
            decorationUrl: options?.decorationUrl
                ? this.resolveAssetSource(options.decorationUrl)
                : undefined
        });
        return this;
    }

    public drawText(text: string, x: number, y: number, options?: TextOptions): this;
    public drawText(
        text: string,
        x: number,
        y: number,
        fontSize?: number,
        fontFamily?: string,
        color?: string,
        maxWidth?: number
    ): this;
    public drawText(
        text: string,
        x: number,
        y: number,
        fontSizeOrOptions?: number | TextOptions,
        fontFamily: string = DEFAULT_FONT_FAMILY,
        color: string = '#ffffff',
        maxWidth?: number
    ): this {
        if (typeof fontSizeOrOptions === 'object' && fontSizeOrOptions !== null) {
            const opts = fontSizeOrOptions;
            this.operations.push({
                type: 'text',
                text,
                x,
                y,
                fontSize: opts.fontSize ?? 28,
                fontFamily: opts.fontFamily ?? DEFAULT_FONT_FAMILY,
                fontWeight: opts.fontWeight,
                fontStyle: opts.fontStyle,
                color: opts.color ?? '#ffffff',
                gradient: opts.gradient,
                align: opts.align,
                baseline: opts.baseline,
                letterSpacing: opts.letterSpacing,
                lineHeight: opts.lineHeight,
                maxWidth: opts.maxWidth,
                maxLines: opts.maxLines,
                ellipsis: opts.ellipsis,
                strokeColor: opts.strokeColor,
                strokeWidth: opts.strokeWidth,
                shadow: opts.shadow
            });
            return this;
        }

        this.operations.push({
            type: 'text',
            text,
            x,
            y,
            fontSize: fontSizeOrOptions ?? 32,
            fontFamily,
            color,
            maxWidth
        });
        return this;
    }

    public drawImage(
        url: string | Buffer,
        x: number,
        y: number,
        width: number,
        height: number,
        options?: ImageOptions
    ): this {
        this.operations.push({
            type: 'image',
            url: this.resolveAssetSource(url),
            x,
            y,
            width,
            height,
            fit: options?.fit,
            radius: options?.radius,
            opacity: options?.opacity,
            borderColor: options?.borderColor,
            borderWidth: options?.borderWidth,
            shadow: options?.shadow
        });
        return this;
    }

    public drawRect(x: number, y: number, width: number, height: number, options: RectOptions): this;
    public drawRect(x: number, y: number, width: number, height: number, color: string, radius?: CornerRadius): this;
    public drawRect(
        x: number,
        y: number,
        width: number,
        height: number,
        colorOrOptions: string | RectOptions,
        radius?: CornerRadius
    ): this {
        if (typeof colorOrOptions === 'object' && colorOrOptions !== null) {
            this.operations.push({
                type: 'rect',
                x,
                y,
                width,
                height,
                color: colorOrOptions.fillColor ?? 'transparent',
                gradient: colorOrOptions.gradient,
                radius: colorOrOptions.radius,
                strokeColor: colorOrOptions.strokeColor,
                strokeWidth: colorOrOptions.strokeWidth,
                shadow: colorOrOptions.shadow,
                opacity: colorOrOptions.opacity
            });
            return this;
        }

        this.operations.push({ type: 'rect', x, y, width, height, color: colorOrOptions, radius });
        return this;
    }

    public drawGlassRect(
        x: number,
        y: number,
        width: number,
        height: number,
        options: GlassRectOptions = {}
    ): this {
        this.operations.push({
            type: 'glassRect',
            x,
            y,
            width,
            height,
            blur: options.blur ?? 16,
            tintColor: options.tintColor ?? 'rgba(18, 18, 28, 0.58)',
            borderColor: options.borderColor ?? 'rgba(255, 255, 255, 0.12)',
            borderWidth: options.borderWidth ?? 1,
            radius: options.radius ?? 16,
            shadow: options.shadow,
            highlight: options.highlight ?? true
        });
        return this;
    }

    public drawBadge(text: string, x: number, y: number, options: BadgeOptions = {}): this {
        this.operations.push({
            type: 'badge',
            text,
            x,
            y,
            options
        });
        return this;
    }

    public drawPolygon(points: Array<{ x: number; y: number }>, options: PolygonOptions = {}): this {
        this.operations.push({
            type: 'polygon',
            points,
            options
        });
        return this;
    }

    // --- Visual & Procedural Motion Effects ---

    public drawGradient(
        gradientType: 'linear' | 'radial',
        x: number,
        y: number,
        width: number,
        height: number,
        stops: GradientStop[],
        angle?: number,
        radius?: CornerRadius
    ): this {
        this.operations.push({ type: 'gradient', gradientType, x, y, width, height, stops, angle, radius });
        return this;
    }

    public drawCircle(
        x: number,
        y: number,
        radius: number,
        fillColor?: string,
        strokeColor?: string,
        strokeWidth?: number
    ): this {
        this.operations.push({ type: 'circle', x, y, radius, fillColor, strokeColor, strokeWidth });
        return this;
    }

    public drawLine(
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        color: string,
        lineWidth: number = 1,
        lineCap?: 'butt' | 'round' | 'square'
    ): this {
        this.operations.push({ type: 'line', x1, y1, x2, y2, color, lineWidth, lineCap });
        return this;
    }

    public drawProgressBar(
        x: number,
        y: number,
        width: number,
        height: number,
        progress: number,
        options: ProgressBarOptions = {}
    ): this {
        this.operations.push({
            type: 'progressBar',
            x,
            y,
            width,
            height,
            progress: Math.max(0, Math.min(1, progress)),
            barColor: options.barColor ?? '#FF3366',
            gradient: options.gradient,
            bgColor: options.bgColor ?? '#2a2a3a',
            borderColor: options.borderColor,
            borderWidth: options.borderWidth,
            glowColor: options.glowColor,
            glowBlur: options.glowBlur,
            gloss: options.gloss,
            radius: options.radius
        });
        return this;
    }

    /**
     * Registers a procedural per-frame keyframe callback with built-in easing curves.
     * On static PNG exports, evaluates cleanly at progress = 1.0 (resting keyframe).
     */
    public animate(callback: FrameAnimationCallback, durationMs?: number): this {
        this.operations.push({
            type: 'animate',
            callback,
            durationMs
        });
        return this;
    }

    /**
     * Draws deterministic, seamlessly looping ambient particles ('sparkles' | 'embers' | 'confetti' | 'orbs').
     */
    public drawParticles(options: ParticleOptions = {}): this {
        this.operations.push({
            type: 'particles',
            options
        });
        return this;
    }

    /**
     * Draws an animated diagonal specular light sweep across the specified rectangular region.
     */
    public drawShimmer(
        x: number,
        y: number,
        width: number,
        height: number,
        options: ShimmerOptions = {}
    ): this {
        this.operations.push({
            type: 'shimmer',
            x,
            y,
            width,
            height,
            options
        });
        return this;
    }

    /**
     * Renders a vector Lottie animation (JSON object, JSON string, Buffer, file path, or URL)
     * natively via Skia Skottie at infinite vector sharpness.
     */
    public drawLottie(
        source: string | Buffer | Record<string, unknown>,
        x: number,
        y: number,
        width: number,
        height: number,
        options: LottieOptions = {}
    ): this {
        let resolvedSource: string;
        if (Buffer.isBuffer(source)) {
            resolvedSource = `inline:${source.toString('utf8')}`;
        } else if (typeof source === 'object' && source !== null) {
            resolvedSource = `inline:${JSON.stringify(source)}`;
        } else if (source.trimStart().startsWith('{')) {
            resolvedSource = `inline:${source}`;
        } else {
            resolvedSource = source;
        }

        this.operations.push({
            type: 'lottie',
            source: resolvedSource,
            x,
            y,
            width,
            height,
            options
        });
        return this;
    }

    public setBlendMode(mode: BlendModeValue): this {
        this.operations.push({ type: 'blendMode', mode });
        return this;
    }

    public pushState(): this {
        this.operations.push({ type: 'pushState' });
        return this;
    }

    public popState(): this {
        this.operations.push({ type: 'popState' });
        return this;
    }

    public setFilter(filter: string): this {
        this.operations.push({ type: 'filter', filter });
        return this;
    }

    public clearFilter(): this {
        this.operations.push({ type: 'clearFilter' });
        return this;
    }

    public setShadow(offsetX: number, offsetY: number, blur: number, color: string): this {
        this.operations.push({ type: 'shadow', offsetX, offsetY, blur, color });
        return this;
    }

    public clearShadow(): this {
        this.operations.push({ type: 'clearShadow' });
        return this;
    }

    public setOpacity(value: number): this {
        this.operations.push({ type: 'opacity', value: Math.max(0, Math.min(1, value)) });
        return this;
    }

    // --- Export ---

    public async exportPNG(): Promise<Buffer> {
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(canvas, this.assetManager);

        await renderer.loadAssets(this.operations);
        renderer.renderStatic(this.operations, this.backgroundColor);

        return canvas.encode('png');
    }

    public async exportStaticWebP(quality: number = 95): Promise<Buffer> {
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(canvas, this.assetManager);

        await renderer.loadAssets(this.operations);
        renderer.renderStatic(this.operations, this.backgroundColor);

        return canvas.encode('webp', Math.max(1, Math.min(100, quality)));
    }

    public async exportWebP(options?: RenderOptions): Promise<Buffer> {
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(canvas, this.assetManager, this.workerPool);

        await renderer.loadAssets(this.operations);
        return renderer.renderAnimated(this.operations, this.backgroundColor, {
            ...options,
            format: 'webp'
        });
    }

    public async exportGIF(options?: RenderOptions): Promise<Buffer> {
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(canvas, this.assetManager, this.workerPool);

        await renderer.loadAssets(this.operations);
        return renderer.renderAnimated(this.operations, this.backgroundColor, {
            ...options,
            format: 'gif'
        });
    }

    public async export(
        format: 'webp' | 'gif' | 'png' = 'webp',
        options?: RenderOptions
    ): Promise<Buffer> {
        if (format === 'png') return this.exportPNG();
        if (format === 'gif') return this.exportGIF(options);
        return this.exportWebP(options);
    }

    // --- Introspection ---

    public getWidth(): number { return this.width; }
    public getHeight(): number { return this.height; }
    public getBackgroundColor(): string | undefined { return this.backgroundColor; }
    public getOperations(): ReadonlyArray<DrawOperation> { return this.operations; }
    public getAssetManager(): AssetManager { return this.assetManager; }
}
