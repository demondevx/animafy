import { createCanvas, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import type { AssetManager } from 'animafy-assets';
import { AnimationRenderer, extractStraightRgbaFrame } from './AnimationRenderer.js';
import { CanvasBuilder } from './CanvasBuilder.js';
import { Easings, type EasingName } from './Easings.js';
import { exportVideoFrames, type VideoExportOptions } from './Exporters.js';
import type { GifWorkerPool } from './GifWorkerPool.js';
import type { FrameAnimationContext } from './Operations.js';

export type TransitionEffect =
    | 'fade'
    | 'slideLeft'
    | 'slideRight'
    | 'slideUp'
    | 'slideDown'
    | 'zoomIn'
    | 'zoomOut'
    | 'wipeRight'
    | 'wipeLeft';

interface SceneEntry {
    type: 'frame';
    callback: (canvas: CanvasBuilder) => void;
    durationMs: number;
}

interface TransitionEntry {
    type: 'transition';
    effect: TransitionEffect;
    durationMs: number;
    easing: EasingName;
}

type TimelineEntry = SceneEntry | TransitionEntry;

interface PreparedScene {
    builder: CanvasBuilder;
    canvas: Canvas;
    renderer: AnimationRenderer;
    isDynamic: boolean;
    durationMs: number;
    staticSnapshot?: ArrayBuffer;
}

export interface TimelineExportOptions {
    format?: 'webp' | 'gif' | 'mp4' | 'webm';
    quality?: number;
    colorSpace?: 'srgb' | 'display-p3';
    video?: Omit<VideoExportOptions, 'format'>;
}

type TimelineVideoStep =
    | {
        kind: 'scene';
        sceneIndex: number;
        localTimeMs: number;
        progress: number;
    }
    | {
        kind: 'transition';
        fromIndex: number;
        toIndex: number;
        effect: TransitionEffect;
        easedT: number;
        fromTimeMs: number;
        toTimeMs: number;
    };

export class TimelineBuilder {
    private width = 800;
    private height = 400;
    private fps = 30;
    private loopCount = 0;
    private colorSpace?: 'srgb' | 'display-p3';
    private readonly entries: TimelineEntry[] = [];

    constructor(
        private readonly assetManager: AssetManager,
        private readonly workerPool?: GifWorkerPool
    ) {}

    public setSize(width: number, height: number): this {
        this.width = width;
        this.height = height;
        return this;
    }

    public setFPS(fps: number): this {
        this.fps = Math.max(1, Math.min(60, fps));
        return this;
    }

    public setLoop(count: number): this {
        this.loopCount = count;
        return this;
    }

    public setColorSpace(colorSpace: 'srgb' | 'display-p3'): this {
        this.colorSpace = colorSpace;
        return this;
    }

    public addFrame(callback: (canvas: CanvasBuilder) => void, durationMs: number): this {
        this.entries.push({ type: 'frame', callback, durationMs });
        return this;
    }

    /** Alias for addFrame: adds a live animated or static scene to the timeline. */
    public addScene(callback: (canvas: CanvasBuilder) => void, durationMs: number): this {
        return this.addFrame(callback, durationMs);
    }

    /** Inserts an eased visual transition between the previous scene and the next scene. */
    public transition(
        effect: TransitionEffect = 'fade',
        durationMs: number = 450,
        easing: EasingName = 'easeInOutCubic'
    ): this {
        if (this.entries.length === 0 || this.entries[this.entries.length - 1].type !== 'frame') {
            throw new Error('transition() must be called after addFrame() / addScene()');
        }
        this.entries.push({ type: 'transition', effect, durationMs, easing });
        return this;
    }

    public async exportWebP(quality?: number): Promise<Buffer> {
        return this.export({ format: 'webp', quality });
    }

    public async exportGIF(quality?: number): Promise<Buffer> {
        return this.export({ format: 'gif', quality });
    }

    public async exportMP4(options?: Omit<VideoExportOptions, 'format'>): Promise<Buffer> {
        return this.exportVideo({ ...options, format: 'mp4' });
    }

    public async exportWebM(options?: Omit<VideoExportOptions, 'format'>): Promise<Buffer> {
        return this.exportVideo({ ...options, format: 'webm' });
    }

    public async exportVideo(options?: VideoExportOptions): Promise<Buffer> {
        const effectiveColorSpace = options?.colorSpace ?? this.colorSpace;
        const fps = options?.fps ?? this.fps;
        const delayMs = 1000 / fps;
        const scale = options?.scale ?? 1;
        const outWidth = Math.floor(this.width * scale);
        const outHeight = Math.floor(this.height * scale);
        const needsScaling = outWidth !== this.width || outHeight !== this.height;

        let scenes: PreparedScene[] = [];
        let compCanvas: Canvas | null = null;
        let compCtx: SKRSContext2D | null = null;
        const steps: TimelineVideoStep[] = [];
        let totalDurationMs = 0;

        // Build step schedule up front so totalFrames and durationMs are known before encoding begins.
        const sceneFrameElapsed: number[] = [];
        let sIdx = 0;
        for (const entry of this.entries) {
            if (entry.type === 'frame') {
                const frameCount = Math.max(1, Math.round(entry.durationMs / delayMs));
                let elapsed = 0;
                for (let f = 0; f < frameCount; f++) {
                    const progress = frameCount > 1 ? f / (frameCount - 1) : 1;
                    steps.push({
                        kind: 'scene',
                        sceneIndex: sIdx,
                        localTimeMs: elapsed,
                        progress
                    });
                    elapsed += delayMs;
                }
                sceneFrameElapsed[sIdx] = elapsed;
                totalDurationMs += entry.durationMs;
                sIdx++;
            } else {
                const fromIdx = sIdx - 1;
                const toIdx = sIdx;
                const transitionFrames = Math.max(2, Math.round(entry.durationMs / delayMs));
                const easeFn = Easings[entry.easing] ?? Easings.easeInOutCubic;
                for (let f = 0; f < transitionFrames; f++) {
                    const rawAlpha = f / (transitionFrames - 1);
                    const easedT = Easings.clamp01(easeFn(rawAlpha));
                    steps.push({
                        kind: 'transition',
                        fromIndex: fromIdx,
                        toIndex: toIdx,
                        effect: entry.effect,
                        easedT,
                        fromTimeMs: sceneFrameElapsed[fromIdx] ?? 0,
                        toTimeMs: sceneFrameElapsed[toIdx] ?? 0
                    });
                    sceneFrameElapsed[fromIdx] = (sceneFrameElapsed[fromIdx] ?? 0) + delayMs;
                    sceneFrameElapsed[toIdx] = (sceneFrameElapsed[toIdx] ?? 0) + delayMs;
                }
                totalDurationMs += entry.durationMs;
            }
        }

        if (steps.length === 0) {
            steps.push({ kind: 'scene', sceneIndex: 0, localTimeMs: 0, progress: 1 });
            totalDurationMs = 1000;
        }

        return exportVideoFrames(
            {
                width: outWidth,
                height: outHeight,
                fps,
                durationMs: totalDurationMs,
                totalFrames: options?.duration !== undefined ? undefined : steps.length,
                prepare: async () => {
                    scenes = await this.prepareScenes(effectiveColorSpace, false);
                    if (needsScaling) {
                        compCanvas = createCanvas(this.width, this.height);
                        compCtx = compCanvas.getContext(
                            '2d',
                            effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
                        );
                        compCtx.imageSmoothingEnabled = true;
                        compCtx.imageSmoothingQuality = 'high';
                    }
                },
                renderFrame: async ({ ctx, frameIndex, totalFrames }) => {
                    if (scenes.length === 0) {
                        return;
                    }
                    const step = steps[Math.min(frameIndex, steps.length - 1)];
                    const targetCtx = needsScaling && compCtx ? compCtx : ctx;

                    if (step.kind === 'scene') {
                        const scene = scenes[step.sceneIndex];
                        if (!scene) return;
                        if (scene.isDynamic) {
                            this.renderSceneAt(
                                scene,
                                step.localTimeMs,
                                step.progress,
                                frameIndex,
                                totalFrames
                            );
                        }
                        targetCtx.clearRect(0, 0, this.width, this.height);
                        this.drawCanvasSource(targetCtx, scene.canvas, 0, 0, this.width, this.height);
                    } else {
                        const fromScene = scenes[step.fromIndex];
                        const toScene = scenes[step.toIndex];
                        if (!fromScene || !toScene) return;

                        if (fromScene.isDynamic) {
                            this.renderSceneAt(fromScene, step.fromTimeMs, 1, frameIndex, totalFrames);
                        }
                        if (toScene.isDynamic) {
                            this.renderSceneAt(toScene, step.toTimeMs, 0, frameIndex, totalFrames);
                        }

                        this.compositeTransition(
                            targetCtx,
                            fromScene.canvas,
                            toScene.canvas,
                            step.effect,
                            step.easedT
                        );
                    }

                    if (needsScaling && compCanvas) {
                        ctx.clearRect(0, 0, outWidth, outHeight);
                        this.drawCanvasSource(ctx, compCanvas, 0, 0, outWidth, outHeight);
                    }
                }
            },
            {
                ...options,
                fps,
                colorSpace: effectiveColorSpace
            }
        );
    }

    public async export(options?: TimelineExportOptions): Promise<Buffer> {
        const format = options?.format ?? 'webp';
        const effectiveColorSpace = options?.colorSpace ?? options?.video?.colorSpace ?? this.colorSpace;

        if (format === 'mp4' || format === 'webm') {
            return this.exportVideo({
                ...options?.video,
                format,
                colorSpace: effectiveColorSpace
            });
        }

        if (!this.workerPool) {
            throw new Error('Worker pool is required for timeline export');
        }

        const delayMs = Math.max(16, Math.round(1000 / this.fps));
        const session = await this.workerPool.acquire(this.width, this.height, false, {
            format,
            quality: options?.quality,
            repeat: this.loopCount
        });

        try {
            const scenes = await this.prepareScenes(effectiveColorSpace, true);
            const compCanvas = createCanvas(this.width, this.height);
            const compCtx = compCanvas.getContext(
                '2d',
                effectiveColorSpace ? { colorSpace: effectiveColorSpace } : undefined
            );
            compCtx.imageSmoothingEnabled = true;
            compCtx.imageSmoothingQuality = 'high';

            // Track continuous local elapsed time per scene so live avatars don't jump at transition start
            const sceneElapsedMs = scenes.map(() => 0);

            let sceneIndex = 0;
            for (let i = 0; i < this.entries.length; i++) {
                const entry = this.entries[i];

                if (entry.type === 'frame') {
                    const scene = scenes[sceneIndex];
                    if (!scene) continue;

                    if (!scene.isDynamic && scene.staticSnapshot) {
                        const holdMs = Math.max(delayMs, entry.durationMs);
                        await session.addFrame(
                            scene.staticSnapshot.slice(0),
                            this.width,
                            this.height,
                            holdMs,
                            true
                        );
                        sceneElapsedMs[sceneIndex] += holdMs;
                    } else {
                        const frameCount = Math.max(1, Math.round(entry.durationMs / delayMs));
                        for (let f = 0; f < frameCount; f++) {
                            const localTime = sceneElapsedMs[sceneIndex];
                            const progress = frameCount > 1 ? f / (frameCount - 1) : 1;
                            this.renderSceneAt(scene, localTime, progress, f, frameCount);

                            const { buffer } = extractStraightRgbaFrame(scene.canvas);
                            await session.addFrame(
                                buffer,
                                this.width,
                                this.height,
                                delayMs,
                                true
                            );
                            sceneElapsedMs[sceneIndex] += delayMs;
                            await new Promise(resolve => setImmediate(resolve));
                        }
                    }

                    sceneIndex++;
                } else if (entry.type === 'transition') {
                    const fromIdx = sceneIndex - 1;
                    const toIdx = sceneIndex;
                    const fromScene = scenes[fromIdx];
                    const toScene = scenes[toIdx];
                    if (!fromScene || !toScene) continue;

                    const transitionFrames = Math.max(2, Math.round(entry.durationMs / delayMs));
                    const easeFn = Easings[entry.easing] ?? Easings.easeInOutCubic;

                    for (let f = 0; f < transitionFrames; f++) {
                        const rawAlpha = f / (transitionFrames - 1);
                        const easedT = Easings.clamp01(easeFn(rawAlpha));

                        if (fromScene.isDynamic) {
                            this.renderSceneAt(fromScene, sceneElapsedMs[fromIdx], 1, f, transitionFrames);
                            sceneElapsedMs[fromIdx] += delayMs;
                        }
                        if (toScene.isDynamic) {
                            this.renderSceneAt(toScene, sceneElapsedMs[toIdx], 0, f, transitionFrames);
                            sceneElapsedMs[toIdx] += delayMs;
                        }

                        this.compositeTransition(
                            compCtx,
                            fromScene.canvas,
                            toScene.canvas,
                            entry.effect,
                            easedT
                        );

                        const { buffer } = extractStraightRgbaFrame(compCanvas);
                        await session.addFrame(
                            buffer,
                            this.width,
                            this.height,
                            delayMs,
                            true
                        );
                        await new Promise(resolve => setImmediate(resolve));
                    }
                }
            }

            return await session.finish();
        } finally {
            this.workerPool.release(session);
        }
    }

    private async prepareScenes(
        colorSpace?: 'srgb' | 'display-p3',
        captureStaticSnapshot: boolean = true
    ): Promise<PreparedScene[]> {
        const scenes: PreparedScene[] = [];

        for (const entry of this.entries) {
            if (entry.type !== 'frame') continue;

            const builder = new CanvasBuilder(this.assetManager);
            builder.setSize(this.width, this.height);
            if (colorSpace) {
                builder.setColorSpace(colorSpace);
            }
            entry.callback(builder);

            const sceneCanvas = createCanvas(this.width, this.height);
            const renderer = new AnimationRenderer(
                sceneCanvas,
                this.assetManager,
                undefined,
                colorSpace ? { colorSpace } : undefined
            );
            const ops = builder.getOperations();
            await renderer.loadAssets(ops);

            const isDynamic = renderer.hasAnyAnimatedOperations(ops);
            renderer.renderStatic(ops, builder.getBackgroundColor());

            let staticSnapshot: ArrayBuffer | undefined;
            if (captureStaticSnapshot && !isDynamic) {
                staticSnapshot = extractStraightRgbaFrame(sceneCanvas).buffer;
            }

            scenes.push({
                builder,
                canvas: sceneCanvas,
                renderer,
                isDynamic,
                durationMs: entry.durationMs,
                staticSnapshot
            });
        }

        return scenes;
    }

    private renderSceneAt(
        scene: PreparedScene,
        timeMs: number,
        progress: number,
        frameIndex: number,
        totalFrames: number
    ): void {
        const state: FrameAnimationContext = {
            progress,
            timeMs,
            frameIndex,
            totalFrames,
            durationMs: scene.durationMs,
            width: this.width,
            height: this.height,
            ease: Easings
        };
        scene.renderer.renderFrameAt(
            scene.builder.getOperations(),
            scene.builder.getBackgroundColor(),
            state,
            false
        );
    }

    private drawCanvasSource(
        ctx: SKRSContext2D,
        source: Canvas,
        dx: number,
        dy: number,
        dw: number,
        dh: number
    ): void {
        if (typeof ctx.drawCanvas === 'function') {
            ctx.drawCanvas(source, dx, dy, dw, dh);
        } else {
            ctx.drawImage(source, dx, dy, dw, dh);
        }
    }

    private compositeTransition(
        ctx: SKRSContext2D,
        fromCanvas: Canvas,
        toCanvas: Canvas,
        effect: TransitionEffect,
        t: number
    ): void {
        const w = this.width;
        const h = this.height;
        ctx.clearRect(0, 0, w, h);

        switch (effect) {
            case 'slideLeft': {
                const offset = Math.round(w * t);
                this.drawCanvasSource(ctx, fromCanvas, -offset, 0, w, h);
                this.drawCanvasSource(ctx, toCanvas, w - offset, 0, w, h);
                break;
            }
            case 'slideRight': {
                const offset = Math.round(w * t);
                this.drawCanvasSource(ctx, fromCanvas, offset, 0, w, h);
                this.drawCanvasSource(ctx, toCanvas, -w + offset, 0, w, h);
                break;
            }
            case 'slideUp': {
                const offset = Math.round(h * t);
                this.drawCanvasSource(ctx, fromCanvas, 0, -offset, w, h);
                this.drawCanvasSource(ctx, toCanvas, 0, h - offset, w, h);
                break;
            }
            case 'slideDown': {
                const offset = Math.round(h * t);
                this.drawCanvasSource(ctx, fromCanvas, 0, offset, w, h);
                this.drawCanvasSource(ctx, toCanvas, 0, -h + offset, w, h);
                break;
            }
            case 'zoomIn': {
                ctx.save();
                const s1 = 1 + 0.35 * t;
                ctx.globalAlpha = 1 - t;
                ctx.translate(w / 2, h / 2);
                ctx.scale(s1, s1);
                this.drawCanvasSource(ctx, fromCanvas, -w / 2, -h / 2, w, h);
                ctx.restore();

                ctx.save();
                const s2 = 0.75 + 0.25 * t;
                ctx.globalAlpha = t;
                ctx.translate(w / 2, h / 2);
                ctx.scale(s2, s2);
                this.drawCanvasSource(ctx, toCanvas, -w / 2, -h / 2, w, h);
                ctx.restore();
                break;
            }
            case 'zoomOut': {
                ctx.save();
                const s1 = 1 - 0.25 * t;
                ctx.globalAlpha = 1 - t;
                ctx.translate(w / 2, h / 2);
                ctx.scale(s1, s1);
                this.drawCanvasSource(ctx, fromCanvas, -w / 2, -h / 2, w, h);
                ctx.restore();

                ctx.save();
                const s2 = 1.25 - 0.25 * t;
                ctx.globalAlpha = t;
                ctx.translate(w / 2, h / 2);
                ctx.scale(s2, s2);
                this.drawCanvasSource(ctx, toCanvas, -w / 2, -h / 2, w, h);
                ctx.restore();
                break;
            }
            case 'wipeRight': {
                this.drawCanvasSource(ctx, fromCanvas, 0, 0, w, h);
                ctx.save();
                ctx.beginPath();
                ctx.rect(0, 0, w * t, h);
                ctx.clip();
                this.drawCanvasSource(ctx, toCanvas, 0, 0, w, h);
                ctx.restore();
                break;
            }
            case 'wipeLeft': {
                this.drawCanvasSource(ctx, fromCanvas, 0, 0, w, h);
                ctx.save();
                const wipeW = w * t;
                ctx.beginPath();
                ctx.rect(w - wipeW, 0, wipeW, h);
                ctx.clip();
                this.drawCanvasSource(ctx, toCanvas, 0, 0, w, h);
                ctx.restore();
                break;
            }
            case 'fade':
            default: {
                ctx.save();
                ctx.globalAlpha = 1 - t;
                this.drawCanvasSource(ctx, fromCanvas, 0, 0, w, h);
                ctx.globalAlpha = t;
                this.drawCanvasSource(ctx, toCanvas, 0, 0, w, h);
                ctx.restore();
                break;
            }
        }
    }
}
