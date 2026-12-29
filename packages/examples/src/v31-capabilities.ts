import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { ReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'url';
import {
    ChromaSubsampling,
    DOMMatrix,
    GlobalFonts,
    Path2D,
    PathOp,
    PngFilter,
    clearSkiaCache,
    combinePaths,
    convertSVGTextToPath,
    createAnimafy,
    dashPath,
    getTextRenderer,
    isWebCodecsAvailable,
    roundPath,
    transformPath,
    trimPath,
} from 'animafy';

export interface V31CapabilitiesSummary {
    csgBytes: number;
    pixelArtBytes: number;
    displayP3Bytes: number;
    typographyBytes: number;
    pdfBytes: number;
    svgBytes: number;
    convertedSvgBytes: number;
    avifBytes: number;
    jpegBytes: number;
    pngBytes: number;
    streamBytes: number;
    dataUrlPrefix: string;
    blobSize: number;
    webCodecsAvailable: boolean;
    textRenderer: string;
    registeredFontFamilies: number;
}

function isMainModule(): boolean {
    const entry = process.argv[1];
    if (!entry) return false;
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(entry);
}

async function consumeStream(stream: ReadableStream<Buffer>): Promise<Buffer> {
    const reader = stream.getReader();
    const chunks: Buffer[] = [];
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
}

function createTileBuffer(): Buffer {
    const tile = createCanvas(32, 32);
    const ctx = tile.getContext('2d');
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 32, 32);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(32, 16);
    ctx.moveTo(16, 0);
    ctx.lineTo(16, 32);
    ctx.stroke();
    return tile.encodeSync('png');
}

function createPixelSpriteBuffer(): Buffer {
    const sprite = createCanvas(8, 8);
    const ctx = sprite.getContext('2d');
    ctx.antialias = 'none';
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(2, 1, 4, 2);
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(1, 3, 6, 3);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(2, 6, 1, 2);
    ctx.fillRect(5, 6, 1, 2);
    return sprite.encodeSync('png');
}

