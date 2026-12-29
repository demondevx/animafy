import {
    createCanvas,
    type AvifConfig,
    type Canvas,
    type ConvertToBlobOptions,
    type DOMMatrix2DInit,
    type JpegEncodeOptions,
    type Path2D,
    type PDFMetadata,
    type PngEncodeOptions,
    type SKRSContext2D,
} from '@napi-rs/canvas';
import type { ReadableStream } from 'node:stream/web';
import type { AssetManager } from 'animafy-assets';
import { AnimationRenderer, type RenderOptions } from './AnimationRenderer.js';
import { Easings } from './Easings.js';
import {
    convertSVGTextToPath,
    exportVideoFrames,
    PdfDocumentBuilder,
    resolveSvgExportPlan,
    SvgExportFlag,
    type ExportFormat,
    type ExportOptions,
    type PdfRenderablePage,
    type SvgExportOptions,
    type VideoExportOptions,
} from './Exporters.js';
import { DEFAULT_FONT_FAMILY } from './Fonts.js';
import type { GifWorkerPool } from './GifWorkerPool.js';
import type {
    AntialiasMode,
    AvatarOptions,
    BadgeOptions,
    BlendModeValue,
    CornerRadius,
    CurveSegment,
    DrawOperation,
    FrameAnimationCallback,
    GlassRectOptions,
    GradientStop,
    ImageOptions,
    LottieOptions,
    ParticleOptions,
    PathDrawOptions,
    PatternFillOptions,
    PatternOptions,
    PatternSource,
    PolygonOptions,
    ProgressBarOptions,
    RectOptions,
    ShimmerOptions,
    TextOptions,
} from './Operations.js';

export class CanvasBuilder implements PdfRenderablePage {
    private width = 800;
    private height = 400;
    private backgroundColor?: string;
    private colorSpace?: 'srgb' | 'display-p3';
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

    public setColorSpace(colorSpace: 'srgb' | 'display-p3'): this {
        this.colorSpace = colorSpace;
        return this;
    }

    private resolveAssetSource(source: string | Buffer): string {
        return Buffer.isBuffer(source) ? this.assetManager.registerBuffer(source) : source;
    }

