import { loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import type { AssetItem, CacheOptions } from './AssetCache.js';
import { AssetCache } from './AssetCache.js';
import type { AnimationDecoder, GifDecoder } from './GifDecoder.js';

export class AssetManager {
    private readonly cache: AssetCache;
    private readonly inFlight = new Map<string, Promise<AssetItem>>();
    private readonly memoryBuffers = new Map<string, Buffer>();
    private gifDecoder: GifDecoder | null = null;
    private webpDecoder: AnimationDecoder | null = null;

    constructor(cacheOptions?: CacheOptions) {
        this.cache = new AssetCache(cacheOptions);
    }

    public setGifDecoder(decoder: GifDecoder): void {
        this.gifDecoder = decoder;
    }

    public setWebpDecoder(decoder: AnimationDecoder): void {
        this.webpDecoder = decoder;
    }

    /**
     * Registers an in-memory Buffer under a deterministic content-addressed key
     * so synchronous drawing pipelines can reference it via string URL/key.
     */
    public registerBuffer(buffer: Buffer): string {
        const hash = crypto.createHash('sha1').update(buffer).digest('hex');
        const key = `memory:${hash}`;
        if (!this.cache.has(key) && !this.memoryBuffers.has(key)) {
            this.memoryBuffers.set(key, buffer);
        }
        return key;
    }

    /**
     * Retrieves an asset synchronously from the cache if it exists.
     * Required by the rendering pipeline during rasterization.
     */
    public getCached(source: string): AssetItem | undefined {
        return this.cache.get(source);
    }

    public clear(): void {
        this.cache.clear();
        this.memoryBuffers.clear();
    }

    private async fetchBuffer(source: string): Promise<Buffer> {
        if (source.startsWith('memory:')) {
            const buf = this.memoryBuffers.get(source);
            if (!buf) {
                throw new Error(`Memory buffer not found for key ${source}`);
            }
            return buf;
        }

        if (source.startsWith('data:')) {
            const commaIdx = source.indexOf(',');
            if (commaIdx === -1) {
                throw new Error('Malformed data URI');
            }
            const meta = source.slice(0, commaIdx);
            const payload = source.slice(commaIdx + 1);
            return meta.includes(';base64')
                ? Buffer.from(payload, 'base64')
                : Buffer.from(decodeURIComponent(payload), 'utf8');
        }

        if (source.startsWith('file://')) {
            return readFile(fileURLToPath(source));
        }

        if (/^https?:\/\//i.test(source)) {
            const res = await fetch(source, {
                headers: {
                    'User-Agent': 'Animafy/3.0 (+https://github.com/demondevx/animafy)'
                }
            });
            if (!res.ok) {
                throw new Error(`Failed to fetch asset from ${source}: ${res.statusText}`);
            }
            const arrayBuffer = await res.arrayBuffer();
            return Buffer.from(arrayBuffer);
        }

        // Local filesystem path
        return readFile(source);
    }

    public static isGifBuffer(buffer: Buffer): boolean {
        return buffer.length > 6 &&
            buffer[0] === 0x47 && // G
            buffer[1] === 0x49 && // I
            buffer[2] === 0x46;   // F
    }

    public static isAnimatedWebpBuffer(buffer: Buffer): boolean {
        if (buffer.length < 30) return false;
        // 'RIFF' .... 'WEBP' 'VP8X'
        const isRiffWebp =
            buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
            buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50 &&
            buffer[12] === 0x56 && buffer[13] === 0x50 && buffer[14] === 0x38 && buffer[15] === 0x58;
        if (!isRiffWebp) return false;

        // VP8X flags byte is at offset 20; bit 1 (0x02) indicates Animation
        return (buffer[20] & 0x02) !== 0;
    }

    private async decodeBuffer(buffer: Buffer): Promise<AssetItem> {
        if (AssetManager.isGifBuffer(buffer)) {
            if (!this.gifDecoder) {
                throw new Error('GIF detected but no GifDecoder is registered in AssetManager.');
            }
            return this.gifDecoder.decode(buffer);
        }

        if (AssetManager.isAnimatedWebpBuffer(buffer) && this.webpDecoder) {
            return await this.webpDecoder.decode(buffer);
        }

        // @napi-rs/canvas loadImage supports PNG, JPEG, static WEBP, and SVG natively
        return loadImage(buffer);
    }

    /**
     * Resolves an image or animation. Automatically detects GIF, Animated WebP, PNG, JPEG, or SVG.
     * Deduplicates concurrent fetches and caches decoded assets.
     */
    public async resolve(source: string | Buffer): Promise<AssetItem> {
        if (Buffer.isBuffer(source)) {
            return this.decodeBuffer(source);
        }

        const cached = this.cache.get(source);
        if (cached) return cached;

        const pending = this.inFlight.get(source);
        if (pending) return pending;

        const promise = (async () => {
            try {
                const buffer = await this.fetchBuffer(source);
                const asset = await this.decodeBuffer(buffer);
                this.cache.set(source, asset);
                if (source.startsWith('memory:')) {
                    this.memoryBuffers.delete(source);
                }
                return asset;
            } finally {
                this.inFlight.delete(source);
            }
        })();

        this.inFlight.set(source, promise);
        return promise;
    }
}
