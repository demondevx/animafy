import {
    createCanvas,
    PDFDocument,
    SvgExportFlag,
    convertSVGTextToPath,
    PngFilter,
    type ChromaSubsampling as CanvasChromaSubsampling,
    type Canvas,
    type SKRSContext2D,
    type PDFMetadata,
    type Rect,
    type AvifConfig,
    type JpegEncodeOptions,
    type PngEncodeOptions,
    type ImageMetadata,
    type ConvertToBlobOptions
} from '@napi-rs/canvas';
import type { RenderOptions } from './AnimationRenderer.js';

export {
    PDFDocument,
    SvgExportFlag,
    convertSVGTextToPath,
    PngFilter
};

/**
 * Runtime mirror of @napi-rs/canvas ChromaSubsampling enum, which is declared in index.d.ts
 * but omitted from the native CJS/ESM runtime exports in @napi-rs/canvas@1.2.1.
 */
export const ChromaSubsampling = {
    Yuv444: 0 as CanvasChromaSubsampling.Yuv444,
    Yuv422: 1 as CanvasChromaSubsampling.Yuv422,
    Yuv420: 2 as CanvasChromaSubsampling.Yuv420,
    Yuv400: 3 as CanvasChromaSubsampling.Yuv400,
} as const;
export type ChromaSubsampling = CanvasChromaSubsampling;

export type {
    PDFMetadata,
    Rect,
    AvifConfig,
    JpegEncodeOptions,
    PngEncodeOptions,
    ImageMetadata,
    ConvertToBlobOptions
};

/**
 * Structural contract for any page source that can draw itself onto a PDF page context.
 */
export interface PdfRenderablePage {
    getWidth(): number;
    getHeight(): number;
    renderToPdfContext(ctx: SKRSContext2D): Promise<void>;
}

/**
 * Fluent builder for multi-page vector PDF documents backed by Skia PDFDocument.
 */
export class PdfDocumentBuilder {
    private readonly doc: PDFDocument;
    private closed = false;

    constructor(metadata?: PDFMetadata) {
        this.doc = new PDFDocument(metadata);
    }

    /**
     * Appends a single vector PDF page using a synchronous drawing callback.
     */
    public addPage(
        width: number,
        height: number,
        draw: (ctx: SKRSContext2D) => void,
        rect?: Rect
    ): this {
        if (this.closed) {
            throw new Error('Cannot add pages to a closed PDFDocument');
        }
        // beginPage() returns the base CanvasRenderingContext2D type in index.d.ts,
        // while the runtime object exposes SKRSContext2D methods as well.
        const ctx = this.doc.beginPage(width, height, rect) as unknown as SKRSContext2D;
        try {
            draw(ctx);
        } finally {
            this.doc.endPage();
        }
        return this;
    }

    /**
     * Appends a page rendered from a PdfRenderablePage (such as CanvasBuilder) with optional PDF annotations.
     */
    public async addCanvasPage(
        page: PdfRenderablePage,
        options?: { rect?: Rect; annotate?: (ctx: SKRSContext2D) => void }
    ): Promise<this> {
        if (this.closed) {
            throw new Error('Cannot add pages to a closed PDFDocument');
        }
        const ctx = this.doc.beginPage(
            page.getWidth(),
            page.getHeight(),
            options?.rect
        ) as unknown as SKRSContext2D;
        try {
            await page.renderToPdfContext(ctx);
            options?.annotate?.(ctx);
        } finally {
            this.doc.endPage();
        }
        return this;
    }

    /**
     * Finalizes the PDF document and returns the encoded PDF bytes.
     */
    public close(): Buffer {
        if (this.closed) {
            throw new Error('PDFDocument has already been closed');
        }
        this.closed = true;
        return this.doc.close();
    }
}

export interface SvgExportOptions {
    flags?: SvgExportFlag;
    convertTextToPaths?: boolean;
    noPrettyXML?: boolean;
    relativePathEncoding?: boolean;
}

export interface SvgExportPlan {
    flag: SvgExportFlag;
    convertTextPostProcess: boolean;
}

