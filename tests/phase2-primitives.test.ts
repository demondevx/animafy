import { describe, it, expect } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createAnimafy } from 'animafy';

describe('Phase 2: Rich Typography, Glassmorphism & Discord Primitives', () => {
    it('renders rich typography with weights, alignment, gradients, strokes, and unbroken username ellipsis', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });

        const png = await animafy.canvas()
            .setSize(600, 300)
            .setBackground('#0B0F19')
            .drawText('CENTERED HEADER', 300, 50, {
                fontSize: 24,
                fontWeight: 'extrabold',
                align: 'center',
                letterSpacing: 3,
                gradient: {
                    stops: [
                        { offset: 0, color: '#38BDF8' },
                        { offset: 1, color: '#F472B6' }
                    ],
                    angle: 0
                }
            })
            .drawText('SuperExtremelyLongDiscordUsernameWithoutSpaces123456', 40, 120, {
                fontSize: 26,
                fontWeight: 'bold',
                maxWidth: 260,
                maxLines: 1,
                ellipsis: true,
                color: '#FFFFFF'
            })
            .drawText('99,999 / 100,000 XP', 560, 120, {
                fontSize: 18,
                fontWeight: 'semibold',
                align: 'right',
                color: '#94A3B8'
            })
            .drawText('41 → 42', 300, 220, {
                fontSize: 36,
                fontWeight: 'black',
                align: 'center',
                strokeColor: '#000000',
                strokeWidth: 4,
                color: '#FBBF24'
            })
            .exportPNG();

        const img = await loadImage(png);
        expect(img.width).toBe(600);
        expect(img.height).toBe(300);

        // Verify right-aligned text did not overflow past x=575 and left margin (x=310..340) between truncated left text and right text stayed clean background (#0B0F19)
        const checkCanvas = createCanvas(600, 300);
        const ctx = checkCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const gapPixel = ctx.getImageData(325, 112, 1, 1).data;
        expect(gapPixel[0]).toBe(0x0b);
        expect(gapPixel[1]).toBe(0x0f);
        expect(gapPixel[2]).toBe(0x19);
    });

    it('renders frosted glassmorphism (drawGlassRect), cover-fitted banners, glowing progress bars, badges, and Discord status rings', async () => {
        const animafy = createAnimafy({ workerPoolSize: 2 });

        // Create a vivid checkerboard/striped banner buffer to verify backdrop blur smoothing
        const bannerCanvas = createCanvas(200, 600); // Tall portrait aspect ratio to test fit: 'cover'
        const bctx = bannerCanvas.getContext('2d');
        for (let y = 0; y < 600; y += 20) {
            bctx.fillStyle = (y / 20) % 2 === 0 ? '#FF0055' : '#00E5FF';
            bctx.fillRect(0, y, 200, 20);
        }
        const bannerBuf = bannerCanvas.encodeSync('png');

        // Create a sample avatar buffer + decoration ring buffer
        const avCanvas = createCanvas(128, 128);
        const actx = avCanvas.getContext('2d');
        actx.fillStyle = '#6366F1';
        actx.fillRect(0, 0, 128, 128);
        const avatarBuf = avCanvas.encodeSync('png');

        const decCanvas = createCanvas(160, 160);
        const dctx = decCanvas.getContext('2d');
        dctx.strokeStyle = '#FDE047';
        dctx.lineWidth = 6;
        dctx.beginPath();
        dctx.arc(80, 80, 72, 0, Math.PI * 2);
        dctx.stroke();
        const decBuf = decCanvas.encodeSync('png');

        const outPng = await animafy.canvas()
            .setSize(800, 300)
            .setBackground('#09090B')
            .drawImage(bannerBuf, 0, 0, 800, 300, { fit: 'cover' })
            .drawGlassRect(24, 24, 752, 252, {
                blur: 18,
                tintColor: 'rgba(15, 15, 25, 0.62)',
                borderColor: 'rgba(255, 255, 255, 0.16)',
                radius: 20,
                shadow: { blur: 24, offsetY: 8, color: 'rgba(0,0,0,0.45)' }
            })
            .drawAvatar(avatarBuf, 115, 150, 56, {
                borderGradient: [
                    { offset: 0, color: '#FF3366' },
                    { offset: 1, color: '#8B5CF6' }
                ],
                borderWidth: 4,
                glowColor: '#FF3366',
                glowBlur: 20,
                status: 'dnd',
                statusBgColor: '#12121C',
                decorationUrl: decBuf
            })
            .drawBadge('NITRO BOOSTER', 210, 70, {
                gradient: [
                    { offset: 0, color: '#EC4899' },
                    { offset: 1, color: '#8B5CF6' }
                ],
                fontSize: 12,
                fontWeight: 'extrabold'
            })
            .drawProgressBar(210, 200, 520, 22, 0.72, {
                gradient: [
                    { offset: 0, color: '#FF3366' },
                    { offset: 1, color: '#FB923C' }
                ],
                bgColor: 'rgba(255,255,255,0.08)',
                glowColor: 'rgba(255, 51, 102, 0.6)',
                glowBlur: 14,
                gloss: true,
                radius: 11
            })
            .exportPNG();

        const img = await loadImage(outPng);
        expect(img.width).toBe(800);
        expect(img.height).toBe(300);

        // Verify frosted glass blended the #FF0055 and #00E5FF stripes into a smooth purple-tinted tone inside (400, 150)
        const c = createCanvas(800, 300);
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const glassPx = ctx.getImageData(400, 150, 1, 1).data;
        expect(glassPx[0]).toBeGreaterThan(20);
        expect(glassPx[0]).toBeLessThan(180);
        expect(glassPx[2]).toBeGreaterThan(30);
    });
});
