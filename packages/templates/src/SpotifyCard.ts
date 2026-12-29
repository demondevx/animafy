import type { CanvasBuilder } from 'animafy-core';
import {
    LABEL_TEXT_STYLE,
    STUDIO_TEXT_STYLE,
    createConicRingPath,
    createCrestPath,
    resolveTheme,
    type TemplateColorSpace,
    type ThemeColors
} from './themes.js';

export interface SpotifyCardOptions {
    title: string;
    artist: string;
    album?: string;
    albumArtUrl: string | Buffer;
    /** Elapsed playback time in milliseconds. */
    elapsedMs: number;
    /** Total track duration in milliseconds. */
    durationMs: number;
    theme?: string;
    accentColor?: string;
    customColors?: Partial<ThemeColors>;
    /** Optional output color space ('srgb' | 'display-p3'). */
    colorSpace?: TemplateColorSpace;
}

export function buildSpotifyCard(canvas: CanvasBuilder, opts: SpotifyCardOptions): void {
    const t = resolveTheme(opts.theme ?? 'emerald', opts.customColors);
    const accent = opts.accentColor ?? '#1DB954';
    const accent2 = opts.accentColor ? t.accentSecondary : '#34D399';
    const progress = Math.max(0, Math.min(1, opts.durationMs > 0 ? opts.elapsedMs / opts.durationMs : 0));

    canvas.setSize(760, 240).setBackground(t.background);
    if (opts.colorSpace) {
        canvas.setColorSpace(opts.colorSpace);
    }

    // Blurred album cover backdrop for rich Apple Music / Spotify ambient color bloom
    canvas.drawImage(opts.albumArtUrl, 0, 0, 760, 240, { fit: 'cover' });
    canvas.drawRect(0, 0, 760, 240, 'rgba(8, 10, 16, 0.62)');

    canvas.drawGlassRect(16, 16, 728, 208, {
        blur: 24,
        tintColor: 'rgba(14, 18, 26, 0.70)',
        borderColor: 'rgba(255, 255, 255, 0.14)',
        borderWidth: 1.5,
        radius: 22,
        shadow: { blur: 28, offsetY: 10, color: 'rgba(0,0,0,0.5)' }
    });

    // Subtle conic studio sheen across the glass panel
    canvas.drawRect(16, 16, 728, 208, {
        gradient: {
            type: 'conic',
            stops: [
                { offset: 0, color: accent },
                { offset: 0.4, color: accent2 },
                { offset: 0.8, color: 'rgba(255, 255, 255, 0.14)' },
                { offset: 1, color: accent }
            ],
            centerX: 120,
            centerY: 120,
            startAngle: -0.5
        },
        radius: 22,
        opacity: 0.08
    });

    // Crisp rounded album cover art with shadow
    canvas.drawImage(opts.albumArtUrl, 38, 38, 164, 164, {
        fit: 'cover',
        radius: 16,
        borderColor: 'rgba(255, 255, 255, 0.16)',
        borderWidth: 1,
        shadow: { blur: 22, offsetY: 8, color: 'rgba(0, 0, 0, 0.55)' }
    });

    // NOW PLAYING label with geometric crest accent
    canvas.drawPath(createCrestPath(218, 54, 4.5), {
        fillColor: accent,
        opacity: 0.85
    });
    canvas.drawText('NOW PLAYING', 230, 58, {
        ...LABEL_TEXT_STYLE,
        fontSize: 11,
        fontWeight: 'extrabold',
        letterSpacing: 2.2,
        color: accent
    });

    // Animated 4-bar audio equalizer wave on top-right
    canvas.animate((frame, state) => {
        const eqX = 684;
        const eqBottomY = 62;
        const barW = 5;
        const gap = 4;
        const phases = [0, 0.28, 0.58, 0.82];

        phases.forEach((ph, idx) => {
            const wave = 0.3 + 0.7 * state.ease.pulse(state.progress * 2 + ph);
            const h = Math.round(6 + 16 * wave);
            frame.drawRect(eqX + idx * (barW + gap), eqBottomY - h, barW, h, {
                gradient: {
                    type: 'linear',
                    stops: [
                        { offset: 0, color: accent2 },
                        { offset: 1, color: accent }
                    ],
                    angle: 90
                },
                radius: 2.5
            });
        });
    }, 1400);

    // Track Title
    canvas.drawText(opts.title, 230, 98, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 28,
        fontWeight: 'extrabold',
        color: '#FFFFFF',
        maxWidth: 486,
        maxLines: 1,
        ellipsis: true
    });

    // Artist & Album
    const subline = opts.album ? `${opts.artist}  •  ${opts.album}` : opts.artist;
    canvas.drawText(subline, 230, 128, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 16,
        fontWeight: 'semibold',
        color: '#CBD5E1',
        maxWidth: 486,
        maxLines: 1,
        ellipsis: true
    });

    // Subtle dashed separator above playback scrubber
    canvas.drawLine(230, 146, 716, 146, 'rgba(255, 255, 255, 0.12)', 1, 'round', {
        lineDash: [3, 5]
    });

    // Progress Scrubber Bar + Playhead Knob
    const barX = 230;
    const barY = 164;
    const barW = 486;
    const barH = 8;

    canvas.drawProgressBar(barX, barY, barW, barH, progress, {
        gradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        bgColor: 'rgba(255, 255, 255, 0.14)',
        glowColor: accent + '88',
        glowBlur: 10,
        gloss: false,
        radius: 4
    });

    // Glowing scrubber playhead dot with conic aura ring
    const knobX = barX + barW * progress;
    const knobY = barY + barH / 2;
    canvas.drawPath(createConicRingPath(knobX, knobY, 8.5, 11.5), {
        gradient: {
            type: 'conic',
            stops: [
                { offset: 0, color: accent },
                { offset: 0.5, color: accent2 },
                { offset: 1, color: accent }
            ],
            centerX: knobX,
            centerY: knobY,
            startAngle: 0
        },
        opacity: 0.5
    });
    canvas.drawCircle(knobX, knobY, 6.5, '#FFFFFF', accent, 2);

    // Timestamps
    canvas.drawText(formatDuration(opts.elapsedMs), barX, 194, {
        ...STUDIO_TEXT_STYLE,
        fontFeatureSettings: '"tnum" 1',
        fontSize: 12,
        fontWeight: 'bold',
        color: '#94A3B8'
    });

    canvas.drawText(formatDuration(opts.durationMs), barX + barW, 194, {
        ...STUDIO_TEXT_STYLE,
        fontFeatureSettings: '"tnum" 1',
        fontSize: 12,
        fontWeight: 'bold',
        align: 'right',
        color: '#94A3B8'
    });
}

function formatDuration(ms: number): string {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