function computeSvgFlagMask(options?: SvgExportOptions): number {
    let mask: number = options?.flags ?? 0;
    if (options?.convertTextToPaths) {
        mask |= SvgExportFlag.ConvertTextToPaths;
    }
    if (options?.noPrettyXML) {
        mask |= SvgExportFlag.NoPrettyXML;
    }
    if (options?.relativePathEncoding) {
        mask |= SvgExportFlag.RelativePathEncoding;
    }
    return mask;
}

/**
 * Resolves SVG export options into a single valid @napi-rs/canvas SvgExportFlag variant
 * plus a flag indicating whether convertSVGTextToPath post-processing is needed.
 */
export function resolveSvgExportPlan(options?: SvgExportOptions): SvgExportPlan {
    const mask = computeSvgFlagMask(options);

    if (mask === 0) {
        return { flag: SvgExportFlag.NoPrettyXML, convertTextPostProcess: false };
    }

    if (
        mask === SvgExportFlag.ConvertTextToPaths ||
        mask === SvgExportFlag.NoPrettyXML ||
        mask === SvgExportFlag.RelativePathEncoding
    ) {
        return { flag: mask, convertTextPostProcess: false };
    }

    const hasConvertText = (mask & SvgExportFlag.ConvertTextToPaths) !== 0;
    const hasRelativePath = (mask & SvgExportFlag.RelativePathEncoding) !== 0;

    if (hasConvertText) {
        return {
            flag: hasRelativePath
                ? SvgExportFlag.RelativePathEncoding
                : SvgExportFlag.NoPrettyXML,
            convertTextPostProcess: true
        };
    }

    return {
        flag: SvgExportFlag.RelativePathEncoding,
        convertTextPostProcess: false
    };
}

/**
 * Resolves SvgExportOptions into a single valid SvgExportFlag enum value accepted by createCanvas.
 */
export function buildSvgExportFlag(options?: SvgExportOptions): SvgExportFlag {
    const mask = computeSvgFlagMask(options);
    if ((mask & SvgExportFlag.ConvertTextToPaths) !== 0) {
        return SvgExportFlag.ConvertTextToPaths;
    }
    return resolveSvgExportPlan(options).flag;
}

export type ExportFormat =
    | 'webp'
    | 'gif'
    | 'png'
    | 'jpeg'
    | 'avif'
    | 'svg'
    | 'pdf'
    | 'mp4'
    | 'webm';

export type ExportOptions = RenderOptions & {
    png?: PngEncodeOptions;
    jpeg?: number | JpegEncodeOptions;
    avif?: number | AvifConfig;
    svg?: SvgExportOptions;
    pdf?: PDFMetadata;
    video?: Omit<VideoExportOptions, 'format'>;
};

/**
 * Raised when MP4 or WebM video export is requested without @napi-rs/webcodecs installed.
 */
export class WebCodecsNotInstalledError extends Error {
    public readonly code = 'ERR_WEBCODECS_NOT_INSTALLED';

    constructor(
        message = '@napi-rs/webcodecs is required for MP4/WebM video export. Install it as an optional peer dependency with: npm install @napi-rs/webcodecs'
    ) {
        super(message);
        this.name = 'WebCodecsNotInstalledError';
        Object.setPrototypeOf(this, WebCodecsNotInstalledError.prototype);
    }
}

export interface WebCodecsVideoFrame {
    close(): void;
}

export interface WebCodecsVideoEncoder {
    configure(cfg: {
        codec: string;
        width: number;
        height: number;
        bitrate?: number;
        framerate?: number;
        latencyMode?: 'quality' | 'realtime';
    }): void;
    encode(frame: WebCodecsVideoFrame, options?: { keyFrame?: boolean }): void;
    flush(): Promise<void>;
    close(): void;
}

export interface WebCodecsMuxer {
    addVideoTrack(config: {
        codec: string;
        width: number;
        height: number;
        framerate?: number;
        description?: Uint8Array;
        alpha?: boolean;
    }): void;
    addVideoChunk(chunk: unknown, metadata?: unknown): void;
    finalize(): Uint8Array;
    close(): void;
}

