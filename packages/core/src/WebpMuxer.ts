import { createCanvas, ImageData } from '@napi-rs/canvas';
import type { Canvas, SKRSContext2D } from '@napi-rs/canvas';

export interface WebpMuxerOptions {
    /**
     * WebP encoding quality from 1 to 100.
     * 90-95 produces crisp 24-bit TrueColor + 8-bit alpha with compact file sizes.
     * 100 produces bit-exact lossless VP8L frames.
     * @default 92
     */
    quality?: number;
    /**
     * Loop count (0 = infinite loop).
     * @default 0
     */
    repeat?: number;
}

interface EncodedAnmfEntry {
    x: number;
    y: number;
    width: number;
    height: number;
    durationMs: number;
    bitstream: Buffer;
}

/**
 * Studio-grade RFC 9649 Animated WebP Encoder & Muxer.
 * Leverages Skia's native libwebp frame encoder with temporal deduplication,
 * macroblock-aligned dirty-rectangle sub-framing, and global ICCP deduplication.
 */
export class WebpMuxer {
    private readonly width: number;
    private readonly height: number;
    private readonly quality: number;
    private readonly repeat: number;

    private readonly workCanvas: Canvas;
    private readonly workCtx: SKRSContext2D;
    private prevPixels: Uint8Array | null = null;
    private iccpChunk: Buffer | null = null;
    private hasAlpha = false;
    private readonly frames: EncodedAnmfEntry[] = [];

    constructor(width: number, height: number, options?: WebpMuxerOptions) {
        this.width = Math.max(1, Math.floor(width));
        this.height = Math.max(1, Math.floor(height));
        this.quality = Math.max(1, Math.min(100, options?.quality ?? 92));
        this.repeat = Math.max(0, Math.min(65535, options?.repeat ?? 0));

        this.workCanvas = createCanvas(this.width, this.height);
        this.workCtx = this.workCanvas.getContext('2d');
    }

    public addFrame(
        rgbaData: Uint8Array | Uint8ClampedArray,
        width: number,
        height: number,
        delayMs: number
    ): void {
        const clampedDelay = Math.max(10, Math.min(0xFFFFFF, Math.round(delayMs)));

        // Frame 0 always encodes the full canvas
        if (!this.prevPixels || this.frames.length === 0) {
            this.encodeRegion(rgbaData, width, height, 0, 0, width, height, clampedDelay, true);
            this.prevPixels = new Uint8Array(rgbaData);
            return;
        }

        const bounds = this.findDirtyBounds(this.prevPixels, rgbaData, width, height);

        // Temporal deduplication: if zero pixels changed, extend the previous frame's duration
        if (!bounds) {
            const last = this.frames[this.frames.length - 1];
            last.durationMs = Math.min(0xFFFFFF, last.durationMs + clampedDelay);
            return;
        }

        const dirtyArea = bounds.w * bounds.h;
        const fullArea = width * height;

        // If >65% of the canvas changed (e.g. full-screen camera transition), encode full frame
        if (dirtyArea > fullArea * 0.65) {
            this.encodeRegion(rgbaData, width, height, 0, 0, width, height, clampedDelay, false);
        } else {
            this.encodeRegion(
                rgbaData,
                width,
                height,
                bounds.x,
                bounds.y,
                bounds.w,
                bounds.h,
                clampedDelay,
                false
            );
        }

        this.prevPixels.set(rgbaData);
    }

