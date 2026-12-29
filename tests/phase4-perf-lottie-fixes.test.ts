import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas, loadImage, GifEncoder, LottieAnimation } from '@napi-rs/canvas';
import {
    createAnimafy,
    AnimafyClient,
    AnimationRenderer,
    WebpMuxer,
    WebpDecoder,
    OmggifDecoder,
    extractStraightRgbaFrame,
    clearAllCache,
    clearSkiaCache
} from 'animafy';
import { GifWorkerPool } from 'animafy-core';
import { AssetManager } from 'animafy-assets';

const clients: AnimafyClient[] = [];
const tempDirs: string[] = [];

function createTestClient(): AnimafyClient {
    const client = createAnimafy({ workerPoolSize: 2, checkUpdates: false });
    clients.push(client);
    return client;
}

function makeSampleLottie(r = 0.22, g = 0.74, b = 0.97) {
    return {
        v: '5.7.4',
        fr: 30,
        ip: 0,
        op: 30,
        w: 100,
        h: 100,
        nm: 'VectorBadge',
        ddd: 0,
        assets: [],
        layers: [
            {
                ddd: 0,
                ind: 1,
                ty: 4,
                nm: 'CircleLayer',
                sr: 1,
                ks: {
                    o: { a: 0, k: 100 },
                    r: { a: 0, k: 0 },
                    p: { a: 0, k: [50, 50, 0] },
                    a: { a: 0, k: [0, 0, 0] },
                    s: {
                        a: 1,
                        k: [
                            { t: 0, s: [60, 60, 100], e: [100, 100, 100] },
                            { t: 30, s: [100, 100, 100] }
                        ]
                    }
                },
                ao: 0,
                shapes: [
                    {
                        ty: 'gr',
                        it: [
                            { ty: 'el', d: 1, s: { a: 0, k: [70, 70] }, p: { a: 0, k: [0, 0] } },
                            { ty: 'fl', c: { a: 0, k: [r, g, b, 1] }, o: { a: 0, k: 100 }, r: 1, bm: 0 },
                            {
                                ty: 'tr',
                                p: { a: 0, k: [0, 0] },
                                a: { a: 0, k: [0, 0] },
                                s: { a: 0, k: [100, 100] },
                                r: { a: 0, k: 0 },
                                o: { a: 0, k: 100 },
                                sk: { a: 0, k: 0 },
                                sa: { a: 0, k: 0 }
                            }
                        ],
                        nm: 'CircleGroup',
                        bm: 0
                    }
                ],
                ip: 0,
                op: 30,
                st: 0,
                bm: 0
            }
        ]
    };
}

function makeAvatarBuffer(color1: string, color2: string): Buffer {
    const c = createCanvas(128, 128);
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, color1);
    grad.addColorStop(1, color2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return c.encodeSync('png');
}

