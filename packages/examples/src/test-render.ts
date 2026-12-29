import { createCanvas } from '@napi-rs/canvas';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { clearSkiaCache, createAnimafy } from 'animafy';

function isMainModule(): boolean {
    const entry = process.argv[1];
    if (!entry) return false;
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(entry);
}

function createSampleAvatar(): Buffer {
    const canvas = createCanvas(128, 128);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createConicGradient(-Math.PI / 2, 64, 64);
    grad.addColorStop(0, '#38BDF8');
    grad.addColorStop(0.5, '#A855F7');
    grad.addColorStop(1, '#38BDF8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('V3', 64, 66);
    return canvas.encodeSync('png');
}

export async function runTestRender(): Promise<{
    webpBytes: number;
    gifBytes: number;
    avifBytes: number;
    pdfBytes: number;
}> {
    const client = createAnimafy({ checkUpdates: false });
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'animafy-test-render-'));

    try {
        const avatarBuffer = createSampleAvatar();
        const builder = client.canvas()
            .setSize(800, 320)
            .setColorSpace('display-p3')
            .setBackground('#0B1020')
            .drawGradient('conic', 30, 30, 260, 260, [
                { offset: 0, color: '#38BDF8' },
                { offset: 0.5, color: '#F43F5E' },
                { offset: 1, color: '#38BDF8' },
            ], undefined, 130)
            .drawAvatar(avatarBuffer, 160, 160, 72, {
                status: 'online',
                borderWidth: 4,
                borderColor: '#FFFFFF',
            })
            .drawText('Animafy v3.1.0', 280, 130, {
                fontSize: 40,
                fontWeight: 'extrabold',
                fontKerning: 'normal',
                textRendering: 'optimizeLegibility',
                color: '#F8FAFC',
            })
            .drawProgressBar(280, 185, 440, 22, 0.78, {
                gradient: [
                    { offset: 0, color: '#38BDF8' },
                    { offset: 1, color: '#A855F7' },
                ],
                radius: 11,
            });

        const start = performance.now();
        const webpBuffer = await builder.exportWebP({ fps: 24, duration: 800, quality: 88 });
        const gifBuffer = await builder.exportGIF({ fps: 20, duration: 800 });
        const avifBuffer = await builder.exportAVIF({ quality: 65, speed: 6 });
        const pdfBuffer = await builder.exportPDF({
            title: 'Animafy Test Render',
            author: 'demondev_',
        });

        fs.writeFileSync(path.join(tempDir, 'render.webp'), webpBuffer);
        fs.writeFileSync(path.join(tempDir, 'render.gif'), gifBuffer);
        fs.writeFileSync(path.join(tempDir, 'render.avif'), avifBuffer);
        fs.writeFileSync(path.join(tempDir, 'render.pdf'), pdfBuffer);

        console.log(
            `Rendered WebP (${webpBuffer.length}B), GIF (${gifBuffer.length}B), AVIF (${avifBuffer.length}B), PDF (${pdfBuffer.length}B) in ${Math.round(performance.now() - start)}ms`
        );

        return {
            webpBytes: webpBuffer.length,
            gifBytes: gifBuffer.length,
            avifBytes: avifBuffer.length,
            pdfBytes: pdfBuffer.length,
        };
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
        clearSkiaCache();
        await client.destroy();
    }
}

if (isMainModule()) {
    runTestRender().catch((err) => {
        console.error('Render failed:', err);
        process.exitCode = 1;
    });
}
