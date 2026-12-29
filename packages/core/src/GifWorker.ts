import { parentPort } from 'worker_threads';
import { GifDisposal, GifEncoder, clearAllCache } from '@napi-rs/canvas';
import { WebpMuxer } from './WebpMuxer.js';

if (!parentPort) {
    throw new Error('GifWorker must be run as a worker thread');
}

interface PendingGifFrame {
    subData: Uint8Array;
    width: number;
    height: number;
    left: number;
    top: number;
    delay: number;
}

class SmartGifSession {
    private readonly encoder: GifEncoder;
    private prevPixels: Uint8Array | null = null;
    private pending: PendingGifFrame | null = null;
    private disposed = false;

    constructor(
        private readonly canvasWidth: number,
        private readonly canvasHeight: number,
        quality: number = 3,
        repeat: number = 0
    ) {
        const clampedQuality = Math.max(1, Math.min(30, quality));
        this.encoder = new GifEncoder(canvasWidth, canvasHeight, {
            repeat,
            quality: clampedQuality
        });
    }

    public addFrame(rgba: Uint8Array, width: number, height: number, delay: number): void {
        if (!this.prevPixels) {
            this.prevPixels = new Uint8Array(rgba);
            this.pending = {
                subData: new Uint8Array(rgba),
                width,
                height,
                left: 0,
                top: 0,
                delay
            };
            return;
        }

        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < height; y++) {
            const rowOffset = y * width * 4;
            for (let x = 0; x < width; x++) {
                const idx = rowOffset + x * 4;
                if (
                    this.prevPixels[idx] !== rgba[idx] ||
                    this.prevPixels[idx + 1] !== rgba[idx + 1] ||
                    this.prevPixels[idx + 2] !== rgba[idx + 2] ||
                    this.prevPixels[idx + 3] !== rgba[idx + 3]
                ) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        // Temporal deduplication: merge identical frame duration into pending frame
        if (maxX < minX || maxY < minY) {
            if (this.pending) {
                this.pending.delay += delay;
            }
            return;
        }

        this.flushPending();

        const subW = maxX - minX + 1;
        const subH = maxY - minY + 1;
        let subData: Uint8Array;

        if (minX === 0 && minY === 0 && subW === width && subH === height) {
            subData = new Uint8Array(rgba);
        } else {
            subData = new Uint8Array(subW * subH * 4);
            for (let row = 0; row < subH; row++) {
                const srcStart = ((minY + row) * width + minX) * 4;
                const dstStart = row * subW * 4;
                subData.set(rgba.subarray(srcStart, srcStart + subW * 4), dstStart);
            }
        }

        this.prevPixels.set(rgba);
        this.pending = {
            subData,
            width: subW,
            height: subH,
            left: minX,
            top: minY,
            delay
        };
    }

    private flushPending(): void {
        if (!this.pending) return;
        this.encoder.addFrame(this.pending.subData, this.pending.width, this.pending.height, {
            delay: this.pending.delay,
            left: this.pending.left,
            top: this.pending.top,
            disposal: GifDisposal.Keep
        });
        this.pending = null;
    }

    public finish(): Buffer {
        this.flushPending();
        this.prevPixels = null;
        return this.encoder.finish();
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.prevPixels = null;
        this.pending = null;
        this.encoder.dispose();
    }
}

let activeFormat: 'webp' | 'gif' = 'webp';
let gifSession: SmartGifSession | null = null;
let webpSession: WebpMuxer | null = null;

parentPort.on('message', (msg) => {
    try {
        if (msg.type === 'init') {
            // Release any leftover encoder state if a prior pooled job aborted mid-render
            gifSession?.dispose();
            gifSession = null;
            webpSession = null;

            const { jobId, width, height, format = 'gif', quality, repeat = 0 } = msg;
            activeFormat = format;
            if (format === 'webp') {
                webpSession = new WebpMuxer(width, height, {
                    quality: quality ?? 92,
                    repeat
                });
            } else {
                gifSession = new SmartGifSession(width, height, quality ?? 3, repeat);
            }
            parentPort!.postMessage({ type: 'ready', jobId });
        } else if (msg.type === 'addFrame') {
            const { jobId, data, width, height, delay } = msg;
            const uint8Data = new Uint8Array(data);
            if (activeFormat === 'webp') {
                if (!webpSession) throw new Error('WebP encoder not initialized');
                webpSession.addFrame(uint8Data, width, height, delay);
            } else {
                if (!gifSession) throw new Error('GIF encoder not initialized');
                gifSession.addFrame(uint8Data, width, height, delay);
            }
            parentPort!.postMessage({ type: 'frameAdded', jobId });
        } else if (msg.type === 'finish') {
            const { jobId } = msg;
            let buffer: Buffer;
            if (activeFormat === 'webp') {
                if (!webpSession) throw new Error('WebP encoder not initialized');
                buffer = webpSession.finish();
                webpSession = null;
            } else {
                if (!gifSession) throw new Error('GIF encoder not initialized');
                buffer = gifSession.finish();
                gifSession = null;
            }
            // Transfer underlying ArrayBuffer back to main thread without copying when unshared
            const outCopy = new Uint8Array(buffer);
            parentPort!.postMessage(
                { type: 'done', jobId, buffer: outCopy.buffer },
                [outCopy.buffer]
            );
            clearAllCache();
        } else if (msg.type === 'dispose') {
            gifSession?.dispose();
            gifSession = null;
            webpSession = null;
            clearAllCache();
        }
    } catch (err: any) {
        gifSession?.dispose();
        gifSession = null;
        webpSession = null;
        clearAllCache();
        parentPort!.postMessage({ type: 'error', jobId: msg?.jobId, error: err?.message ?? String(err) });
    }
});
