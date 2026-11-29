import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { AnimatedAsset, AnimationDecoder, Frame } from 'animafy-assets';

interface ParsedAnmfFrame {
    x: number;
    y: number;
    width: number;
    height: number;
    durationMs: number;
    disposeToBg: boolean;
    noBlend: boolean;
    bitstream: Buffer;
}

/**
 * RFC 9649 compliant Animated WebP demuxer and compositor.
 * Extracts ANMF chunks, reconstructs standalone single-frame WebPs for native Skia libwebp decoding,
 * and composites blend/disposal states across frames.
 */
export class WebpDecoder implements AnimationDecoder {
    public async decode(buffer: Buffer): Promise<AnimatedAsset> {
        if (
            buffer.length < 30 ||
            buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
            buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
        ) {
            throw new Error('Invalid WebP container header');
        }

        let canvasWidth = 0;
        let canvasHeight = 0;
        let loopCount = 0;
        let iccpChunk: Buffer | null = null;
        const anmfFrames: ParsedAnmfFrame[] = [];

        let offset = 12;
        while (offset + 8 <= buffer.length) {
            const fourCC = buffer.subarray(offset, offset + 4).toString('ascii');
            const chunkSize = buffer.readUInt32LE(offset + 4);
            const payloadStart = offset + 8;
            const paddedSize = chunkSize + (chunkSize & 1);

            if (payloadStart + chunkSize > buffer.length) break;

            if (fourCC === 'VP8X' && chunkSize >= 10) {
                canvasWidth = buffer.readUIntLE(payloadStart + 4, 3) + 1;
                canvasHeight = buffer.readUIntLE(payloadStart + 7, 3) + 1;
            } else if (fourCC === 'ICCP') {
                iccpChunk = buffer.subarray(offset, payloadStart + paddedSize);
            } else if (fourCC === 'ANIM' && chunkSize >= 6) {
                loopCount = buffer.readUInt16LE(payloadStart + 4);
            } else if (fourCC === 'ANMF' && chunkSize > 16) {
                const x = buffer.readUIntLE(payloadStart, 3) * 2;
                const y = buffer.readUIntLE(payloadStart + 3, 3) * 2;
                const width = buffer.readUIntLE(payloadStart + 6, 3) + 1;
                const height = buffer.readUIntLE(payloadStart + 9, 3) + 1;
                const rawDuration = buffer.readUIntLE(payloadStart + 12, 3);
                const durationMs = rawDuration > 0 ? rawDuration : 100;
                const flags = buffer[payloadStart + 15];

                anmfFrames.push({
                    x,
                    y,
                    width,
                    height,
                    durationMs,
                    disposeToBg: (flags & 0x01) !== 0,
                    noBlend: (flags & 0x02) !== 0,
                    bitstream: buffer.subarray(payloadStart + 16, payloadStart + chunkSize)
                });
            }

            offset = payloadStart + paddedSize;
        }

        if (canvasWidth <= 0 || canvasHeight <= 0 || anmfFrames.length === 0) {
            throw new Error('WebP buffer does not contain valid VP8X + ANMF animation frames');
        }

        const compCanvas = createCanvas(canvasWidth, canvasHeight);
        const compCtx = compCanvas.getContext('2d');
        compCtx.imageSmoothingEnabled = true;
        compCtx.imageSmoothingQuality = 'high';

        const frames: Frame[] = [];
        let totalDuration = 0;

        for (const anmf of anmfFrames) {
            const singleWebp = this.wrapSingleFrameWebp(anmf.bitstream, anmf.width, anmf.height, iccpChunk);
            const img = await loadImage(singleWebp);

            if (anmf.noBlend) {
                compCtx.clearRect(anmf.x, anmf.y, anmf.width, anmf.height);
            }

            compCtx.drawImage(img, anmf.x, anmf.y, anmf.width, anmf.height);

            const imageData = compCtx.getImageData(0, 0, canvasWidth, canvasHeight);
            frames.push({
                data: new Uint8ClampedArray(imageData.data),
                delay: anmf.durationMs
            });
            totalDuration += anmf.durationMs;

            if (anmf.disposeToBg) {
                compCtx.clearRect(anmf.x, anmf.y, anmf.width, anmf.height);
            }
        }

        return {
            frames,
            duration: totalDuration,
            loopCount,
            width: canvasWidth,
            height: canvasHeight
        };
    }

    private wrapSingleFrameWebp(
        bitstream: Buffer,
        width: number,
        height: number,
        iccpChunk: Buffer | null
    ): Buffer {
        const paddedBitstream = (bitstream.length & 1) === 1
            ? Buffer.concat([bitstream, Buffer.from([0x00])])
            : bitstream;

        const firstFourCC = paddedBitstream.subarray(0, 4).toString('ascii');
        const hasAlphChunk = firstFourCC === 'ALPH';

        // If ALPH chunk or ICCP profile is present, emit an extended VP8X single-frame header
        if (hasAlphChunk || iccpChunk) {
            const vp8x = Buffer.alloc(18);
            vp8x.write('VP8X', 0, 'ascii');
            vp8x.writeUInt32LE(10, 4);
            let flags = 0;
            if (hasAlphChunk || firstFourCC === 'VP8L') flags |= 0x10;
            if (iccpChunk) flags |= 0x20;
            vp8x[8] = flags;
            vp8x.writeUIntLE(width - 1, 12, 3);
            vp8x.writeUIntLE(height - 1, 15, 3);

            const chunks = iccpChunk
                ? [vp8x, iccpChunk, paddedBitstream]
                : [vp8x, paddedBitstream];
            const body = Buffer.concat(chunks);

            const riff = Buffer.alloc(12);
            riff.write('RIFF', 0, 'ascii');
            riff.writeUInt32LE(4 + body.length, 4);
            riff.write('WEBP', 8, 'ascii');

            return Buffer.concat([riff, body]);
        }

        const riff = Buffer.alloc(12);
        riff.write('RIFF', 0, 'ascii');
        riff.writeUInt32LE(4 + paddedBitstream.length, 4);
        riff.write('WEBP', 8, 'ascii');
        return Buffer.concat([riff, paddedBitstream]);
    }
}
