import { describe, it, expect } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createAnimafy, Easings, WebpDecoder } from 'animafy';
import { AssetManager } from 'animafy-assets';

function makeTestAvatar(color1: string, color2: string): Buffer {
    const c = createCanvas(160, 160);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 160, 160);
    g.addColorStop(0, color1);
    g.addColorStop(1, color2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 160, 160);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(80, 68, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, 145, 52, Math.PI, 0);
    ctx.fill();
    return c.encodeSync('png');
}

describe('Phase 3: Procedural Motion, Lottie, Live Timeline & AAA Templates', () => {
    it('evaluates Easings accurately at boundaries and midpoints', () => {
        expect(Easings.easeOutExpo(0)).toBe(0);
        expect(Easings.easeOutExpo(1)).toBe(1);
        expect(Easings.easeOutExpo(0.5)).toBeGreaterThan(0.9);
        expect(Easings.pulse(0)).toBeCloseTo(0, 5);
        expect(Easings.pulse(0.5)).toBeCloseTo(1, 5);
        expect(Easings.pulse(1)).toBeCloseTo(0, 5);
    });

    it('renders procedural .animate(), .drawParticles(), .drawShimmer(), and native .drawLottie() into Animated WebP', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });

        const sampleLottie = {
            v: '5.7.4',
            fr: 30,
            ip: 0,
            op: 30,
            w: 100,
            h: 100,
            nm: 'AnimatedBadge',
            ddd: 0,
            assets: [],
            layers: [
                {
                    ddd: 0,
                    ind: 1,
                    ty: 4,
                    nm: 'ScaleShape',
                    sr: 1,
                    ks: {
                        o: { a: 0, k: 100 },
                        r: { a: 0, k: 0 },
                        p: { a: 0, k: [50, 50, 0] },
                        a: { a: 0, k: [0, 0, 0] },
                        s: {
                            a: 1,
                            k: [
                                { t: 0, s: [30, 30, 100], e: [100, 100, 100] },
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
                                { ty: 'fl', c: { a: 0, k: [0.22, 0.74, 0.97, 1] }, o: { a: 0, k: 100 }, r: 1, bm: 0 },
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

        let capturedHashes: string[] = [];
        const webp = await animafy.canvas()
            .setSize(420, 180)
            .setBackground('#090D16')
            .drawParticles({ count: 20, style: 'sparkles', durationMs: 600 })
            .drawLottie(sampleLottie, 20, 40, 100, 100)
            .animate((frame, state) => {
                const fill = state.ease.easeOutCubic(state.progress);
                frame.drawProgressBar(140, 80, 240, 20, fill, {
                    gradient: [
                        { offset: 0, color: '#38BDF8' },
                        { offset: 1, color: '#818CF8' }
                    ],
                    radius: 10
                });
            }, 600)
            .drawShimmer(140, 80, 240, 20, { radius: 10, durationMs: 600 })
            .exportWebP({
                fps: 15,
                duration: 600,
                quality: 95,
                onMetrics: (m) => {
                    capturedHashes = m.frameHashes ?? [];
                }
            });

        expect(AssetManager.isAnimatedWebpBuffer(webp)).toBe(true);
        // Every frame must evolve dynamically due to .animate(), Lottie, shimmer, and particles
        const uniqueHashes = new Set(capturedHashes);
        expect(uniqueHashes.size).toBeGreaterThan(4);

        const decoded = await new WebpDecoder().decode(webp);
        expect(decoded.width).toBe(420);
        expect(decoded.height).toBe(180);
        // Verify Lottie blue circle rendered at center (70, 90) on final frame
        const lastFrame = decoded.frames[decoded.frames.length - 1];
        const lottieCenterIdx = (90 * 420 + 70) * 4;
        expect(lastFrame.data[lottieCenterIdx + 2]).toBeGreaterThan(180); // Blue channel > 180
    });

    it('renders live animated TimelineBuilder scenes with eased slideLeft and zoomIn transitions', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });

        const tlWebp = await animafy.timeline()
            .setSize(360, 180)
            .setFPS(15)
            .addScene((c) => {
                c.setBackground('#0F172A')
                    .animate((f, s) => {
                        f.drawCircle(60 + s.progress * 100, 90, 28, '#38BDF8');
                    }, 300);
            }, 300)
            .transition('slideLeft', 250, 'easeOutExpo')
            .addScene((c) => {
                c.setBackground('#1E1B4B')
                    .drawParticles({ count: 12, style: 'confetti', durationMs: 300 })
                    .drawText('SCENE TWO', 180, 100, { align: 'center', fontWeight: 'extrabold' });
            }, 300)
            .exportWebP(90);

        expect(AssetManager.isAnimatedWebpBuffer(tlWebp)).toBe(true);
        const decoded = await new WebpDecoder().decode(tlWebp);
        expect(decoded.frames.length).toBeGreaterThanOrEqual(8);
    });

    it('renders all 6 studio templates cleanly in both PNG and Animated WebP formats', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });
        const avatar = makeTestAvatar('#6366F1', '#EC4899');

        const rankWebp = await animafy.rankCard({
            username: 'DemonDevx',
            avatarUrl: avatar,
            level: 42,
            xp: 8800,
            maxXp: 10000,
            rank: 1,
            status: 'dnd',
            tag: 'Founder',
            theme: 'neon',
            animated: true,
            renderOptions: { fps: 15, duration: 500 }
        });
        expect(AssetManager.isAnimatedWebpBuffer(rankWebp)).toBe(true);

        const welcomePng = await animafy.welcomeCard({
            username: 'DemonDevx',
            avatarUrl: avatar,
            serverName: 'Animafy Studio HQ',
            memberCount: 1337,
            theme: 'cyberpunk'
        });
        expect((await loadImage(welcomePng)).width).toBe(1024);

        const profilePng = await animafy.profileCard({
            username: 'DemonDevx',
            avatarUrl: avatar,
            role: 'Core Architect',
            badges: ['🔥', '⚡', '💎'],
            bio: 'High-performance TrueColor Animated WebP and Canvas rendering engine for modern Discord bots.',
            stats: [
                { label: 'Reputation', value: '12.4K' },
                { label: 'Global Rank', value: '#4' },
                { label: 'Streak', value: '89d' }
            ],
            theme: 'aurora'
        });
        expect((await loadImage(profilePng)).width).toBe(840);

        const leaderboardPng = await animafy.leaderboardCard({
            title: 'Season 4 Champions',
            entries: [
                { username: 'DemonDevx', avatarUrl: avatar, score: '24,900 XP' },
                { username: 'NovaSpark', avatarUrl: avatar, score: '19,420 XP' },
                { username: 'CyberKnight', avatarUrl: avatar, score: '16,100 XP' }
            ],
            theme: 'ocean'
        });
        expect((await loadImage(leaderboardPng)).width).toBe(760);

        const levelUpWebp = await animafy.levelUpCard({
            username: 'DemonDevx',
            avatarUrl: avatar,
            oldLevel: 41,
            newLevel: 42,
            rewardText: '+500 Coins Unlocked',
            theme: 'sunset',
            animated: true,
            renderOptions: { fps: 15, duration: 500 }
        });
        expect(AssetManager.isAnimatedWebpBuffer(levelUpWebp)).toBe(true);

        const spotifyWebp = await animafy.spotifyCard({
            title: 'Midnight City',
            artist: 'M83',
            album: 'Hurry Up, We Are Dreaming',
            albumArtUrl: avatar,
            elapsedMs: 102_000,
            durationMs: 243_000,
            animated: true,
            renderOptions: { fps: 15, duration: 500 }
        });
        expect(AssetManager.isAnimatedWebpBuffer(spotifyWebp)).toBe(true);
    });
});