    private findDirtyBounds(
        prev: Uint8Array,
        curr: Uint8Array | Uint8ClampedArray,
        width: number,
        height: number
    ): { x: number; y: number; w: number; h: number } | null {
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < height; y++) {
            const rowOffset = y * width * 4;
            for (let x = 0; x < width; x++) {
                const i = rowOffset + x * 4;
                if (
                    prev[i] !== curr[i] ||
                    prev[i + 1] !== curr[i + 1] ||
                    prev[i + 2] !== curr[i + 2] ||
                    prev[i + 3] !== curr[i + 3]
                ) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        if (maxX < minX || maxY < minY) {
            return null;
        }

        // Pad to 16px macroblock boundaries (always even for ANMF x/2, y/2) to avoid lossy DCT edge seams
        const alignedX = Math.max(0, (minX - 4) & ~15);
        const alignedY = Math.max(0, (minY - 4) & ~15);
        const alignedMaxX = Math.min(width, (maxX + 20) & ~15);
        const alignedMaxY = Math.min(height, (maxY + 20) & ~15);

        const w = Math.max(Math.min(2, width - alignedX), alignedMaxX - alignedX);
        const h = Math.max(Math.min(2, height - alignedY), alignedMaxY - alignedY);

        return { x: alignedX, y: alignedY, w, h };
    }

    private encodeRegion(
        fullRgba: Uint8Array | Uint8ClampedArray,
        fullWidth: number,
        fullHeight: number,
        rx: number,
        ry: number,
        rw: number,
        rh: number,
        durationMs: number,
        captureIccp: boolean
    ): void {
        if (this.workCanvas.width !== rw || this.workCanvas.height !== rh) {
            this.workCanvas.width = rw;
            this.workCanvas.height = rh;
        }

        let subClamped: Uint8ClampedArray;
        if (rx === 0 && ry === 0 && rw === fullWidth && rh === fullHeight) {
            subClamped = fullRgba instanceof Uint8ClampedArray
                ? fullRgba
                : new Uint8ClampedArray(fullRgba.buffer, fullRgba.byteOffset, fullRgba.byteLength);
        } else {
            subClamped = new Uint8ClampedArray(rw * rh * 4);
            for (let row = 0; row < rh; row++) {
                const srcStart = ((ry + row) * fullWidth + rx) * 4;
                const dstStart = row * rw * 4;
                subClamped.set(fullRgba.subarray(srcStart, srcStart + rw * 4), dstStart);
            }
        }

        // Check if any pixel in this region is non-opaque
        if (!this.hasAlpha) {
            for (let i = 3; i < subClamped.length; i += 4) {
                if (subClamped[i] < 255) {
                    this.hasAlpha = true;
                    break;
                }
            }
        }

        const imgData = new ImageData(subClamped, rw, rh);
        this.workCtx.putImageData(imgData, 0, 0);

        const singleWebp = this.workCanvas.encodeSync('webp', this.quality);
        const bitstreamParts: Buffer[] = [];

        let offset = 12;
        while (offset + 8 <= singleWebp.length) {
            const tag = singleWebp.subarray(offset, offset + 4).toString('ascii');
            const sz = singleWebp.readUInt32LE(offset + 4);
            const paddedTotal = 8 + sz + (sz & 1);

            if (captureIccp && tag === 'ICCP' && !this.iccpChunk) {
                const iccpBuf = Buffer.alloc(paddedTotal);
                singleWebp.copy(iccpBuf, 0, offset, Math.min(singleWebp.length, offset + 8 + sz));
                this.iccpChunk = iccpBuf;
            } else if (tag === 'ALPH' || tag === 'VP8 ' || tag === 'VP8L') {
                if (tag === 'ALPH' || tag === 'VP8L') {
                    this.hasAlpha = true;
                }
                const chunkBuf = Buffer.alloc(paddedTotal);
                singleWebp.copy(chunkBuf, 0, offset, Math.min(singleWebp.length, offset + 8 + sz));
                bitstreamParts.push(chunkBuf);
            }

            offset += paddedTotal;
        }

        this.frames.push({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            durationMs,
            bitstream: Buffer.concat(bitstreamParts)
        });
    }

    public finish(): Buffer {
        if (this.frames.length === 0) {
            throw new Error('Cannot finish Animated WebP with 0 frames');
        }

        const iccp = this.iccpChunk
            ? ((this.iccpChunk.length & 1) === 1
                ? Buffer.concat([this.iccpChunk, Buffer.from([0x00])])
                : this.iccpChunk)
            : null;
        const hasAlpha = this.hasAlpha;

        if (this.frames.length === 1) {
            const frame = this.frames[0];
            const bitstream = (frame.bitstream.length & 1) === 1
                ? Buffer.concat([frame.bitstream, Buffer.from([0x00])])
                : frame.bitstream;
            const startsWithAlph = bitstream.length >= 4
                && bitstream.subarray(0, 4).toString('ascii') === 'ALPH';

            const chunks: Buffer[] = [];
            if (startsWithAlph || iccp) {
                const vp8x = Buffer.alloc(18);
                vp8x.write('VP8X', 0, 'ascii');
                vp8x.writeUInt32LE(10, 4);
                let flags = 0;
                if (hasAlpha || startsWithAlph) flags |= 0x10;
                if (iccp) flags |= 0x20;
                vp8x[8] = flags;
                vp8x.writeUIntLE(this.width - 1, 12, 3);
                vp8x.writeUIntLE(this.height - 1, 15, 3);
                chunks.push(vp8x);

                if (iccp) {
                    chunks.push(iccp);
                }
            }

            chunks.push(bitstream);

            const body = Buffer.concat(chunks);
            const riff = Buffer.alloc(12);
            riff.write('RIFF', 0, 'ascii');
            riff.writeUInt32LE(4 + body.length, 4);
            riff.write('WEBP', 8, 'ascii');

            this.prevPixels = null;
            this.frames.length = 0;
            this.iccpChunk = null;
            this.hasAlpha = false;

            return Buffer.concat([riff, body]);
        }

        const chunks: Buffer[] = [];

        // 1. VP8X extended header chunk (18 bytes)
        const vp8x = Buffer.alloc(18);
        vp8x.write('VP8X', 0, 'ascii');
        vp8x.writeUInt32LE(10, 4);
        let flags = 0x02; // Animation flag
        if (hasAlpha) flags |= 0x10;
        if (iccp) flags |= 0x20;
        vp8x[8] = flags;
        vp8x.writeUIntLE(this.width - 1, 12, 3);
        vp8x.writeUIntLE(this.height - 1, 15, 3);
        chunks.push(vp8x);

        // 2. Global deduplicated ICCP color profile chunk (if present)
        if (iccp) {
            chunks.push(iccp);
        }

        // 3. ANIM global animation parameters chunk (14 bytes)
        const anim = Buffer.alloc(14);
        anim.write('ANIM', 0, 'ascii');
        anim.writeUInt32LE(6, 4);
        // Bytes 8..11 = BGRA background [0, 0, 0, 0]
        anim.writeUInt16LE(this.repeat, 12);
        chunks.push(anim);

        // 4. ANMF frame chunks
        for (const frame of this.frames) {
            const anmfHeader = Buffer.alloc(24);
            anmfHeader.write('ANMF', 0, 'ascii');
            anmfHeader.writeUInt32LE(16 + frame.bitstream.length, 4);
            anmfHeader.writeUIntLE(Math.floor(frame.x / 2), 8, 3);
            anmfHeader.writeUIntLE(Math.floor(frame.y / 2), 11, 3);
            anmfHeader.writeUIntLE(frame.width - 1, 14, 3);
            anmfHeader.writeUIntLE(frame.height - 1, 17, 3);
            anmfHeader.writeUIntLE(frame.durationMs, 20, 3);
            // Flag 0x02 = WEBP_MUX_NO_BLEND (direct pixel overwrite of dirty rect), 0x00 = DISPOSE_NONE
            anmfHeader[23] = 0x02;

            chunks.push(anmfHeader, frame.bitstream);
        }

        const body = Buffer.concat(chunks);
        const riff = Buffer.alloc(12);
        riff.write('RIFF', 0, 'ascii');
        riff.writeUInt32LE(4 + body.length, 4);
        riff.write('WEBP', 8, 'ascii');

        this.prevPixels = null;
        this.frames.length = 0;
        this.iccpChunk = null;
        this.hasAlpha = false;

        return Buffer.concat([riff, body]);
    }
}