afterEach(async () => {
    while (clients.length > 0) {
        await clients.pop()!.destroy();
    }
    while (tempDirs.length > 0) {
        rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
});

describe('Phase 4: Performance, Memory Cleanup, Lottie & Bug Fixes', () => {
    it('unpremultiplies semi-transparent pixels accurately via extractStraightRgbaFrame across WebpMuxer and GifEncoder', async () => {
        const c = createCanvas(40, 40);
        const ctx = c.getContext('2d');
        // Fill semi-transparent pure orange-red: R=255, G=128, B=0, A~128
        ctx.fillStyle = 'rgba(255, 128, 0, 0.5)';
        ctx.fillRect(0, 0, 40, 40);

        const rawPremul = c.data();
        const { data: straight, buffer } = extractStraightRgbaFrame(c);
        expect(buffer).toBe(straight.buffer);

        const centerIdx = (20 * 40 + 20) * 4;
        // Premultiplied canvas.data() has R ~ 128, while straight RGBA restores R near 255
        expect(rawPremul[centerIdx]).toBeLessThan(140);
        expect(straight[centerIdx]).toBeGreaterThanOrEqual(250);
        expect(straight[centerIdx + 1]).toBeGreaterThanOrEqual(120);
        expect(straight[centerIdx + 1]).toBeLessThanOrEqual(136);
        expect(straight[centerIdx + 3]).toBeGreaterThan(120);
        expect(straight[centerIdx + 3]).toBeLessThan(136);

        // Round-trip through lossless WebpMuxer (2 frames so it emits ANIM WebP)
        const c2 = createCanvas(40, 40);
        const ctx2 = c2.getContext('2d');
        ctx2.fillStyle = 'rgba(0, 200, 255, 0.5)';
        ctx2.fillRect(0, 0, 40, 40);
        const straight2 = extractStraightRgbaFrame(c2).data;

        const muxer = new WebpMuxer(40, 40, { quality: 100 });
        muxer.addFrame(straight, 40, 40, 60);
        muxer.addFrame(straight2, 40, 40, 60);
        const webpBuf = muxer.finish();

        const decoded = await new WebpDecoder().decode(webpBuf);
        expect(decoded.frames[0].data[centerIdx]).toBeGreaterThanOrEqual(248);
        expect(decoded.frames[0].data[centerIdx + 3]).toBeGreaterThan(120);
        expect(decoded.frames[0].data[centerIdx + 3]).toBeLessThan(136);

        // Round-trip through GifEncoder without double-premultiplication darkening
        const gif = new GifEncoder(40, 40, { quality: 1 });
        gif.addFrame(straight, 40, 40, { delay: 60 });
        const gifBuf = gif.finish();
        const decodedGif = new OmggifDecoder().decode(gifBuf);
        expect(decodedGif.frames[0].data[centerIdx]).toBeGreaterThan(220);
    });

    it('uses ctx.drawCanvas for SkPicture canvas compositing in AnimationRenderer', async () => {
        const animafy = createTestClient();
        const canvas = createCanvas(180, 100);
        const ctx = canvas.getContext('2d');
        const drawCanvasSpy = vi.spyOn(ctx, 'drawCanvas');

        const builder = animafy.canvas()
            .setSize(180, 100)
            .setBackground('#0B0F19')
            .drawRect(10, 10, 160, 80, '#1E293B')
            .drawGlassRect(20, 20, 140, 60, { blur: 8 })
            .drawLottie(makeSampleLottie(), 20, 20, 48, 48, { opacity: 0.8 });

        const pool = new GifWorkerPool({ size: 1 });
        try {
            const renderer = new AnimationRenderer(canvas, animafy.cache, pool);
            await renderer.loadAssets(builder.getOperations());
            await renderer.renderAnimated(builder.getOperations(), builder.getBackgroundColor(), {
                fps: 10,
                duration: 200,
                format: 'webp'
            });

            // staticBaseCanvas, glassBackdropCanvas, and lottieOffscreenCanvas all route through ctx.drawCanvas
            expect(drawCanvasSpy).toHaveBeenCalled();
            expect(drawCanvasSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
        } finally {
            drawCanvasSpy.mockRestore();
            await pool.destroy();
        }
    });

    it('clears Skia and worker caches via clearAllCache, clearSkiaCache, GifWorker lifecycle, and animafy.destroy()', async () => {
        clearAllCache();
        clearSkiaCache();

        const animafy = createTestClient();
        await animafy.cache.resolve(makeAvatarBuffer('#3B82F6', '#8B5CF6'));
        animafy.clearCache();

        // Exercise GifWorkerPool init/addFrame/finish + catch + re-init disposal
        const pool = new GifWorkerPool({ size: 1 });
        try {
            // 1. Trigger catch path in GifWorker by finishing with 0 frames
            const badSession = await pool.acquire(32, 32, false, { format: 'gif', quality: 5 });
            await expect(badSession.finish()).rejects.toThrow();
            pool.release(badSession);

            // 2. Subsequent job on the same worker must cleanly dispose & succeed
            const okSession = await pool.acquire(32, 32, false, { format: 'gif', quality: 5 });
            const frame = new Uint8Array(32 * 32 * 4);
            frame.fill(255);
            await okSession.addFrame(frame.buffer.slice(0), 32, 32, 50, true);
            const gifBuf = await okSession.finish();
            pool.release(okSession);
            expect(AssetManager.isGifBuffer(gifBuf)).toBe(true);
        } finally {
            await pool.destroy();
        }

        await animafy.destroy();
    });

    it('loads Lottie from file path and { resourcePath }, renders directly, and falls back cleanly on PDF/SVG', async () => {
        const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'animafy-lottie-'));
        tempDirs.push(tmpDir);
        const lottiePath = path.join(tmpDir, 'badge.json');
        const lottieObj = makeSampleLottie(0.95, 0.25, 0.45);
        writeFileSync(lottiePath, JSON.stringify(lottieObj), 'utf8');

        // Direct @napi-rs/canvas LottieAnimation API
        const fromFile = LottieAnimation.loadFromFile(lottiePath);
        const fromData = LottieAnimation.loadFromData(JSON.stringify(lottieObj), { resourcePath: tmpDir });
        expect(fromFile.width).toBe(100);
        expect(fromData.height).toBe(100);

        const directCanvas = createCanvas(120, 120);
        const dctx = directCanvas.getContext('2d');
        fromFile.seek(0.9);
        fromFile.render(dctx, { x: 10, y: 10, width: 100, height: 100 });
        const center = dctx.getImageData(60, 60, 1, 1).data;
        expect(center[0]).toBeGreaterThan(180);

        // CanvasBuilder.drawLottie with file path + resourcePath, plus PDF and SVG vector targets
        const animafy = createTestClient();
        const builder = animafy.canvas()
            .setSize(240, 140)
            .setBackground('#0B0F19')
            .drawGlassRect(12, 12, 216, 116, { blur: 12, highlight: true, radius: 14 })
            .drawLottie(lottiePath, 20, 20, 100, 100, { staticProgress: 0.9, opacity: 0.9 })
            .drawLottie(lottiePath, 130, 20, 90, 90, { resourcePath: tmpDir, staticProgress: 0.9 });

        const png = await builder.exportPNG();
        const pngImg = await loadImage(png);
        expect(pngImg.width).toBe(240);

        const pdf = await builder.exportPDF({ title: 'Lottie Vector PDF' });
        expect(pdf.toString('latin1').startsWith('%PDF-')).toBe(true);

        const svg = await builder.exportSVG();
        const svgStr = svg.toString('utf8');
        expect(svgStr).toContain('<svg');
        expect(svgStr).toContain('</svg>');
    });

    it('emits standard single-frame non-ANIM WebP when WebpMuxer has 1 frame or deduplicates to 1 frame', async () => {
        const makeSolidRgba = (w: number, h: number, r: number, g: number, b: number, a: number) => {
            const buf = new Uint8Array(w * h * 4);
            for (let i = 0; i < buf.length; i += 4) {
                buf[i] = r;
                buf[i + 1] = g;
                buf[i + 2] = b;
                buf[i + 3] = a;
            }
            return buf;
        };

        // Single opaque frame
        const mux1 = new WebpMuxer(48, 32, { quality: 100 });
        mux1.addFrame(makeSolidRgba(48, 32, 34, 197, 94, 255), 48, 32, 100);
        const singleWebp = mux1.finish();

        expect(AssetManager.isAnimatedWebpBuffer(singleWebp)).toBe(false);
        expect(singleWebp.includes('ANIM')).toBe(false);
        expect(singleWebp.includes('ANMF')).toBe(false);
        const img1 = await loadImage(singleWebp);
        expect(img1.width).toBe(48);
        expect(img1.height).toBe(32);

        // Multiple identical semi-transparent frames deduplicated down to 1 frame
        const mux2 = new WebpMuxer(48, 32, { quality: 92 });
        const semi = makeSolidRgba(48, 32, 56, 189, 248, 180);
        mux2.addFrame(semi, 48, 32, 50);
        mux2.addFrame(semi, 48, 32, 50);
        mux2.addFrame(semi, 48, 32, 50);
        const dedupWebp = mux2.finish();

        expect(AssetManager.isAnimatedWebpBuffer(dedupWebp)).toBe(false);
        expect(dedupWebp.includes('ANIM')).toBe(false);
        expect(dedupWebp.includes('ANMF')).toBe(false);
        const img2 = await loadImage(dedupWebp);
        expect(img2.width).toBe(48);
        expect(img2.height).toBe(32);
    });

    it('forwards checkUpdates option cleanly in createAnimafy()', async () => {
        const prevVitest = process.env.VITEST;
        const prevNodeEnv = process.env.NODE_ENV;
        const prevFetch = globalThis.fetch;

        const created: AnimafyClient[] = [];
        try {
            delete process.env.VITEST;
            process.env.NODE_ENV = 'production';

            const fetchSpy = vi.fn(async () => ({
                ok: true,
                json: async () => ({ version: '3.1.0' })
            })) as unknown as typeof fetch;
            globalThis.fetch = fetchSpy;

            vi.resetModules();
            const mod1 = await import('animafy');
            const disabledClient = mod1.createAnimafy({ workerPoolSize: 1, checkUpdates: false });
            created.push(disabledClient);

            await new Promise((resolve) => setTimeout(resolve, 90));
            expect(fetchSpy).not.toHaveBeenCalled();

            vi.resetModules();
            const mod2 = await import('animafy');
            const enabledClient = mod2.createAnimafy({ workerPoolSize: 1, checkUpdates: true });
            created.push(enabledClient);

            await new Promise((resolve) => setTimeout(resolve, 100));
            expect(fetchSpy).toHaveBeenCalledTimes(1);
        } finally {
            for (const c of created) {
                await c.destroy();
            }
            globalThis.fetch = prevFetch;
            if (prevVitest === undefined) delete process.env.VITEST;
            else process.env.VITEST = prevVitest;
            if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
            else process.env.NODE_ENV = prevNodeEnv;
        }
    });

    it('renders all 6 studio templates with colorSpace="display-p3" cleanly', async () => {
        const animafy = createTestClient();
        const avatar = makeAvatarBuffer('#6366F1', '#EC4899');

        const rankPng = await animafy.rankCard({
            username: 'demondev_',
            avatarUrl: avatar,
            level: 42,
            xp: 8800,
            maxXp: 10000,
            rank: 1,
            colorSpace: 'display-p3'
        });
        expect((await loadImage(rankPng)).width).toBe(934);

        const welcomePng = await animafy.welcomeCard({
            username: 'demondev_',
            avatarUrl: avatar,
            serverName: 'Animafy Studio',
            memberCount: 512,
            colorSpace: 'display-p3'
        });
        expect((await loadImage(welcomePng)).width).toBe(1024);

        const profilePng = await animafy.profileCard({
            username: 'demondev_',
            avatarUrl: avatar,
            role: 'Maintainer',
            bio: 'Display-P3 wide color gamut studio template verification.',
            stats: [{ label: 'Commits', value: '420' }],
            colorSpace: 'display-p3'
        });
        expect((await loadImage(profilePng)).width).toBe(840);

        const leaderboardPng = await animafy.leaderboardCard({
            title: 'Top Contributors',
            entries: [
                { username: 'demondev_', avatarUrl: avatar, score: '9,900 XP', progress: 0.9 },
                { username: 'contributor', avatarUrl: avatar, score: '7,400 XP', progress: 0.7 }
            ],
            colorSpace: 'display-p3'
        });
        expect((await loadImage(leaderboardPng)).width).toBe(760);

        const levelUpPng = await animafy.levelUpCard({
            username: 'demondev_',
            avatarUrl: avatar,
            oldLevel: 41,
            newLevel: 42,
            rewardText: 'Unlocked P3 Badge',
            colorSpace: 'display-p3'
        });
        expect((await loadImage(levelUpPng)).width).toBe(680);

        const spotifyPng = await animafy.spotifyCard({
            title: 'Nightcall',
            artist: 'Kavinsky',
            album: 'OutRun',
            albumArtUrl: avatar,
            elapsedMs: 90_000,
            durationMs: 258_000,
            colorSpace: 'display-p3'
        });
        expect((await loadImage(spotifyPng)).width).toBe(760);
    });
});
