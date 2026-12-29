import { createCanvas } from '@napi-rs/canvas';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { clearSkiaCache, createAnimafy } from 'animafy';

function isMainModule(): boolean {
    const entry = process.argv[1];
    if (!entry) return false;
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(entry);
}

function createBenchmarkAvatar(): Buffer {
    const canvas = createCanvas(128, 128);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#6366F1');
    grad.addColorStop(1, '#EC4899');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return canvas.encodeSync('png');
}

export async function runBenchmark(): Promise<void> {
    console.log('--- Animafy v3.1.0 Benchmark ---');
    const client = createAnimafy({ checkUpdates: false });
    const avatarBuffer = createBenchmarkAvatar();

    async function renderCard(format: 'webp' | 'gif'): Promise<Buffer> {
        return client.rankCard({
            username: 'benchmark_user',
            avatarUrl: avatarBuffer,
            level: 25,
            xp: 6400,
            maxXp: 10000,
            rank: 4,
            theme: 'cyberpunk',
            animated: true,
            format,
            renderOptions: {
                fps: 24,
                duration: 1000,
            },
        });
    }

    try {
        // 1. Cold boot (Animated WebP)
        console.log('\n[1] Cold Run (Animated WebP)...');
        let start = performance.now();
        const webpCold = await renderCard('webp');
        console.log(`Cold WebP: ${Math.round(performance.now() - start)}ms (${webpCold.length} bytes)`);

        let mem = process.memoryUsage();
        console.log(`Heap Used: ${Math.round(mem.heapUsed / 1024 / 1024)} MB`);

        // 2. Cached Run (Animated WebP)
        console.log('\n[2] Cached Run (Animated WebP)...');
        start = performance.now();
        await renderCard('webp');
        console.log(`Cached WebP: ${Math.round(performance.now() - start)}ms`);

        // 3. Cached Run (Smart GIF)
        console.log('\n[3] Cached Run (Smart GIF)...');
        start = performance.now();
        const gifCached = await renderCard('gif');
        console.log(`Cached GIF: ${Math.round(performance.now() - start)}ms (${gifCached.length} bytes)`);

        // 4. Concurrent burst (10 WebP renders)
        console.log('\n[4] Concurrent Burst (10 Animated WebP renders)...');
        start = performance.now();
        await Promise.all(Array.from({ length: 10 }).map(() => renderCard('webp')));
        console.log(`10 Renders: ${Math.round(performance.now() - start)}ms`);

        mem = process.memoryUsage();
        console.log(`Heap Used before cache clear: ${Math.round(mem.heapUsed / 1024 / 1024)} MB`);

        client.clearCache();
        clearSkiaCache();
    } finally {
        await client.destroy();
    }
}

if (isMainModule()) {
    runBenchmark().catch((err) => {
        console.error(err);
        process.exitCode = 1;
    });
}
