import { describe, it, expect, afterEach } from 'vitest';
import { createCanvas, loadImage, PDFDocument } from '@napi-rs/canvas';
import {
    createAnimafy,
    AnimafyClient,
    PdfDocumentBuilder,
    SvgExportFlag,
    convertSVGTextToPath,
    PngFilter,
    ChromaSubsampling,
    WebCodecsNotInstalledError,
    isWebCodecsAvailable,
    loadWebCodecs,
    exportVideoFrames,
    type WebCodecsModule
} from 'animafy';

const clients: AnimafyClient[] = [];

function createTestClient(): AnimafyClient {
    const client = createAnimafy({ workerPoolSize: 1, checkUpdates: false });
    clients.push(client);
    return client;
}

afterEach(async () => {
    while (clients.length > 0) {
        const client = clients.pop()!;
        await client.destroy();
    }
});

describe('Phase 4: Output Formats (PDF, SVG, AVIF/JPEG/PNG, Streams, DataURL/Blob, WebCodecs)', () => {
    it('builds multi-page PDF/A-2b documents with metadata, links, named destinations, and CanvasBuilder pages', async () => {
        const animafy = createTestClient();

        const page1 = animafy.canvas()
            .setSize(400, 200)
            .setBackground('#0F172A')
            .drawText('Page 1 Summary', 24, 52, { fontSize: 22, color: '#F8FAFC' })
            .drawGlassRect(20, 80, 360, 80, { tintColor: 'rgba(56, 189, 248, 0.25)', radius: 12 })
            .annotateLinkUrl(20, 20, 220, 60, 'https://github.com/demondevx/animafy')
            .annotateLinkToDestination(20, 80, 380, 160, 'details-section');

        const page2 = animafy.canvas()
            .setSize(400, 200)
            .setBackground('#1E1B4B')
            .annotateNamedDestination(20, 30, 'details-section')
            .drawText('Page 2 Details', 24, 60, { fontSize: 22, color: '#E0E7FF' });

        const pdf = animafy.pdf({
            title: 'Animafy Studio Report',
            author: 'demondev_',
            subject: 'Multi-page Vector Export',
            keywords: 'animafy,pdf,vector',
            creator: 'Animafy v3.1.0',
            producer: 'Skia/PDF',
            pdfa: true,
            compressionLevel: 6,
            rasterDPI: 144
        });

        await pdf.addCanvasPage(page1, {
            annotate: (ctx) => {
                ctx.annotateLinkUrl(20, 170, 200, 195, 'https://npmjs.com/package/animafy');
            }
        });
        await pdf.addCanvasPage(page2);
        pdf.addPage(300, 150, (ctx) => {
            ctx.fillStyle = '#0B1120';
            ctx.fillRect(0, 0, 300, 150);
            ctx.fillStyle = '#38BDF8';
            ctx.fillRect(20, 20, 120, 40);
            ctx.annotateNamedDestination(20, 20, 'direct-page');
        });

        const pdfBuf = pdf.close();
        const pdfText = pdfBuf.toString('latin1');

        expect(pdfText.startsWith('%PDF-')).toBe(true);
        expect(pdfText).toContain('%%EOF');
        const pageMarkers = pdfText.match(/\/Type\s*\/Page\b/g) ?? [];
        expect(pageMarkers.length).toBeGreaterThanOrEqual(3);
        expect(pdfText).toContain('https://github.com/demondevx/animafy');
        expect(pdfText).toContain('https://npmjs.com/package/animafy');
        expect(pdfText).toContain('details-section');

        // Also test single-page CanvasBuilder.exportPDF and post-close lifecycle guards
        const singlePdf = await page1.exportPDF({ title: 'Single Page', pdfa: true });
        expect(singlePdf.toString('latin1').startsWith('%PDF-')).toBe(true);

        const rawDoc = new PdfDocumentBuilder();
        rawDoc.addPage(100, 100, (ctx) => {
            ctx.fillStyle = '#111111';
            ctx.fillRect(0, 0, 100, 100);
        });
        expect(rawDoc.close().toString('latin1').startsWith('%PDF-')).toBe(true);
        expect(() => rawDoc.close()).toThrow();
        expect(() => rawDoc.addPage(10, 10, () => {})).toThrow();
        expect(PDFDocument).toBeDefined();
    });

    it('exports vector SVG with SvgExportFlag options and converts SVG text to vector paths', async () => {
        const animafy = createTestClient();

        const builder = animafy.canvas()
            .setSize(320, 140)
            .setBackground('#0D1117')
            .drawRect(16, 16, 288, 108, '#161B22', 14)
            .drawText('Vector SVG', 40, 82, { fontSize: 28, color: '#58A6FF' });

        const rawSvg = await builder.exportSVG();
        const rawText = rawSvg.toString('utf8');
        expect(rawText).toContain('<svg');
        expect(rawText).toContain('</svg>');

        const convertedSvg = await builder.exportSVG({
            convertTextToPaths: true,
            noPrettyXML: true,
            relativePathEncoding: true
        });
        const convertedText = convertedSvg.toString('utf8');
        expect(convertedText).toContain('<svg');
        expect(convertedText).not.toContain('<text');
        expect(convertedText).toContain('<path');
        expect(convertedText.includes('\n')).toBe(false);

        const explicitFlagSvg = await builder.exportSVG({
            flags: SvgExportFlag.ConvertTextToPaths | SvgExportFlag.NoPrettyXML | SvgExportFlag.RelativePathEncoding
        });
        expect(explicitFlagSvg.toString('utf8')).not.toContain('<text');

        // Standalone convertSVGTextToPath helper on an SVG string containing <text>
        const sampleSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"><text x="10" y="40" font-size="24">ABC</text></svg>';
        const outlined = convertSVGTextToPath(sampleSvg).toString('utf8');
        expect(outlined).toContain('<svg');
        expect(outlined).not.toContain('<text');
        expect(outlined).toContain('<path');
    });

    it('encodes AVIF, JPEG with metadata, PNG with filters/compression, streams, DataURLs, and Blobs', async () => {
        const animafy = createTestClient();

        const card = animafy.canvas()
            .setSize(160, 90)
            .setBackground('#0B0F19')
            .drawGradient('linear', 0, 0, 160, 90, [
                { offset: 0, color: '#38BDF8' },
                { offset: 1, color: '#A855F7' }
            ], 45)
            .drawCircle(80, 45, 24, 'rgba(255, 255, 255, 0.75)');

        // AVIF with full options and ChromaSubsampling enum
        const avifYuv444 = await card.exportAVIF({
            quality: 90,
            alphaQuality: 95,
            speed: 8,
            threads: 2,
            chromaSubsampling: ChromaSubsampling.Yuv444
        });
        const avifYuv420 = await card.exportAVIF({
            quality: 55,
            alphaQuality: 70,
            speed: 9,
            chromaSubsampling: ChromaSubsampling.Yuv420
        });
        expect(avifYuv444.subarray(4, 12).toString('ascii')).toContain('ftyp');
        expect(avifYuv444.toString('ascii')).toContain('avif');
        expect(avifYuv420.toString('ascii')).toContain('avif');
        const decodedAvif = await loadImage(avifYuv444);
        expect(decodedAvif.width).toBe(160);
        expect(decodedAvif.height).toBe(90);

        // JPEG with quality and ImageMetadata
        const jpegBuf = await card.exportJPEG({
            quality: 88,
            title: 'Studio Card',
            author: 'demondev_',
            comment: 'Animafy JPEG metadata check',
            resolution: 300
        });
        expect(jpegBuf[0]).toBe(0xff);
        expect(jpegBuf[1]).toBe(0xd8);
        expect(jpegBuf.toString('latin1')).toContain('Animafy JPEG metadata check');
        expect((await loadImage(jpegBuf)).width).toBe(160);

        // PNG with compressionLevel, PngFilter, and ImageMetadata
        const pngUncompressed = await card.exportPNG({
            compressionLevel: 0,
            filters: PngFilter.None,
            software: 'Animafy 3.1.0',
            resolution: 144
        });
        const pngCompressed = await card.exportPNG({
            compressionLevel: 9,
            filters: PngFilter.Paeth | PngFilter.Sub
        });
        expect(pngUncompressed.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
        expect(pngUncompressed.toString('latin1')).toContain('Animafy 3.1.0');
        expect(pngCompressed.length).toBeLessThan(pngUncompressed.length);

        // ReadableStream export for png, jpeg, and webp
        for (const [fmt, quality] of [['png', undefined], ['jpeg', 85], ['webp', 90]] as const) {
            const stream = await card.exportStream(fmt, quality);
            const reader = stream.getReader();
            const chunks: Buffer[] = [];
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                chunks.push(Buffer.from(value));
            }
            const streamedBuf = Buffer.concat(chunks);
            const img = await loadImage(streamedBuf);
            expect(img.width).toBe(160);
            expect(img.height).toBe(90);
        }

        // DataURL (0..1 scale for jpeg/webp, config for avif)
        const jpegDataUrl = await card.exportDataURL('image/jpeg', 0.85);
        expect(jpegDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
        const webpDataUrl = await card.exportDataURL('image/webp', 0.9);
        expect(webpDataUrl.startsWith('data:image/webp;base64,')).toBe(true);
        const avifDataUrl = await card.exportDataURL('image/avif', { quality: 80, speed: 9 });
        expect(avifDataUrl.startsWith('data:image/avif;base64,')).toBe(true);

        // Blob export with ConvertToBlobOptions { type, quality } on 0..1 scale
        const webpBlob = await card.exportBlob({ type: 'image/webp', quality: 0.92 });
        expect(webpBlob.type).toBe('image/webp');
        expect(webpBlob.size).toBeGreaterThan(50);
        const blobImg = await loadImage(Buffer.from(await webpBlob.arrayBuffer()));
        expect(blobImg.width).toBe(160);
        expect(blobImg.height).toBe(90);

        // Unified .export(format, options) routing
        expect((await card.export('png', { png: { compressionLevel: 6 } })).subarray(0, 4)).toEqual(
            Buffer.from([0x89, 0x50, 0x4e, 0x47])
        );
        expect((await card.export('jpeg', { jpeg: 80 }))[0]).toBe(0xff);
        expect((await card.export('avif', { avif: { quality: 75, speed: 9 } })).toString('ascii')).toContain('avif');
        expect((await card.export('svg', { svg: { convertTextToPaths: true } })).toString('utf8')).toContain('<svg');
        expect((await card.export('pdf', { pdf: { title: 'Unified PDF' } })).toString('latin1').startsWith('%PDF-')).toBe(true);
    });

    it('detects missing @napi-rs/webcodecs, throws WebCodecsNotInstalledError, and validates odd dimensions', async () => {
        const installed = await isWebCodecsAvailable();
        expect(typeof installed).toBe('boolean');

        // Simulate missing @napi-rs/webcodecs module via custom loader
        await expect(
            loadWebCodecs(async () => {
                const err = new Error("Cannot find package '@napi-rs/webcodecs'") as Error & { code?: string };
                err.code = 'ERR_MODULE_NOT_FOUND';
                throw err;
            })
        ).rejects.toSatisfy(
            (e: unknown) => e instanceof WebCodecsNotInstalledError && e.code === 'ERR_WEBCODECS_NOT_INSTALLED'
        );

        // Simulate incomplete module export surface
        await expect(
            loadWebCodecs(async () => ({} as WebCodecsModule))
        ).rejects.toBeInstanceOf(WebCodecsNotInstalledError);

        if (!installed) {
            const animafy = createTestClient();
            await expect(
                animafy.canvas().setSize(64, 64).exportMP4()
            ).rejects.toBeInstanceOf(WebCodecsNotInstalledError);
        }

        // Odd-dimension validation rejects before loading webcodecs
        await expect(
            exportVideoFrames({
                width: 101,
                height: 64,
                renderFrame: () => {}
            })
        ).rejects.toThrow(RangeError);

        await expect(
            exportVideoFrames({
                width: 64,
                height: 63,
                renderFrame: () => {}
            })
        ).rejects.toThrow(RangeError);
    });

    it('executes full mocked WebCodecs MP4/WebM lifecycle on CanvasBuilder and TimelineBuilder without workerPool', async () => {
        interface LifecycleLog {
            tracks: Array<{ codec: string; width: number; height: number; framerate?: number }>;
            chunks: number;
            closedFrames: number;
            encodeCalls: Array<{ keyFrame?: boolean }>;
            flushed: boolean;
            finalized: boolean;
            encoderClosed: boolean;
            muxerClosed: boolean;
            muxerKind: 'mp4' | 'webm';
        }

        const createMockWebCodecs = (log: LifecycleLog, triggerErrorOnFrame?: number): (() => Promise<WebCodecsModule>) => {
            return async () => {
                class MockVideoFrame {
                    public closed = false;
                    constructor(public readonly source: unknown, public readonly init: { timestamp: number; duration?: number }) {}
                    close(): void {
                        if (!this.closed) {
                            this.closed = true;
                            log.closedFrames++;
                        }
                    }
                }

                class MockVideoEncoder {
                    private configured = false;
                    private frameCount = 0;
                    constructor(private readonly callbacks: { output: (chunk: unknown, meta?: unknown) => void; error: (err: unknown) => void }) {}
                    configure(cfg: { codec: string; width: number; height: number }): void {
                        expect(cfg.width % 2).toBe(0);
                        expect(cfg.height % 2).toBe(0);
                        this.configured = true;
                    }
                    encode(frame: MockVideoFrame, options?: { keyFrame?: boolean }): void {
                        expect(this.configured).toBe(true);
                        log.encodeCalls.push(options ?? {});
                        if (triggerErrorOnFrame !== undefined && this.frameCount === triggerErrorOnFrame) {
                            this.callbacks.error(new Error('Simulated encoder hardware fault'));
                        } else {
                            this.callbacks.output({ byteLength: 32, frameIndex: this.frameCount }, { decoderConfig: {} });
                        }
                        this.frameCount++;
                    }
                    async flush(): Promise<void> {
                        log.flushed = true;
                    }
                    close(): void {
                        log.encoderClosed = true;
                    }
                }

                class BaseMockMuxer {
                    private hasTrack = false;
                    addVideoTrack(config: { codec: string; width: number; height: number; framerate?: number }): void {
                        this.hasTrack = true;
                        log.tracks.push(config);
                    }
                    addVideoChunk(): void {
                        expect(this.hasTrack).toBe(true);
                        log.chunks++;
                    }
                    finalize(): Uint8Array {
                        expect(this.hasTrack).toBe(true);
                        log.finalized = true;
                        return new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
                    }
                    close(): void {
                        log.muxerClosed = true;
                    }
                }

                class MockMp4Muxer extends BaseMockMuxer {
                    constructor(public readonly options?: { fastStart?: boolean }) {
                        super();
                        log.muxerKind = 'mp4';
                    }
                }

                class MockWebMMuxer extends BaseMockMuxer {
                    constructor() {
                        super();
                        log.muxerKind = 'webm';
                    }
                }

                return {
                    VideoFrame: MockVideoFrame as unknown as WebCodecsModule['VideoFrame'],
                    VideoEncoder: MockVideoEncoder as unknown as WebCodecsModule['VideoEncoder'],
                    Mp4Muxer: MockMp4Muxer as unknown as WebCodecsModule['Mp4Muxer'],
                    WebMMuxer: MockWebMMuxer as unknown as WebCodecsModule['WebMMuxer']
                };
            };
        };

        const animafy = createTestClient();

        // 1. CanvasBuilder.exportMP4 with keyFrameInterval
        const mp4Log: LifecycleLog = {
            tracks: [], chunks: 0, closedFrames: 0, encodeCalls: [],
            flushed: false, finalized: false, encoderClosed: false, muxerClosed: false, muxerKind: 'mp4'
        };
        const mp4Buf = await animafy.canvas()
            .setSize(128, 72)
            .setBackground('#090D16')
            .animate((f, s) => {
                f.drawCircle(20 + s.progress * 80, 36, 12, '#38BDF8');
            }, 250)
            .exportMP4({
                fps: 20,
                duration: 250,
                keyFrameInterval: 2,
                bitrate: 1_500_000,
                webcodecsLoader: createMockWebCodecs(mp4Log)
            });

        expect(mp4Buf.length).toBe(8);
        expect(mp4Log.muxerKind).toBe('mp4');
        expect(mp4Log.tracks).toEqual([{ codec: 'avc1.42001E', width: 128, height: 72, framerate: 20 }]);
        expect(mp4Log.encodeCalls.length).toBe(5);
        expect(mp4Log.encodeCalls.map(c => c.keyFrame)).toEqual([true, false, true, false, true]);
        expect(mp4Log.chunks).toBe(5);
        expect(mp4Log.closedFrames).toBe(5);
        expect(mp4Log.flushed).toBe(true);
        expect(mp4Log.finalized).toBe(true);
        expect(mp4Log.encoderClosed).toBe(true);
        expect(mp4Log.muxerClosed).toBe(true);

        // 2. TimelineBuilder.exportWebM without workerPool (construct TimelineBuilder directly with no workerPool)
        const { TimelineBuilder } = await import('animafy');
        const { AssetManager } = await import('animafy-assets');
        const webmLog: LifecycleLog = {
            tracks: [], chunks: 0, closedFrames: 0, encodeCalls: [],
            flushed: false, finalized: false, encoderClosed: false, muxerClosed: false, muxerKind: 'webm'
        };
        const noPoolTimeline = new TimelineBuilder(new AssetManager());
        const webmBuf = await noPoolTimeline
            .setSize(160, 90)
            .setFPS(10)
            .addScene((c) => c.setBackground('#0F172A').drawRect(10, 10, 40, 40, '#38BDF8'), 200)
            .transition('fade', 200)
            .addScene((c) => c.setBackground('#1E1B4B').drawCircle(80, 45, 20, '#F472B6'), 200)
            .export({
                format: 'webm',
                video: {
                    webcodecsLoader: createMockWebCodecs(webmLog)
                }
            });

        expect(webmBuf.length).toBe(8);
        expect(webmLog.muxerKind).toBe('webm');
        expect(webmLog.tracks[0].codec).toBe('vp09.00.10.08');
        expect(webmLog.closedFrames).toBe(webmLog.encodeCalls.length);
        expect(webmLog.flushed).toBe(true);
        expect(webmLog.finalized).toBe(true);
        expect(webmLog.encoderClosed).toBe(true);
        expect(webmLog.muxerClosed).toBe(true);

        // 3. Encoder async error callback rejects cleanly and closes frames, encoder, and muxer
        const errLog: LifecycleLog = {
            tracks: [], chunks: 0, closedFrames: 0, encodeCalls: [],
            flushed: false, finalized: false, encoderClosed: false, muxerClosed: false, muxerKind: 'mp4'
        };
        await expect(
            animafy.canvas()
                .setSize(64, 64)
                .exportMP4({
                    fps: 10,
                    duration: 300,
                    webcodecsLoader: createMockWebCodecs(errLog, 1)
                })
        ).rejects.toThrow('Simulated encoder hardware fault');
        expect(errLog.closedFrames).toBe(2);
        expect(errLog.encoderClosed).toBe(true);
        expect(errLog.muxerClosed).toBe(true);
    });
});
