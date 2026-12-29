import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import {
    createAnimafy,
    AnimafyClient,
    WebpMuxer,
    WebpDecoder,
    Path2D,
    PathOp,
    StrokeCap,
    StrokeJoin,
    DOMMatrix,
    toPath2D,
    combinePaths,
    trimPath,
    dashPath,
    roundPath,
    simplifyPath,
    asWindingPath,
    strokePath,
    transformPath,
    GlobalFonts,
    setTextRenderer,
    getTextRenderer
} from 'animafy';

const clients: AnimafyClient[] = [];
const tempDirs: string[] = [];

function createTestClient(): AnimafyClient {
    const client = createAnimafy({ workerPoolSize: 2, checkUpdates: false });
    clients.push(client);
    return client;
}

afterEach(async () => {
    while (clients.length > 0) {
        await clients.pop()!.destroy();
    }
    while (tempDirs.length > 0) {
        rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
});

describe('Phase 4: Graphics, Vector CSG, Patterns, Pixel-Art, Display-P3 & Typography', () => {
    it('supports Path2D CSG ops and Vector.ts non-mutating helpers', async () => {
        const animafy = createTestClient();

        const svgSquare = 'M 10 10 L 90 10 L 90 90 L 10 90 Z';
        const pA = toPath2D(svgSquare);
        const pB = new Path2D();
        pB.rect(50, 50, 80, 80);

        const originalBounds = pA.computeTightBounds();
        expect(originalBounds[0]).toBeCloseTo(10, 2);
        expect(originalBounds[2]).toBeCloseTo(90, 2);

        const unioned = combinePaths(pA, pB, PathOp.Union);
        const intersected = combinePaths(pA, pB, PathOp.Intersect);
        const diffed = combinePaths(pA, pB, PathOp.Difference);
        const xored = combinePaths(pA, pB, PathOp.Xor);
        const revDiffed = combinePaths(pA, pB, PathOp.ReverseDifference);

        // Input pA must remain untouched
        expect(pA.computeTightBounds()).toEqual(originalBounds);
        expect(unioned.computeTightBounds()[2]).toBeCloseTo(130, 2);
        expect(intersected.computeTightBounds()).toEqual([50, 50, 90, 90]);
        expect(diffed.toSVGString().length).toBeGreaterThan(10);
        expect(xored.toSVGString().length).toBeGreaterThan(10);
        expect(revDiffed.computeTightBounds()[2]).toBeCloseTo(130, 2);

        // Direct Path2D.op check
        const directCopy = new Path2D(svgSquare);
        directCopy.op(pB, PathOp.Intersect);
        expect(directCopy.computeTightBounds()).toEqual([50, 50, 90, 90]);

        // trim, dash, round, simplify, asWinding, stroke, transform
        const line = new Path2D('M 0 0 L 100 0');
        const trimmed = trimPath(line, 0.25, 0.75);
        expect(trimmed.computeTightBounds()[0]).toBeCloseTo(25, 1);
        expect(trimmed.computeTightBounds()[2]).toBeCloseTo(75, 1);
        expect(line.computeTightBounds()[0]).toBeCloseTo(0, 1);

        const dashed = dashPath(line, 10, 5, 2);
        expect(dashed.toSVGString()).toContain('M');

        const rounded = roundPath(pA, 12);
        expect(rounded.toSVGString()).toMatch(/[CQ]/);

        const selfOverlap = new Path2D('M 0 0 L 60 0 L 60 60 L 0 60 Z M 20 20 L 40 20 L 40 40 L 20 40 Z');
        const simplified = simplifyPath(selfOverlap);
        const wound = asWindingPath(simplified);
        expect(wound.toSVGString().length).toBeGreaterThan(0);

        const stroked = strokePath(line, { width: 8, cap: StrokeCap.Round, join: StrokeJoin.Round, miterLimit: 4 });
        const strokedBounds = stroked.computeTightBounds();
        expect(strokedBounds[3] - strokedBounds[1]).toBeCloseTo(8, 1);

        const transformed = transformPath(pA, new DOMMatrix().translate(20, 30));
        expect(transformed.computeTightBounds()[0]).toBeCloseTo(30, 1);
        expect(transformed.computeTightBounds()[1]).toBeCloseTo(40, 1);

        // Render CSG path onto CanvasBuilder
        const png = await animafy.canvas()
            .setSize(160, 160)
            .setBackground('#090D16')
            .drawPath(diffed, { fillColor: '#38BDF8', strokeColor: '#FFFFFF', strokeWidth: 2 })
            .exportPNG();
        const img = await loadImage(png);
        const c = createCanvas(160, 160);
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        // Inside pA \ pB at (25, 25) should be blue; inside pA intersect pB at (70, 70) should be background
        const insideDiff = ctx.getImageData(25, 25, 1, 1).data;
        const insideHole = ctx.getImageData(70, 70, 1, 1).data;
        expect(insideDiff[2]).toBeGreaterThan(200);
        expect(insideHole[2]).toBeLessThan(40);
    });

    it('renders conic gradients via createConicGradient, drawGradient, drawRect, and drawPath', async () => {
        const animafy = createTestClient();

        // Native createConicGradient check (0 rad starts at 3 o'clock and sweeps clockwise)
        const nativeCanvas = createCanvas(80, 80);
        const nctx = nativeCanvas.getContext('2d');
        const nativeConic = nctx.createConicGradient(0, 40, 40);
        nativeConic.addColorStop(0, '#FF0000');
        nativeConic.addColorStop(0.5, '#0000FF');
        nativeConic.addColorStop(1, '#FF0000');
        nctx.fillStyle = nativeConic;
        nctx.fillRect(0, 0, 80, 80);
        expect(nctx.getImageData(70, 40, 1, 1).data[0]).toBeGreaterThan(200);
        expect(nctx.getImageData(10, 40, 1, 1).data[2]).toBeGreaterThan(200);

        const ring = new Path2D();
        ring.rect(110, 10, 80, 80);

        const png = await animafy.canvas()
            .setSize(200, 200)
            .setBackground('#000000')
            .drawGradient('conic', 10, 10, 80, 80, [
                { offset: 0, color: '#FF0000' },
                { offset: 0.5, color: '#00FF00' },
                { offset: 1, color: '#FF0000' }
            ], 0)
            .drawPath(ring, {
                gradient: {
                    type: 'conic',
                    stops: [
                        { offset: 0, color: '#0000FF' },
                        { offset: 0.5, color: '#FFFF00' },
                        { offset: 1, color: '#0000FF' }
                    ],
                    centerX: 150,
                    centerY: 50,
                    startAngle: 0
                }
            })
            .drawRect(10, 110, 80, 80, {
                gradient: {
                    type: 'conic',
                    stops: [
                        { offset: 0, color: '#EC4899' },
                        { offset: 0.5, color: '#06B6D4' },
                        { offset: 1, color: '#EC4899' }
                    ],
                    angle: 90
                }
            })
            .exportPNG();

        const img = await loadImage(png);
        const check = createCanvas(200, 200);
        const ctx = check.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // 3 o'clock of first conic box (80, 50) vs 9 o'clock (20, 50) should differ sharply (red vs green)
        const rightPx = ctx.getImageData(80, 50, 1, 1).data;
        const leftPx = ctx.getImageData(20, 50, 1, 1).data;
        expect(rightPx[0]).toBeGreaterThan(200);
        expect(leftPx[1]).toBeGreaterThan(200);

        // 3 o'clock of second conic path (180, 50) vs 9 o'clock (120, 50) should differ (blue vs yellow)
        const ringRight = ctx.getImageData(180, 50, 1, 1).data;
        const ringLeft = ctx.getImageData(120, 50, 1, 1).data;
        expect(ringRight[2]).toBeGreaterThan(200);
        expect(ringLeft[0]).toBeGreaterThan(200);
        expect(ringLeft[1]).toBeGreaterThan(200);
    });

    it('renders repeating patterns with DOMMatrix transforms from Buffer, file path, and AnimatedAsset', async () => {
        const animafy = createTestClient();

        // Build an 8x8 tile with 4x4 colored quadrants
        const tileCanvas = createCanvas(8, 8);
        const tctx = tileCanvas.getContext('2d');
        tctx.fillStyle = '#EF4444';
        tctx.fillRect(0, 0, 4, 4);
        tctx.fillStyle = '#3B82F6';
        tctx.fillRect(4, 0, 4, 4);
        tctx.fillStyle = '#10B981';
        tctx.fillRect(0, 4, 4, 4);
        tctx.fillStyle = '#F59E0B';
        tctx.fillRect(4, 4, 4, 4);
        const tileBuf = tileCanvas.encodeSync('png');

        // Native createPattern + pattern.setTransform check
        const tileImg = await loadImage(tileBuf);
        const nativeC = createCanvas(32, 32);
        const nctx = nativeC.getContext('2d');
        const pat = nctx.createPattern(tileImg, 'repeat');
        expect(pat).not.toBeNull();
        pat!.setTransform(new DOMMatrix().scale(2, 2));
        nctx.fillStyle = pat!;
        nctx.fillRect(0, 0, 32, 32);
        // At 2x scale, (2, 2) is red and (10, 2) is blue
        expect(nctx.getImageData(2, 2, 1, 1).data[0]).toBeGreaterThan(200);
        expect(nctx.getImageData(10, 2, 1, 1).data[2]).toBeGreaterThan(200);

        // Save tile PNG to temp file to verify file-path preload in AnimationRenderer.loadAssets
        const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'animafy-pat-'));
        tempDirs.push(tmpDir);
        const tilePath = path.join(tmpDir, 'tile.png');
        const { writeFileSync } = await import('node:fs');
        writeFileSync(tilePath, tileBuf);

        const patternPathObj = new Path2D();
        patternPathObj.rect(80, 0, 80, 80);

        const staticPng = await animafy.canvas()
            .setSize(160, 80)
            .drawPattern(tileBuf, 0, 0, 80, 80, {
                repeat: 'repeat',
                transform: { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }
            })
            .drawPath(patternPathObj, {
                pattern: {
                    source: tilePath,
                    repeat: 'repeat',
                    transform: { a: 2, d: 2 }
                }
            })
            .exportPNG();

        const staticImg = await loadImage(staticPng);
        const checkC = createCanvas(160, 80);
        const cctx = checkC.getContext('2d');
        cctx.drawImage(staticImg, 0, 0);
        // Verify repeated tile at x=16+2=18 (red) and x=80+10=90 (blue)
        expect(cctx.getImageData(18, 2, 1, 1).data[0]).toBeGreaterThan(200);
        expect(cctx.getImageData(90, 2, 1, 1).data[2]).toBeGreaterThan(200);

        // AnimatedAsset pattern source (2-frame Animated WebP switching solid red -> green)
        const mux = new WebpMuxer(16, 16, { quality: 100 });
        for (const col of ['#FF0000', '#00FF00']) {
            const fc = createCanvas(16, 16);
            const fctx = fc.getContext('2d');
            fctx.fillStyle = col;
            fctx.fillRect(0, 0, 16, 16);
            mux.addFrame(fctx.getImageData(0, 0, 16, 16).data, 16, 16, 100);
        }
        const animTileWebp = mux.finish();

        const animWebp = await animafy.canvas()
            .setSize(64, 64)
            .drawPattern(animTileWebp, 0, 0, 64, 64, { repeat: 'repeat' })
            .exportWebP({ fps: 10, duration: 200, quality: 100 });

        const decoded = await new WebpDecoder().decode(animWebp);
        expect(decoded.frames.length).toBeGreaterThanOrEqual(2);
        // Frame 0 red, Frame 1 green
        expect(decoded.frames[0].data[0]).toBeGreaterThan(200);
        expect(decoded.frames[0].data[1]).toBeLessThan(30);
        expect(decoded.frames[1].data[1]).toBeGreaterThan(200);
        expect(decoded.frames[1].data[0]).toBeLessThan(30);
    });

    it('supports 2D transforms, clipPath fillRules, curve primitives, lineDash, and per-frame isolation', async () => {
        const animafy = createTestClient();

        // Even-odd nested clipPath + curve primitives + transforms
        const nestedClip = new Path2D();
        nestedClip.rect(20, 20, 120, 120);
        nestedClip.rect(50, 50, 60, 60);

        const png = await animafy.canvas()
            .setSize(220, 160)
            .setBackground('#0A0A0A')
            .pushState()
            .clipPath(nestedClip, 'evenodd')
            .drawRect(0, 0, 220, 160, '#22C55E')
            .popState()
            .pushState()
            .translate(160, 80)
            .rotate(Math.PI / 4)
            .scale(1, 1)
            .transform(1, 0, 0, 1, 0, 0)
            .drawRect(-15, -15, 30, 30, '#38BDF8')
            .resetTransform()
            .setTransform({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
            .popState()
            .setLineDash([8, 4], 2)
            .drawCurve([
                { type: 'moveTo', x: 10, y: 150 },
                { type: 'quadraticCurveTo', cpx: 60, cpy: 120, x: 110, y: 150 },
                { type: 'bezierCurveTo', cp1x: 130, cp1y: 130, cp2x: 160, cp2y: 170, x: 190, y: 145 },
                { type: 'arcTo', x1: 205, y1: 145, x2: 205, y2: 125, radius: 10 },
                { type: 'ellipse', x: 185, y: 35, radiusX: 18, radiusY: 10, rotation: 0.3 },
                { type: 'closePath' }
            ], { strokeColor: '#F59E0B', strokeWidth: 2, lineDash: [6, 3], lineDashOffset: 1 })
            .exportPNG();

        const img = await loadImage(png);
        const c = createCanvas(220, 160);
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Even-odd clip: (35, 35) is green, inner hole (80, 80) remains #0A0A0A
        expect(ctx.getImageData(35, 35, 1, 1).data[1]).toBeGreaterThan(150);
        expect(ctx.getImageData(80, 80, 1, 1).data[1]).toBeLessThan(30);
        // Rotated square center at (160, 80) is sky blue
        expect(ctx.getImageData(160, 80, 1, 1).data[2]).toBeGreaterThan(200);

        // Prefix/frame isolation: unbalanced translate + clipPath + setLineDash + setAntialias before .animate()
        // must NOT leak or double-apply across frames!
        const isolatedWebp = await animafy.canvas()
            .setSize(120, 80)
            .setBackground('#000000')
            .translate(20, 10)
            .setLineDash([4, 4], 2)
            .setAntialias('none')
            .animate((frame, state) => {
                // If translate(20, 10) leaked or compounded across frames, rect position would drift!
                // With per-frame state reset + safe staticPrefixCount, (20 + 10, 10 + 10) = (30, 20) on every frame.
                const color = state.frameIndex === 0 ? '#FF0000' : '#00FF00';
                frame.drawRect(10, 10, 20, 20, color);
            }, 150)
            .exportWebP({ fps: 15, duration: 150, quality: 100 });

        const decoded = await new WebpDecoder().decode(isolatedWebp);
        expect(decoded.frames.length).toBeGreaterThanOrEqual(2);
        // On last frame, pixel at (40, 30) (inside translated 30..50, 20..40) must be pure green (0, 255, 0)
        // and pixel at (15, 15) (untranslated) must remain black (0, 0, 0).
        const last = decoded.frames[decoded.frames.length - 1];
        const insideIdx = (30 * 120 + 40) * 4;
        const outsideIdx = (15 * 120 + 15) * 4;
        expect(last.data[insideIdx + 1]).toBe(255);
        expect(last.data[outsideIdx]).toBe(0);
        expect(last.data[outsideIdx + 1]).toBe(0);
    });

    it('renders crisp un-antialiased pixels with antialias="none" compared to default antialiasing', async () => {
        const animafy = createTestClient();

        const renderDiagonal = (mode: 'default' | 'none') =>
            animafy.canvas()
                .setSize(64, 64)
                .setBackground('#000000')
                .setAntialias(mode)
                .drawPath('M 4 60 L 60 4 L 60 60 Z', { fillColor: '#FFFFFF' })
                .exportPNG();

        const [aaBuf, crispBuf] = await Promise.all([renderDiagonal('default'), renderDiagonal('none')]);
        const [aaImg, crispImg] = await Promise.all([loadImage(aaBuf), loadImage(crispBuf)]);

        const countGrayPixels = (img: Awaited<ReturnType<typeof loadImage>>) => {
            const c = createCanvas(64, 64);
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const data = ctx.getImageData(0, 0, 64, 64).data;
            let intermediate = 0;
            for (let i = 0; i < data.length; i += 4) {
                const r = data[i];
                if (r > 0 && r < 255) intermediate++;
            }
            return intermediate;
        };

        expect(countGrayPixels(aaImg)).toBeGreaterThan(10);
        expect(countGrayPixels(crispImg)).toBe(0);
    });

    it('configures Display-P3 wide color gamut on native contexts, CanvasBuilder, and TimelineBuilder', async () => {
        const animafy = createTestClient();

        const p3Canvas = createCanvas(32, 32);
        const p3Ctx = p3Canvas.getContext('2d', { colorSpace: 'display-p3' });
        expect(p3Ctx.getContextAttributes().colorSpace).toBe('display-p3');

        let observedColorSpace: string | undefined;
        const p3Png = await animafy.canvas()
            .setSize(64, 64)
            .setColorSpace('display-p3')
            .drawCustom((ctx) => {
                observedColorSpace = ctx.getContextAttributes().colorSpace;
                ctx.fillStyle = 'color(display-p3 1 0 0)';
                ctx.fillRect(0, 0, 64, 64);
            })
            .exportPNG();
        expect(observedColorSpace).toBe('display-p3');
        expect((await loadImage(p3Png)).width).toBe(64);

        let timelineSceneColorSpace: string | undefined;
        const p3Webp = await animafy.timeline()
            .setSize(64, 64)
            .setFPS(10)
            .setColorSpace('display-p3')
            .addScene((c) => {
                c.drawCustom((ctx) => {
                    timelineSceneColorSpace = ctx.getContextAttributes().colorSpace;
                    ctx.fillStyle = 'color(display-p3 0 1 0)';
                    ctx.fillRect(0, 0, 64, 64);
                });
            }, 150)
            .transition('fade', 150)
            .addScene((c) => {
                c.setBackground('#000000');
            }, 150)
            .exportWebP(100);
        expect(timelineSceneColorSpace).toBe('display-p3');
        expect((await new WebpDecoder().decode(p3Webp)).width).toBe(64);
    });

    it('forwards options.colorSpace="display-p3" through CanvasBuilder.export() and static exporters without prior setColorSpace()', async () => {
        const animafy = createTestClient();
        const observedSpaces: string[] = [];

        const builder = animafy.canvas()
            .setSize(48, 48)
            .drawCustom((ctx) => {
                observedSpaces.push(ctx.getContextAttributes().colorSpace);
                ctx.fillStyle = 'color(display-p3 1 0.1 0.1)';
                ctx.fillRect(0, 0, 48, 48);
            });

        const pngBuf = await builder.export('png', { colorSpace: 'display-p3' });
        const jpegBuf = await builder.export('jpeg', { colorSpace: 'display-p3', jpeg: 85 });
        const avifBuf = await builder.export('avif', { colorSpace: 'display-p3', avif: { quality: 80, speed: 9 } });
        const staticWebpBuf = await builder.exportStaticWebP(90, 'display-p3');
        const stream = await builder.exportStream('png', undefined, 'display-p3');
        const reader = stream.getReader();
        while (!(await reader.read()).done) {
            // Drain stream to ensure full render completion
        }
        const dataUrl = await builder.exportDataURL('image/png', undefined, 'display-p3');
        const blob = await builder.exportBlob({ type: 'image/png' }, 'display-p3');

        expect((await loadImage(pngBuf)).width).toBe(48);
        expect((await loadImage(jpegBuf)).width).toBe(48);
        expect((await loadImage(avifBuf)).width).toBe(48);
        expect((await loadImage(staticWebpBuf)).width).toBe(48);
        expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
        expect(blob.size).toBeGreaterThan(20);
        expect(observedSpaces).toEqual([
            'display-p3',
            'display-p3',
            'display-p3',
            'display-p3',
            'display-p3',
            'display-p3',
            'display-p3'
        ]);
    });

    it('exercises variable fonts, Blink shaper typography attributes, text renderer toggle, and GlobalFonts lifecycle', async () => {
        const animafy = createTestClient();
        const initialTextRenderer = getTextRenderer();

        try {
            setTextRenderer('system');
            expect(getTextRenderer()).toBe('system');
            setTextRenderer('portable');
            expect(getTextRenderer()).toBe('portable');

            // Register Windows variable font (bahnschrift.ttf) if available on host
            const winFontsDir = 'C:\\Windows\\Fonts';
            const bahnPath = path.join(winFontsDir, 'bahnschrift.ttf');
            const arialPath = path.join(winFontsDir, 'arial.ttf');

            let activeFamily = 'sans-serif';
            const registeredKeys = [];

            if (existsSync(bahnPath)) {
                const varKey = animafy.registerFontKey(bahnPath, 'AnimafyVarFont', {
                    weight: '300 700',
                    style: 'normal',
                    stretch: '75% 100%'
                });
                expect(varKey).not.toBeNull();
                registeredKeys.push(varKey!);
                expect(animafy.hasFont('AnimafyVarFont')).toBe(true);
                expect(animafy.hasFontVariations('AnimafyVarFont', 400, 5, 0)).toBe(true);
                const axes = animafy.getFontVariationAxes('AnimafyVarFont', 400, 5, 0);
                expect(axes.length).toBeGreaterThan(0);
                expect(animafy.setFontAlias('AnimafyVarFont', 'AnimafyVarAlias')).toBe(true);
                expect(animafy.hasFont('AnimafyVarAlias')).toBe(true);
                activeFamily = 'AnimafyVarFont';
            }

            // Render text with all 9 Blink shaper & variable font attributes
            const drawSample = (extraOpts: Record<string, unknown>) =>
                animafy.canvas()
                    .setSize(420, 120)
                    .setBackground('#0B0F19')
                    .drawText('Studio Variable Typography', 210, 68, {
                        fontFamily: activeFamily,
                        fontSize: 28,
                        align: 'center',
                        color: '#FFFFFF',
                        fontVariationSettings: '"wght" 700',
                        fontFeatureSettings: '"liga" 1, "kern" 1',
                        direction: 'ltr',
                        fontVariantCaps: 'small-caps',
                        fontKerning: 'normal',
                        fontStretch: 'condensed',
                        wordSpacing: 8,
                        textRendering: 'optimizeLegibility',
                        lang: 'en',
                        ...extraOpts
                    })
                    .exportPNG();

            const wideWordSpacingPng = await drawSample({ wordSpacing: 16 });
            const stringWordSpacingPng = await drawSample({ wordSpacing: '0px', direction: 'rtl', textRendering: 'optimizeSpeed' });
            expect(wideWordSpacingPng.equals(stringWordSpacingPng)).toBe(false);

            // FontKey removal, batch removal, loadFontsFromDir, and removeAllFonts
            if (existsSync(arialPath)) {
                const tmpFontDir = mkdtempSync(path.join(os.tmpdir(), 'animafy-fonts-'));
                tempDirs.push(tmpFontDir);
                copyFileSync(arialPath, path.join(tmpFontDir, 'ArialCopy.ttf'));

                const loadedCount = animafy.loadFontsFromDir(tmpFontDir);
                expect(loadedCount).toBeGreaterThanOrEqual(1);

                const arialBoldPath = path.join(winFontsDir, 'arialbd.ttf');
                const k1 = animafy.registerFontKey(arialPath, 'BatchFontOne', { weight: '400', style: 'normal' });
                const k2 = animafy.registerFontKey(arialPath, 'BatchFontTwo', { weight: '400', style: 'normal' });
                const k3 = animafy.registerFontKey(existsSync(arialBoldPath) ? arialBoldPath : bahnPath, 'BatchFontThree');
                expect(k1).not.toBeNull();
                expect(k2).not.toBeNull();
                expect(k3).not.toBeNull();

                expect(animafy.removeFont(k1!)).toBe(true);
                expect(animafy.hasFont('BatchFontOne')).toBe(false);

                const batchRemoved = animafy.removeFonts([k2!, k3!]);
                expect(batchRemoved).toBeGreaterThanOrEqual(1);
                expect(animafy.hasFont('BatchFontThree')).toBe(false);

                // Register one more and test removeAllFonts(), then restore Arial for subsequent tests
                animafy.registerFont(arialPath, 'TempBeforeClear');
                expect(animafy.hasFont('TempBeforeClear')).toBe(true);
                const cleared = animafy.removeAllFonts();
                expect(cleared).toBeGreaterThanOrEqual(1);
                expect(GlobalFonts.has('TempBeforeClear')).toBe(false);

                GlobalFonts.registerFromPath(arialPath, 'Arial');
            }
        } finally {
            setTextRenderer(initialTextRenderer);
        }
    });
});
