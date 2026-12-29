import { clearAllCache } from '@napi-rs/canvas';
import { AnimationRenderer } from './AnimationRenderer.js';

export { clearAllCache };

/**
 * Releases cached Lottie animations and clears Skia's internal resource caches.
 */
export function clearSkiaCache(): void {
    AnimationRenderer.clearLottieCache();
    clearAllCache();
}

export * from './CanvasBuilder.js';
export { AnimationRenderer, extractStraightRgbaFrame } from './AnimationRenderer.js';
export type {
    RenderOptions,
    RenderMetrics,
    AnimationRendererOptions,
    RenderTarget,
} from './AnimationRenderer.js';
export { GifWorkerPool, WorkerSession } from './GifWorkerPool.js';
export type { GifWorkerPoolOptions, WorkerEncodeConfig } from './GifWorkerPool.js';
export { WebpMuxer } from './WebpMuxer.js';
export type { WebpMuxerOptions } from './WebpMuxer.js';
export { TimelineBuilder } from './TimelineBuilder.js';
export type { TimelineExportOptions, TransitionEffect } from './TimelineBuilder.js';
export * from './Easings.js';
export * from './Fonts.js';
export * from './Vector.js';
export * from './Exporters.js';
export * from './Operations.js';
