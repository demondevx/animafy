import { describe, it, expect } from 'vitest';
import { createCanvas, GifDisposal, GifEncoder } from '@napi-rs/canvas';
import { createAnimafy, WebpMuxer, WebpDecoder, OmggifDecoder } from 'animafy';
import { AssetManager } from 'animafy-assets';

describe('Phase 1: Visual Quality Core & Animated WebP Engine', () => {
    it('encodes lossless Animated WebP with temporal deduplication and dirty-rect sub-frames and round-trips pixel-accurately', async () => {
        const muxer = new WebpMuxer(120, 80, { quality: 100, repeat: 0 });

        // Frame 0: Dark blue background
        const f0 = createCanvas(120, 80);
        const ctx0 = f0.getContext('2d');
        ctx0.fillStyle = '#101828';
        ctx0.fillRect(0, 0, 120, 80);
        const d0 = ctx0.getImageData(0, 0, 120, 80).data;

        // Frame 1: Identical to Frame 0 -> should merge duration into Frame 0!
        muxer.addFrame(d0, 120, 80, 50);
        muxer.addFrame(d0, 120, 80, 50);

        // Frame 2: Small glowing square at (40, 20, 20, 20) -> dirty-rect sub-frame!
        const f2 = createCanvas(120, 80);
        const ctx2 = f2.getContext('2d');
        ctx2.fillStyle = '#101828';
        ctx2.fillRect(0, 0, 120, 80);
        ctx2.fillStyle = '#FF3366';
        ctx2.fillRect(40, 20, 20, 20);
        const d2 = ctx2.getImageData(0, 0, 120, 80).data;
        muxer.addFrame(d2, 120, 80, 80);

        const webpBuf = muxer.finish();
        expect(AssetManager.isAnimatedWebpBuffer(webpBuf)).toBe(true);

        const decoder = new WebpDecoder();
        const decoded = await decoder.decode(webpBuf);

        expect(decoded.width).toBe(120);
        expect(decoded.height).toBe(80);
        // Temporal deduplication merged the first two 50ms identical frames into one 100ms frame!
        expect(decoded.frames.length).toBe(2);
        expect(decoded.frames[0].delay).toBe(100);
        expect(decoded.frames[1].delay).toBe(80);
        expect(decoded.duration).toBe(180);

        // Verify pixel accuracy at center of modified dirty rect (50, 30) on Frame 1 (second decoded frame)
        const pxIdx = (30 * 120 + 50) * 4;
        expect(decoded.frames[1].data[pxIdx]).toBe(0xff);
        expect(decoded.frames[1].data[pxIdx + 1]).toBe(0x33);
        expect(decoded.frames[1].data[pxIdx + 2]).toBe(0x66);
        expect(decoded.frames[1].data[pxIdx + 3]).toBe(0xff);
    });

    it('clears transparent regions on GIF disposal mode 2 without ghosting trails', () => {
        const encoder = new GifEncoder(40, 40, { repeat: 0, quality: 1 });

        // Frame 0: red dot on left (5, 5, 10, 10) on transparent canvas, disposal = Background
        const f0 = new Uint8Array(40 * 40 * 4);
        for (let y = 5; y < 15; y++) {
            for (let x = 5; x < 15; x++) {
                const i = (y * 40 + x) * 4;
                f0[i] = 255; f0[i + 3] = 255;
            }
        }
        encoder.addFrame(f0, 40, 40, { delay: 50, disposal: GifDisposal.Background, transparent: 0 });

        // Frame 1: green dot on right (25, 25, 10, 10) on transparent canvas
        const f1 = new Uint8Array(40 * 40 * 4);
        for (let y = 25; y < 35; y++) {
            for (let x = 25; x < 35; x++) {
                const i = (y * 40 + x) * 4;
                f1[i + 1] = 255; f1[i + 3] = 255;
            }
        }
        encoder.addFrame(f1, 40, 40, { delay: 50, disposal: GifDisposal.Background, transparent: 0 });

        const gifBuf = encoder.finish();
        const decoder = new OmggifDecoder();
        const decoded = decoder.decode(gifBuf);

        expect(decoded.frames.length).toBe(2);
        // On frame 1, pixel (10, 10) from frame 0 MUST be cleared to alpha 0 (no ghosting!)
        const oldDotAlpha = decoded.frames[1].data[(10 * 40 + 10) * 4 + 3];
        expect(oldDotAlpha).toBe(0);
    });

    it('renders full 1x resolution Animated WebP via AnimafyClient and ingests Animated WebP avatars', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });

        // Build a 2-frame animated WebP avatar buffer in memory
        const avatarMux = new WebpMuxer(64, 64, { quality: 95 });
        for (const color of ['#3B82F6', '#EC4899']) {
            const c = createCanvas(64, 64);
            const ctx = c.getContext('2d');
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, 64, 64);
            avatarMux.addFrame(ctx.getImageData(0, 0, 64, 64).data, 64, 64, 100);
        }
        const avatarWebp = avatarMux.finish();

        const outWebp = await animafy.canvas()
            .setSize(400, 200)
            .setBackground('#0D0D12')
            .drawGradient('linear', 0, 0, 400, 200, [
                { offset: 0, color: '#0D0D12' },
                { offset: 1, color: '#1E1B4B' }
            ], 45)
            .drawAvatar(avatarWebp, 80, 100, 40)
            .drawText('TrueColor WebP!', 150, 110, 28)
            .exportWebP({ fps: 20, quality: 92 });

        expect(AssetManager.isAnimatedWebpBuffer(outWebp)).toBe(true);

        const decodedOut = await new WebpDecoder().decode(outWebp);
        // Full 1x resolution preserved (no 0.5x blurry downscale!)
        expect(decodedOut.width).toBe(400);
        expect(decodedOut.height).toBe(200);
        expect(decodedOut.frames.length).toBeGreaterThanOrEqual(2);
    });

    it('exports smart deduplicated GIFs and Animated WebP timelines', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });

        // Static card exported as GIF should deduplicate identical frames into 1 crisp frame!
        const gifBuf = await animafy.canvas()
            .setSize(300, 150)
            .setBackground('#111827')
            .drawText('Crisp GIF', 40, 80, 28)
            .exportGIF({ fps: 20, duration: 500 });

        expect(AssetManager.isGifBuffer(gifBuf)).toBe(true);
        const decodedGif = new OmggifDecoder().decode(gifBuf);
        expect(decodedGif.width).toBe(300);
        expect(decodedGif.height).toBe(150);
        expect(decodedGif.frames.length).toBe(1);
        expect(decodedGif.duration).toBe(500);

        // Timeline exported as Animated WebP by default
        const tlWebp = await animafy.timeline()
            .setSize(320, 160)
            .setFPS(20)
            .addFrame(c => c.setBackground('#0F172A').drawRect(20, 20, 100, 100, '#38BDF8', 12), 200)
            .transition('fade', 200)
            .addFrame(c => c.setBackground('#1E1B4B').drawRect(180, 20, 100, 100, '#F472B6', 12), 200)
            .export();

        expect(AssetManager.isAnimatedWebpBuffer(tlWebp)).toBe(true);
        const decodedTl = await new WebpDecoder().decode(tlWebp);
        expect(decodedTl.width).toBe(320);
        expect(decodedTl.height).toBe(160);
        expect(decodedTl.frames.length).toBeGreaterThan(3);
    });
});