    private resolvePatternFill(pattern?: PatternFillOptions): PatternFillOptions | undefined {
        if (!pattern) return undefined;
        return {
            ...pattern,
            source: Buffer.isBuffer(pattern.source)
                ? this.resolveAssetSource(pattern.source)
                : pattern.source
        };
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
                shadow: opts.shadow,
                fontVariationSettings: opts.fontVariationSettings,
                fontFeatureSettings: opts.fontFeatureSettings,
                direction: opts.direction,
                fontVariantCaps: opts.fontVariantCaps,
                fontKerning: opts.fontKerning,
                fontStretch: opts.fontStretch,
                wordSpacing: opts.wordSpacing,
                textRendering: opts.textRendering,
                lang: opts.lang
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
            shadow: options?.shadow,
            imageSmoothingEnabled: options?.imageSmoothingEnabled,
            imageSmoothingQuality: options?.imageSmoothingQuality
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
                pattern: this.resolvePatternFill(colorOrOptions.pattern),
                radius: colorOrOptions.radius,
                strokeColor: colorOrOptions.strokeColor,
                strokeWidth: colorOrOptions.strokeWidth,
                lineDash: colorOrOptions.lineDash,
                lineDashOffset: colorOrOptions.lineDashOffset,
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

    // --- Vector, Path2D, Patterns & Transforms ---

    public drawPath(path: Path2D | string, options: PathDrawOptions = {}): this {
        this.operations.push({
            type: 'path',
            path,
            options: {
                ...options,
                pattern: this.resolvePatternFill(options.pattern)
            }
        });
        return this;
    }

    public clipPath(path: Path2D | string, fillRule?: 'nonzero' | 'evenodd'): this {
        this.operations.push({
            type: 'clipPath',
            path,
            fillRule
        });
        return this;
    }

    public drawCurve(segments: CurveSegment[], options: PathDrawOptions = {}): this {
        this.operations.push({
            type: 'curve',
            segments,
            options: {
                ...options,
                pattern: this.resolvePatternFill(options.pattern)
            }
        });
        return this;
    }

    public drawCustom(callback: (ctx: SKRSContext2D, width: number, height: number) => void): this {
        this.operations.push({
            type: 'custom',
            callback
        });
        return this;
    }

    public drawPattern(
        source: PatternSource,
        x: number,
        y: number,
        width: number,
        height: number,
        options: PatternOptions = {}
    ): this {
        const resolvedSource: PatternSource = Buffer.isBuffer(source)
            ? this.resolveAssetSource(source)
            : source;
        this.operations.push({
            type: 'pattern',
            source: resolvedSource,
            x,
            y,
            width,
            height,
            options
        });
        return this;
    }

    public translate(x: number, y: number): this {
        this.operations.push({ type: 'translate', x, y });
        return this;
    }

    public rotate(angleRad: number): this {
        this.operations.push({ type: 'rotate', angleRad });
        return this;
    }

    public scale(x: number, y: number): this {
        this.operations.push({ type: 'scale', x, y });
        return this;
    }

    public transform(a: number, b: number, c: number, d: number, e: number, f: number): this {
        this.operations.push({ type: 'transform', a, b, c, d, e, f });
        return this;
    }

    public setTransform(
        aOrMatrix: number | Partial<DOMMatrix2DInit>,
        b?: number,
        c?: number,
        d?: number,
        e?: number,
        f?: number
    ): this {
        this.operations.push({
            type: 'setTransform',
            matrixOrA: aOrMatrix,
            b,
            c,
            d,
            e,
            f
        });
        return this;
    }

    public resetTransform(): this {
        this.operations.push({ type: 'resetTransform' });
        return this;
    }

    public setLineDash(segments: number[], offset?: number): this {
        this.operations.push({ type: 'setLineDash', segments, offset });
        return this;
    }

    public setAntialias(mode: AntialiasMode): this {
        this.operations.push({ type: 'setAntialias', mode });
        return this;
    }

    public annotateLinkUrl(
        left: number,
        top: number,
        right: number,
        bottom: number,
        url: string
    ): this {
        this.operations.push({
            type: 'annotateLinkUrl',
            left,
            top,
            right,
            bottom,
            url
        });
        return this;
    }

    public annotateNamedDestination(x: number, y: number, name: string): this {
        this.operations.push({
            type: 'annotateNamedDestination',
            x,
            y,
            name
        });
        return this;
    }

    public annotateLinkToDestination(
        left: number,
        top: number,
        right: number,
        bottom: number,
        name: string
    ): this {
        this.operations.push({
            type: 'annotateLinkToDestination',
            left,
            top,
            right,
            bottom,
            name
        });
        return this;
    }

    // --- Visual & Procedural Motion Effects ---

    public drawGradient(
        gradientType: 'linear' | 'radial' | 'conic',
        x: number,
        y: number,
        width: number,
        height: number,
        stops: GradientStop[],
        angle?: number,
        radius?: CornerRadius,
        options?: { centerX?: number; centerY?: number; startAngle?: number }
    ): this {
        this.operations.push({
            type: 'gradient',
            gradientType,
            x,
            y,
            width,
            height,
            stops,
            angle,
            startAngle: options?.startAngle,
            centerX: options?.centerX,
            centerY: options?.centerY,
            radius
        });
        return this;
    }

    public drawCircle(
        x: number,
        y: number,
        radius: number,
        fillColor?: string,
        strokeColor?: string,
        strokeWidth?: number,
        options?: { lineDash?: number[]; lineDashOffset?: number }
    ): this {
        this.operations.push({
            type: 'circle',
            x,
            y,
            radius,
            fillColor,
            strokeColor,
            strokeWidth,
            lineDash: options?.lineDash,
            lineDashOffset: options?.lineDashOffset
        });
        return this;
    }

    public drawLine(
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        color: string,
        lineWidth: number = 1,
        lineCap?: 'butt' | 'round' | 'square',
        options?: { lineDash?: number[]; lineDashOffset?: number }
    ): this {
        this.operations.push({
            type: 'line',
            x1,
            y1,
            x2,
            y2,
            color,
            lineWidth,
            lineCap,
            lineDash: options?.lineDash,
            lineDashOffset: options?.lineDashOffset
        });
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

    private async renderToCanvas(colorSpace?: 'srgb' | 'display-p3'): Promise<Canvas> {
        const resolvedColorSpace = colorSpace ?? this.colorSpace;
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(
            canvas,
            this.assetManager,
            undefined,
            resolvedColorSpace ? { colorSpace: resolvedColorSpace } : undefined
        );

        await renderer.loadAssets(this.operations);
        renderer.renderStatic(this.operations, this.backgroundColor);
        return canvas;
    }

    public async renderToPdfContext(ctx: SKRSContext2D): Promise<void> {
        await AnimationRenderer.renderStaticToContext(
            ctx,
            this.width,
            this.height,
            this.operations,
            this.backgroundColor,
            this.assetManager,
            true
        );
    }

    public async exportPNG(
        options?: PngEncodeOptions,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<Buffer> {
        const canvas = await this.renderToCanvas(colorSpace);
        return options ? canvas.encode('png', options) : canvas.encode('png');
    }

    public async exportStaticWebP(
        quality: number = 95,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<Buffer> {
        const canvas = await this.renderToCanvas(colorSpace);
        return canvas.encode('webp', Math.max(1, Math.min(100, quality)));
    }

    public async exportJPEG(
        options?: number | JpegEncodeOptions,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<Buffer> {
        const canvas = await this.renderToCanvas(colorSpace);
        if (typeof options === 'number') {
            return canvas.encode('jpeg', Math.max(0, Math.min(100, options)));
        }
        if (options) {
            return canvas.encode('jpeg', options);
        }
        return canvas.encode('jpeg');
    }

    public async exportAVIF(
        options?: number | AvifConfig,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<Buffer> {
        const canvas = await this.renderToCanvas(colorSpace);
        return options !== undefined ? canvas.encode('avif', options) : canvas.encode('avif');
    }

    public async exportSVG(options?: SvgExportOptions): Promise<Buffer> {
        const { flag, convertTextPostProcess } = resolveSvgExportPlan(options);
        const svgCanvas = createCanvas(this.width, this.height, flag);
        const renderer = new AnimationRenderer(
            svgCanvas,
            this.assetManager,
            undefined,
            { isVectorTarget: true }
        );
        await renderer.loadAssets(this.operations);
        renderer.renderStatic(this.operations, this.backgroundColor);
        let content = svgCanvas.getContent();
        if (convertTextPostProcess) {
            const converted = convertSVGTextToPath(content);
            content = Buffer.isBuffer(converted) ? converted : Buffer.from(converted, 'utf8');
        }
        const wantsNoPrettyXml = Boolean(
            options?.noPrettyXML || ((options?.flags ?? 0) & SvgExportFlag.NoPrettyXML) !== 0
        );
        if (wantsNoPrettyXml) {
            const compacted = content.toString('utf8').replace(/>\r?\n\s*</g, '><').trim();
            return Buffer.from(compacted, 'utf8');
        }
        return content;
    }

    public async exportPDF(metadata?: PDFMetadata): Promise<Buffer> {
        const pdf = new PdfDocumentBuilder(metadata);
        await pdf.addCanvasPage(this);
        return pdf.close();
    }

    public async exportStream(
        format: 'png' | 'jpeg' | 'webp' = 'png',
        quality?: number,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<ReadableStream<Buffer>> {
        const canvas = await this.renderToCanvas(colorSpace);
        if (format === 'png') {
            return canvas.encodeStream('png');
        }
        return canvas.encodeStream(format, quality);
    }

    public async exportDataURL(
        mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/avif' = 'image/png',
        qualityOrConfig?: number | AvifConfig,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<string> {
        const canvas = await this.renderToCanvas(colorSpace);
        if (mime === 'image/avif') {
            return canvas.toDataURLAsync('image/avif', qualityOrConfig);
        }
        if (mime === 'image/png') {
            return canvas.toDataURLAsync('image/png');
        }
        return canvas.toDataURLAsync(
            mime,
            typeof qualityOrConfig === 'number' ? qualityOrConfig : undefined
        );
    }

    public async exportBlob(
        options?: ConvertToBlobOptions,
        colorSpace?: 'srgb' | 'display-p3'
    ): Promise<Blob> {
        const canvas = await this.renderToCanvas(colorSpace);
        return canvas.convertToBlob(options);
    }

    public async exportWebP(options?: RenderOptions): Promise<Buffer> {
        const effectiveColorSpace = options?.colorSpace ?? this.colorSpace;
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(
            canvas,
            this.assetManager,
            this.workerPool,
            effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
        );

        await renderer.loadAssets(this.operations);
        return renderer.renderAnimated(this.operations, this.backgroundColor, {
            ...options,
            colorSpace: effectiveColorSpace,
            format: 'webp'
        });
    }

    public async exportGIF(options?: RenderOptions): Promise<Buffer> {
        const effectiveColorSpace = options?.colorSpace ?? this.colorSpace;
        const canvas = createCanvas(this.width, this.height);
        const renderer = new AnimationRenderer(
            canvas,
            this.assetManager,
            this.workerPool,
            effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
        );

        await renderer.loadAssets(this.operations);
        return renderer.renderAnimated(this.operations, this.backgroundColor, {
            ...options,
            colorSpace: effectiveColorSpace,
            format: 'gif'
        });
    }

    public async exportVideo(options?: VideoExportOptions): Promise<Buffer> {
        const effectiveColorSpace = options?.colorSpace ?? this.colorSpace;
        const probeCanvas = createCanvas(1, 1);
        const probeRenderer = new AnimationRenderer(
            probeCanvas,
            this.assetManager,
            undefined,
            effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
        );
        await probeRenderer.loadAssets(this.operations);

        const scale = options?.scale ?? 1;
        const outWidth = Math.floor(this.width * scale);
        const outHeight = Math.floor(this.height * scale);
        const fps = options?.fps ?? 30;
        const detectedDuration = probeRenderer.detectMaxDuration(this.operations);
        const durationMs = options?.duration ?? (detectedDuration > 0 ? detectedDuration : 1200);

        const needsScaling = outWidth !== this.width || outHeight !== this.height;
        let renderCanvas: Canvas | null = null;
        let frameRenderer: AnimationRenderer | null = null;

        return exportVideoFrames(
            {
                width: outWidth,
                height: outHeight,
                fps,
                durationMs,
                prepare: async () => {
                    renderCanvas = needsScaling ? createCanvas(this.width, this.height) : null;
                },
                renderFrame: async ({ canvas, ctx, frameIndex, totalFrames, timeMs, durationMs: dur }) => {
                    const targetCanvas = renderCanvas ?? canvas;
                    if (!frameRenderer) {
                        frameRenderer = new AnimationRenderer(
                            targetCanvas,
                            this.assetManager,
                            undefined,
                            effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
                        );
                    }
                    const progress = totalFrames > 1 ? frameIndex / (totalFrames - 1) : 1;
                    frameRenderer.renderFrameAt(
                        this.operations,
                        this.backgroundColor,
                        {
                            progress,
                            timeMs,
                            frameIndex,
                            totalFrames,
                            durationMs: dur,
                            width: this.width,
                            height: this.height,
                            ease: Easings
                        },
                        false
                    );

                    if (renderCanvas) {
                        ctx.clearRect(0, 0, outWidth, outHeight);
                        if (typeof ctx.drawCanvas === 'function') {
                            ctx.drawCanvas(renderCanvas, 0, 0, outWidth, outHeight);
                        } else {
                            ctx.drawImage(renderCanvas, 0, 0, outWidth, outHeight);
                        }
                    }
                }
            },
            {
                ...options,
                colorSpace: effectiveColorSpace
            }
        );
    }

    public async exportMP4(options?: Omit<VideoExportOptions, 'format'>): Promise<Buffer> {
        return this.exportVideo({ ...options, format: 'mp4' });
    }

    public async exportWebM(options?: Omit<VideoExportOptions, 'format'>): Promise<Buffer> {
        return this.exportVideo({ ...options, format: 'webm' });
    }

    public async export(
        format: ExportFormat = 'webp',
        options?: ExportOptions
    ): Promise<Buffer> {
        switch (format) {
            case 'png':
                return this.exportPNG(options?.png, options?.colorSpace);
            case 'jpeg':
                return this.exportJPEG(options?.jpeg, options?.colorSpace);
            case 'avif':
                return this.exportAVIF(options?.avif, options?.colorSpace);
            case 'svg':
                return this.exportSVG(options?.svg);
            case 'pdf':
                return this.exportPDF(options?.pdf);
            case 'mp4':
                return this.exportMP4({
                    ...options?.video,
                    colorSpace: options?.colorSpace ?? options?.video?.colorSpace
                });
            case 'webm':
                return this.exportWebM({
                    ...options?.video,
                    colorSpace: options?.colorSpace ?? options?.video?.colorSpace
                });
            case 'gif':
                return this.exportGIF(options);
            case 'webp':
            default:
                return this.exportWebP(options);
        }
    }

    // --- Introspection ---

    public getWidth(): number { return this.width; }
    public getHeight(): number { return this.height; }
    public getBackgroundColor(): string | undefined { return this.backgroundColor; }
    public getColorSpace(): 'srgb' | 'display-p3' | undefined { return this.colorSpace; }
    public getOperations(): ReadonlyArray<DrawOperation> { return this.operations; }
    public getAssetManager(): AssetManager { return this.assetManager; }
}