export interface WebCodecsModule {
    VideoFrame: new (
        source: Canvas,
        init: { timestamp: number; duration?: number }
    ) => WebCodecsVideoFrame;
    VideoEncoder: new (init: {
        output: (chunk: unknown, metadata?: unknown) => void;
        error: (err: unknown) => void;
    }) => WebCodecsVideoEncoder;
    Mp4Muxer: new (options?: { fastStart?: boolean }) => WebCodecsMuxer;
    WebMMuxer: new () => WebCodecsMuxer;
}

function isModuleNotFoundError(err: unknown): boolean {
    if (!err || typeof err !== 'object') {
        return false;
    }
    const record = err as { code?: unknown; message?: unknown };
    if (
        record.code === 'ERR_MODULE_NOT_FOUND' ||
        record.code === 'MODULE_NOT_FOUND' ||
        record.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED'
    ) {
        return true;
    }
    if (typeof record.message === 'string') {
        return (
            record.message.includes('Cannot find module') ||
            record.message.includes('Cannot find package') ||
            record.message.includes('Could not resolve') ||
            record.message.includes('Failed to resolve')
        );
    }
    return false;
}

/**
 * Dynamically loads @napi-rs/webcodecs (or a custom test loader) and verifies required exports.
 */
export async function loadWebCodecs(
    customLoader?: () => Promise<WebCodecsModule>
): Promise<WebCodecsModule> {
    let mod: WebCodecsModule;
    try {
        if (customLoader) {
            mod = await customLoader();
        } else {
            // Keep the specifier non-literal so tsc does not require @napi-rs/webcodecs at build time.
            const pkgName: string = '@napi-rs/webcodecs';
            mod = (await import(pkgName)) as unknown as WebCodecsModule;
        }
    } catch (err) {
        if (err instanceof WebCodecsNotInstalledError) {
            throw err;
        }
        if (isModuleNotFoundError(err)) {
            throw new WebCodecsNotInstalledError();
        }
        throw err;
    }

    if (
        !mod ||
        typeof mod.VideoFrame !== 'function' ||
        typeof mod.VideoEncoder !== 'function' ||
        typeof mod.Mp4Muxer !== 'function' ||
        typeof mod.WebMMuxer !== 'function'
    ) {
        throw new WebCodecsNotInstalledError();
    }

    return mod;
}

/**
 * Checks whether @napi-rs/webcodecs can be resolved and exposes the expected video APIs.
 */
export async function isWebCodecsAvailable(): Promise<boolean> {
    try {
        await loadWebCodecs();
        return true;
    } catch {
        return false;
    }
}

export interface VideoExportOptions {
    format?: 'mp4' | 'webm';
    fps?: number;
    duration?: number;
    scale?: number;
    bitrate?: number;
    codec?: string;
    keyFrameInterval?: number;
    fastStart?: boolean;
    colorSpace?: 'srgb' | 'display-p3';
    /** Optional loader override for dependency injection in tests. */
    webcodecsLoader?: () => Promise<WebCodecsModule>;
}

export interface VideoFrameRenderContext {
    canvas: Canvas;
    ctx: SKRSContext2D;
    frameIndex: number;
    totalFrames: number;
    timeMs: number;
    durationMs: number;
    fps: number;
    colorSpace?: 'srgb' | 'display-p3';
}

export interface VideoFrameProducer {
    readonly width: number;
    readonly height: number;
    readonly fps?: number;
    readonly durationMs?: number;
    readonly totalFrames?: number;
    prepare?(): Promise<void> | void;
    renderFrame(context: VideoFrameRenderContext): Promise<void> | void;
}

/**
 * Encodes a sequence of frames produced by a VideoFrameProducer into an MP4 or WebM buffer.
 */
