import { GifReader } from 'omggif';
import type { AnimatedAsset, Frame, GifDecoder } from 'animafy-assets';

export class OmggifDecoder implements GifDecoder {
    public decode(buffer: Buffer): AnimatedAsset {
        const uint8Array = new Uint8Array(buffer);
        const reader = new GifReader(uint8Array);
        const width = reader.width;
        const height = reader.height;
        const frames: Frame[] = [];
        let duration = 0;

        const canvasPixels = new Uint8ClampedArray(width * height * 4);

        for (let i = 0; i < reader.numFrames(); i++) {
            const frameInfo = reader.frameInfo(i);

            // omggif provides delay in hundredths of a second (centiseconds).
            // A missing or <= 1cs delay is treated as 100ms in browsers, otherwise exact ms.
            const delay = frameInfo.delay > 1 ? frameInfo.delay * 10 : 100;
            duration += delay;

            // Disposal 3 = restore to state immediately before rendering this frame
            const prevSnapshot = frameInfo.disposal === 3
                ? new Uint8ClampedArray(canvasPixels)
                : null;

            reader.decodeAndBlitFrameRGBA(i, canvasPixels);

            frames.push({
                data: new Uint8ClampedArray(canvasPixels),
                delay
            });

            if (frameInfo.disposal === 2) {
                // Disposal 2 = clear frame sub-rectangle to transparent background
                const fx = Math.max(0, frameInfo.x);
                const fy = Math.max(0, frameInfo.y);
                const fw = Math.min(width - fx, frameInfo.width);
                const fh = Math.min(height - fy, frameInfo.height);

                for (let row = fy; row < fy + fh; row++) {
                    const rowOffset = (row * width + fx) * 4;
                    canvasPixels.fill(0, rowOffset, rowOffset + fw * 4);
                }
            } else if (frameInfo.disposal === 3 && prevSnapshot) {
                canvasPixels.set(prevSnapshot);
            }
        }

        return {
            frames,
            duration,
            loopCount: reader.loopCount() ?? 0,
            width,
            height
        };
    }
}
