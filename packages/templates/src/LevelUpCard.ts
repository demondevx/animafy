import type { CanvasBuilder, DiscordStatus } from 'animafy-core';
import {
    STUDIO_TEXT_STYLE,
    createConicRingPath,
    createCrestPath,
    resolveTheme,
    type TemplateColorSpace,
    type ThemeColors
} from './themes.js';

export interface LevelUpCardOptions {
    username: string;
    avatarUrl: string | Buffer;
    oldLevel: number;
    newLevel: number;
    bannerUrl?: string | Buffer;
    status?: DiscordStatus;
    decorationUrl?: string | Buffer;
    rewardText?: string;
    theme?: string;
    accentColor?: string;
    customColors?: Partial<ThemeColors>;
    /** Optional output color space ('srgb' | 'display-p3'). */
    colorSpace?: TemplateColorSpace;
}

export function buildLevelUpCard(canvas: CanvasBuilder, opts: LevelUpCardOptions): void {
    const t = resolveTheme(opts.theme ?? 'neon', opts.customColors);
    const accent = opts.accentColor ?? t.accent;
    const accent2 = t.accentSecondary;

    canvas.setSize(680, 220).setBackground(t.background);
    if (opts.colorSpace) {
        canvas.setColorSpace(opts.colorSpace);
    }

    if (opts.bannerUrl) {
        canvas.drawImage(opts.bannerUrl, 0, 0, 680, 220, { fit: 'cover' });
        canvas.drawRect(0, 0, 680, 220, 'rgba(8, 8, 16, 0.58)');
    } else {
        canvas.drawGradient(
            'linear',
            0,
            0,
            680,
            220,
            [
                { offset: 0, color: t.background },
                { offset: 0.5, color: t.surface },
                { offset: 1, color: t.backgroundEnd }
            ],
            125
        );
        canvas
            .pushState()
            .setBlendMode('screen')
            .drawGradient(
                'radial',
                420,
                10,
                260,
                220,
                [
                    { offset: 0, color: t.accentGlow },
                    { offset: 1, color: 'rgba(0,0,0,0)' }
                ]
            )
            .popState();
    }

    canvas.drawGlassRect(16, 16, 648, 188, {
        blur: 18,
        tintColor: t.surfaceGlass,
        borderColor: t.border,
        borderWidth: 1.5,
        radius: 20,
        shadow: { blur: 24, offsetY: 8, color: 'rgba(0,0,0,0.45)' }
    });

    // Celebratory rising embers & sparkles
    canvas.drawParticles({
        x: 20,
        y: 20,
        width: 640,
        height: 180,
        count: 22,
        style: 'embers',
        colors: [accent, accent2, '#FDE047', '#FFFFFF'],
        opacity: 0.65,
        seed: 2026,
        durationMs: 1800
    });

    // Corner geometric crest and conic avatar halo
    canvas.drawPath(createCrestPath(636, 44, 7), {
        fillColor: accent,
        opacity: 0.52
    });

    canvas.drawPath(createConicRingPath(98, 110, 62, 65), {
        gradient: {
            type: 'conic',
            stops: [
                { offset: 0, color: accent },
                { offset: 0.5, color: accent2 },
                { offset: 1, color: accent }
            ],
            centerX: 98,
            centerY: 110,
            startAngle: -Math.PI / 3
        },
        opacity: 0.42
    });

    canvas
        .pushState()
        .setOpacity(0.45)
        .drawCircle(98, 110, 72, undefined, t.border, 1.2, {
            lineDash: [4, 6]
        })
        .popState();

    // Avatar
    canvas.drawAvatar(opts.avatarUrl, 98, 110, 56, {
        borderGradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        borderWidth: 4,
        glowColor: t.accentGlow,
        glowBlur: 22,
        backgroundColor: t.surface,
        status: opts.status ?? 'online',
        statusBgColor: t.surface,
        decorationUrl: opts.decorationUrl
    });

    // LEVEL UP! Pill Badge
    canvas.drawBadge('LEVEL UP!', 184, 42, {
        gradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        textColor: '#FFFFFF',
        fontSize: 11,
        fontWeight: 'extrabold',
        paddingX: 12,
        paddingY: 5,
        letterSpacing: 1.5,
        shadow: { blur: 12, color: t.accentGlow }
    });

    // Username
    canvas.drawText(opts.username, 184, 102, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 28,
        fontWeight: 'extrabold',
        color: t.primaryText,
        maxWidth: 450,
        maxLines: 1,
        ellipsis: true
    });

    // Old Level Box
    canvas.drawRect(184, 122, 82, 52, {
        fillColor: 'rgba(255, 255, 255, 0.05)',
        strokeColor: t.border,
        strokeWidth: 1,
        radius: 12
    });
    canvas.drawText(`${opts.oldLevel}`, 225, 158, {
        ...STUDIO_TEXT_STYLE,
        fontFeatureSettings: '"tnum" 1',
        fontSize: 28,
        fontWeight: 'bold',
        align: 'center',
        color: t.secondaryText
    });

    // Animated Vector Double-Chevron Arrow (never relies on font arrow glyphs!)
    canvas.animate((frame, state) => {
        const shift = state.ease.pulse(state.progress) * 5;
        const cx = 290 + shift;
        const cy = 148;

        frame.drawPolygon(
            [
                { x: cx - 8, y: cy - 10 },
                { x: cx + 2, y: cy },
                { x: cx - 8, y: cy + 10 }
            ],
            {
                closePath: false,
                strokeColor: t.secondaryText,
                strokeWidth: 3,
                lineCap: 'round',
                lineJoin: 'round'
            }
        );

        frame.drawPolygon(
            [
                { x: cx + 4, y: cy - 10 },
                { x: cx + 14, y: cy },
                { x: cx + 4, y: cy + 10 }
            ],
            {
                closePath: false,
                strokeColor: accent,
                strokeWidth: 3.5,
                lineCap: 'round',
                lineJoin: 'round',
                shadow: { blur: 10, color: t.accentGlow }
            }
        );
    }, 1800);

    // Glowing New Level Box
    canvas.drawRect(326, 118, 96, 60, {
        gradient: {
            type: 'linear',
            stops: [
                { offset: 0, color: accent },
                { offset: 1, color: accent2 }
            ],
            angle: 135
        },
        strokeColor: 'rgba(255, 255, 255, 0.28)',
        strokeWidth: 1.5,
        radius: 14,
        shadow: { blur: 20, color: t.accentGlow }
    });

    canvas.drawText(`${opts.newLevel}`, 374, 159, {
        ...STUDIO_TEXT_STYLE,
        fontFeatureSettings: '"tnum" 1',
        fontSize: 32,
        fontWeight: 'black',
        align: 'center',
        color: '#FFFFFF'
    });

    canvas.drawShimmer(326, 118, 96, 60, {
        intensity: 0.35,
        radius: 14,
        durationMs: 1800
    });

    if (opts.rewardText) {
        canvas.drawText(opts.rewardText, 444, 154, {
            ...STUDIO_TEXT_STYLE,
            fontSize: 14,
            fontWeight: 'semibold',
            color: t.secondaryText,
            maxWidth: 196,
            maxLines: 1,
            ellipsis: true
        });
    }
}