export async function runV31Capabilities(options?: {
    outDir?: string;
    writeFiles?: boolean;
}): Promise<V31CapabilitiesSummary> {
    const client = createAnimafy({ checkUpdates: false });
    const outDir = options?.outDir;
    const shouldWrite = Boolean(options?.writeFiles && outDir);

    if (shouldWrite && outDir) {
        fs.mkdirSync(outDir, { recursive: true });
    }

    try {
        // 1. Path2D CSG, Trim, Dash, Round, Conic Gradients & Repeating Patterns with DOMMatrix
        const outerBadge = new Path2D();
        outerBadge.arc(140, 140, 88, 0, Math.PI * 2);
        const innerCutout = new Path2D();
        innerCutout.arc(140, 140, 44, 0, Math.PI * 2);
        const ring = combinePaths(outerBadge, innerCutout, PathOp.Difference);

        const wave = new Path2D('M 270 160 C 330 60, 420 240, 500 120 S 660 180, 740 110');
        const trimmedWave = trimPath(wave, 0.1, 0.9);
        const dashedWave = dashPath(trimmedWave, 18, 10, 4);

        const star = new Path2D('M 640 70 L 664 118 L 718 126 L 678 164 L 688 218 L 640 192 L 592 218 L 602 164 L 562 126 L 616 118 Z');
        const roundedStar = roundPath(star, 8);
        const transformedStar = transformPath(
            roundedStar,
            new DOMMatrix().translate(20, 12).scale(0.92, 0.92)
        );

        const tileBuf = createTileBuffer();
        const vectorCard = client.canvas()
            .setSize(800, 300)
            .setBackground('#090D16')
            .drawPattern(tileBuf, 0, 0, 800, 300, {
                repeat: 'repeat',
                opacity: 0.75,
                transform: { a: 1, b: 0.12, c: -0.12, d: 1, e: 0, f: 0 }
            })
            .drawGradient(
                'conic',
                52,
                52,
                176,
                176,
                [
                    { offset: 0, color: '#38BDF8' },
                    { offset: 0.5, color: '#A855F7' },
                    { offset: 1, color: '#38BDF8' }
                ],
                undefined,
                88,
                { centerX: 140, centerY: 140, startAngle: -Math.PI / 2 }
            )
            .drawPath(ring, {
                fillColor: 'rgba(15, 23, 42, 0.65)',
                strokeColor: '#E2E8F0',
                strokeWidth: 2
            })
            .drawPath(dashedWave, {
                strokeColor: '#38BDF8',
                strokeWidth: 6,
                lineCap: 'round'
            })
            .drawPath(transformedStar, {
                fillColor: '#F43F5E',
                strokeColor: '#FDE047',
                strokeWidth: 3
            })
            .drawCustom((ctx: SKRSContext2D) => {
                ctx.save();
                ctx.fillStyle = '#94A3B8';
                ctx.font = '600 13px sans-serif';
                ctx.fillText('Path2D CSG + Conic Gradient + DOMMatrix Pattern', 270, 260);
                ctx.restore();
            });

        const csgBuf = await vectorCard.exportPNG();

        // 2. Pixel-Art Antialias 'none' & Nearest-Neighbor Sprite Scaling
        const spriteBuf = createPixelSpriteBuffer();
        const pixelArtBuf = await client.canvas()
            .setSize(256, 128)
            .setBackground('#111827')
            .setAntialias('none')
            .drawRect(16, 16, 96, 96, {
                fillColor: '#1E293B',
                strokeColor: '#22D3EE',
                strokeWidth: 2
            })
            .drawImage(spriteBuf, 24, 24, 80, 80, {
                imageSmoothingEnabled: false
            })
            .setAntialias('default')
            .drawText('PIXEL ART', 132, 72, {
                fontSize: 20,
                fontWeight: 'bold',
                color: '#F8FAFC'
            })
            .exportPNG();

        // 3. Display-P3 Wide Color Gamut
        const displayP3Buf = await client.canvas()
            .setSize(480, 200)
            .setColorSpace('display-p3')
            .setBackground('#0A0A12')
            .drawGradient('linear', 24, 24, 432, 152, [
                { offset: 0, color: 'color(display-p3 1 0.1 0.35)' },
                { offset: 1, color: 'color(display-p3 0.1 0.9 1)' }
            ], 90, 20)
            .drawText('Display-P3 Gamut', 240, 110, {
                fontSize: 28,
                fontWeight: 'bold',
                align: 'center',
                color: '#FFFFFF'
            })
            .exportPNG();

        // 4. Variable Fonts, Blink Shaper Attributes & GlobalFonts Introspection
        const firstFamily = GlobalFonts.families[0]?.family ?? 'sans-serif';
        const hasVar = client.hasFontVariations(firstFamily);
        const varAxes = client.getFontVariationAxes(firstFamily);
        const textRenderer = getTextRenderer();

        const typographyCard = client.canvas()
            .setSize(720, 220)
            .setBackground('#0F172A')
            .drawText('Blink Text Shaper & OpenType Features', 36, 68, {
                fontSize: 28,
                fontFamily: firstFamily,
                fontWeight: 'bold',
                fontKerning: 'normal',
                fontVariantCaps: 'small-caps',
                fontStretch: 'normal',
                fontFeatureSettings: '"liga" 1, "tnum" 1',
                fontVariationSettings: hasVar && varAxes.length > 0 ? `"${varAxes[0].tag}" ${varAxes[0].def}` : undefined,
                wordSpacing: 3,
                textRendering: 'optimizeLegibility',
                direction: 'ltr',
                lang: 'en',
                color: '#F8FAFC'
            })
            .drawText(`Renderer: ${textRenderer} | Registered families: ${GlobalFonts.families.length}`, 36, 128, {
                fontSize: 16,
                color: '#94A3B8',
                fontFeatureSettings: '"tnum" 1'
            });

        const typographyBuf = await typographyCard.exportPNG();

        // 5. Multi-Page Vector PDF with Hyperlinks & Named Destinations
        const pdfDoc = client.pdf({
            title: 'Animafy v3.1.0 Vector Report',
            author: 'demondev_',
            subject: 'Multi-page PDF with annotations',
            pdfa: true
        });
        await pdfDoc.addCanvasPage(vectorCard, {
            annotate: (ctx) => {
                ctx.annotateNamedDestination(40, 40, 'overview');
                ctx.annotateLinkUrl(265, 240, 620, 272, 'https://github.com/demondevx/animafy');
            }
        });
        pdfDoc.addPage(600, 240, (ctx) => {
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(0, 0, 600, 240);
            ctx.fillStyle = '#F8FAFC';
            ctx.font = 'bold 24px sans-serif';
            ctx.fillText('Page 2: Click to jump back to Overview', 40, 72);
            ctx.fillStyle = '#38BDF8';
            ctx.fillRect(40, 100, 220, 44);
            ctx.fillStyle = '#090D16';
            ctx.font = 'bold 16px sans-serif';
            ctx.fillText('Go to Page 1', 88, 128);
            ctx.annotateLinkToDestination(40, 100, 260, 144, 'overview');
        });
        const pdfBuf = pdfDoc.close();

        // 6. Vector SVG Export & convertSVGTextToPath
        const svgBuf = await typographyCard.exportSVG({
            convertTextToPaths: true
        });
        const sampleSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="60"><text x="12" y="38" font-size="24">Animafy SVG</text></svg>';
        const convertedSvgBuf = convertSVGTextToPath(sampleSvg);

        // 7. AVIF, JPEG, PNG Encoding Options, Stream, DataURL & Blob
        const avifBuf = await vectorCard.exportAVIF({
            quality: 65,
            alphaQuality: 80,
            speed: 6,
            chromaSubsampling: ChromaSubsampling.Yuv420
        });
        const jpegBuf = await vectorCard.exportJPEG({ quality: 88 });
        const pngBuf = await vectorCard.exportPNG({
            compressionLevel: 9,
            filters: PngFilter.Paeth
        });
        const streamBuf = await consumeStream(await vectorCard.exportStream('webp', 85));
        const dataUrl = await vectorCard.exportDataURL('image/webp', 0.9);
        const blob = await vectorCard.exportBlob({ type: 'image/png' });

        // 8. Optional @napi-rs/webcodecs Detection
        const webCodecsAvailable = await isWebCodecsAvailable();

        if (shouldWrite && outDir) {
            fs.writeFileSync(path.join(outDir, 'csg-pattern.png'), csgBuf);
            fs.writeFileSync(path.join(outDir, 'pixel-art.png'), pixelArtBuf);
            fs.writeFileSync(path.join(outDir, 'display-p3.png'), displayP3Buf);
            fs.writeFileSync(path.join(outDir, 'typography.png'), typographyBuf);
            fs.writeFileSync(path.join(outDir, 'report.pdf'), pdfBuf);
            fs.writeFileSync(path.join(outDir, 'typography.svg'), svgBuf);
            fs.writeFileSync(path.join(outDir, 'card.avif'), avifBuf);
            fs.writeFileSync(path.join(outDir, 'card.jpg'), jpegBuf);
        }

        // 9. Cache Cleanup
        client.clearCache();
        clearSkiaCache();

        return {
            csgBytes: csgBuf.length,
            pixelArtBytes: pixelArtBuf.length,
            displayP3Bytes: displayP3Buf.length,
            typographyBytes: typographyBuf.length,
            pdfBytes: pdfBuf.length,
            svgBytes: svgBuf.length,
            convertedSvgBytes: convertedSvgBuf.length,
            avifBytes: avifBuf.length,
            jpegBytes: jpegBuf.length,
            pngBytes: pngBuf.length,
            streamBytes: streamBuf.length,
            dataUrlPrefix: dataUrl.slice(0, 23),
            blobSize: blob.size,
            webCodecsAvailable,
            textRenderer,
            registeredFontFamilies: GlobalFonts.families.length,
        };
    } finally {
        await client.destroy();
    }
}

if (isMainModule()) {
    const tempOut = fs.mkdtempSync(path.join(os.tmpdir(), 'animafy-v31-'));
    runV31Capabilities({ outDir: tempOut, writeFiles: true })
        .then((summary) => {
            console.log('Animafy v3.1.0 capabilities smoke run succeeded:');
            console.log(JSON.stringify(summary, null, 2));
        })
        .catch((err) => {
            console.error('Animafy v3.1.0 capabilities run failed:', err);
            process.exitCode = 1;
        })
        .finally(() => {
            fs.rmSync(tempOut, { recursive: true, force: true });
        });
}