export async function exportVideoFrames(
    producer: VideoFrameProducer,
    options?: VideoExportOptions
): Promise<Buffer> {
    const width = producer.width;
    const height = producer.height;

    if (!Number.isInteger(width) || width <= 0 || width % 2 !== 0) {
        throw new RangeError(
            `Video export width must be a positive even integer for YUV 4:2:0 encoding (got ${width})`
        );
    }
    if (!Number.isInteger(height) || height <= 0 || height % 2 !== 0) {
        throw new RangeError(
            `Video export height must be a positive even integer for YUV 4:2:0 encoding (got ${height})`
        );
    }

    const format = options?.format ?? 'mp4';
    const fps = options?.fps ?? producer.fps ?? 30;
    if (!Number.isFinite(fps) || fps <= 0) {
        throw new RangeError(`Video export fps must be a positive finite number (got ${fps})`);
    }

    const keyFrameInterval = options?.keyFrameInterval ?? Math.max(1, Math.round(fps));
    if (!Number.isInteger(keyFrameInterval) || keyFrameInterval <= 0) {
        throw new RangeError(
            `Video export keyFrameInterval must be a positive integer (got ${keyFrameInterval})`
        );
    }

    let durationMs: number;
    let totalFrames: number;
    if (options?.duration !== undefined) {
        if (!Number.isFinite(options.duration) || options.duration < 0) {
            throw new RangeError(
                `Video export duration must be a non-negative finite number (got ${options.duration})`
            );
        }
        durationMs = options.duration;
        totalFrames = Math.max(1, Math.round((durationMs / 1000) * fps));
    } else if (producer.totalFrames !== undefined) {
        totalFrames = Math.max(1, Math.round(producer.totalFrames));
        durationMs = producer.durationMs ?? (totalFrames / fps) * 1000;
    } else {
        durationMs = producer.durationMs ?? 1000;
        totalFrames = Math.max(1, Math.round((durationMs / 1000) * fps));
    }

    const codec = options?.codec ?? (format === 'webm' ? 'vp09.00.10.08' : 'avc1.42001E');
    const webcodecs = await loadWebCodecs(options?.webcodecsLoader);

    await producer.prepare?.();

    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext(
        '2d',
        options?.colorSpace ? { colorSpace: options.colorSpace } : undefined
    );

    const encodeState: { error: Error | null } = { error: null };
    const muxer =
        format === 'webm'
            ? new webcodecs.WebMMuxer()
            : new webcodecs.Mp4Muxer({ fastStart: options?.fastStart ?? true });

    let encoder: WebCodecsVideoEncoder | null = null;
    try {
        muxer.addVideoTrack({
            codec,
            width,
            height,
            framerate: fps
        });

        encoder = new webcodecs.VideoEncoder({
            output: (chunk, metadata) => {
                muxer.addVideoChunk(chunk, metadata);
            },
            error: (err) => {
                encodeState.error = err instanceof Error ? err : new Error(String(err));
            }
        });

        const encoderConfig: Parameters<WebCodecsVideoEncoder['configure']>[0] = {
            codec,
            width,
            height,
            framerate: fps,
            latencyMode: 'quality'
        };
        if (options?.bitrate !== undefined) {
            encoderConfig.bitrate = options.bitrate;
        }
        encoder.configure(encoderConfig);

        const frameDurationUs = Math.max(1, Math.round(1_000_000 / fps));

        for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
            if (encodeState.error) {
                throw encodeState.error;
            }

            const timeMs = (frameIndex / fps) * 1000;
            ctx.clearRect(0, 0, width, height);
            await producer.renderFrame({
                canvas,
                ctx,
                frameIndex,
                totalFrames,
                timeMs,
                durationMs,
                fps,
                colorSpace: options?.colorSpace
            });

            const timestampUs = Math.round((frameIndex * 1_000_000) / fps);
            const frame = new webcodecs.VideoFrame(canvas, {
                timestamp: timestampUs,
                duration: frameDurationUs
            });

            try {
                encoder.encode(frame, {
                    keyFrame: frameIndex % keyFrameInterval === 0
                });
            } finally {
                frame.close();
            }

            if (encodeState.error) {
                throw encodeState.error;
            }
        }

        await encoder.flush();
        if (encodeState.error) {
            throw encodeState.error;
        }

        const finalized = muxer.finalize();
        return Buffer.from(finalized);
    } finally {
        try {
            encoder?.close();
        } finally {
            muxer.close();
        }
    }
}
