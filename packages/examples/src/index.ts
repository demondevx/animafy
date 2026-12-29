import { createCanvas } from '@napi-rs/canvas';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { ANIMAFY_VERSION, clearSkiaCache, createAnimafy } from 'animafy';
import { runV31Capabilities } from './v31-capabilities.js';

function isMainModule(): boolean {
    const entry = process.argv[1];
    if (!entry) return false;
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(entry);
}

function createDemoAvatar(): Buffer {
    const canvas = createCanvas(128, 128);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#FF2E63');
    grad.addColorStop(1, '#38BDF8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', 64, 66);
    return canvas.encodeSync('png');
}

export async function runExamples(): Promise<void> {
    console.log(`Starting Animafy v${ANIMAFY_VERSION} examples...`);
    const client = createAnimafy({ checkUpdates: false });

    try {
        const avatarBuf = createDemoAvatar();
        const rankWebp = await client.rankCard({
            username: 'demondev_',
            avatarUrl: avatarBuf,
            level: 42,
            xp: 8750,
            maxXp: 10000,
            rank: 3,
            status: 'online',
            tag: 'Creator',
            theme: 'neon',
            colorSpace: 'display-p3',
            animated: true,
            format: 'webp',
        });
        console.log(`Rendered studio rankCard (Animated WebP): ${rankWebp.length} bytes`);

        const v31Summary = await runV31Capabilities({ writeFiles: false });
        console.log('v3.1.0 capabilities summary:', v31Summary);
    } finally {
        clearSkiaCache();
        await client.destroy();
    }
}

if (isMainModule()) {
    runExamples().catch((err) => {
        console.error(err);
        process.exitCode = 1;
    });
}
