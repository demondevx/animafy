import type { CanvasBuilder, DiscordStatus } from 'animafy-core';
import {
    LABEL_TEXT_STYLE,
    STUDIO_TEXT_STYLE,
    createConicRingPath,
    createCrestPath,
    resolveTheme,
    type TemplateColorSpace,
    type ThemeColors
} from './themes.js';

export interface RankCardOptions {
    username: string;
    avatarUrl: string | Buffer;
    level: number;
    xp: number;
    maxXp: number;
    rank: number;
    /** Optional custom background banner image URL or Buffer. */
    bannerUrl?: string | Buffer;
    /** Optional Discord presence status badge ('online' | 'idle' | 'dnd' | 'streaming' | 'offline'). */
    status?: DiscordStatus;
    /** Optional Discord avatar decoration image URL or Buffer. */
    decorationUrl?: string | Buffer;
    /** Optional role or title tag pill next to username. */
    tag?: string;
    theme?: string;
    accentColor?: string;
    customColors?: Partial<ThemeColors>;
    /** Optional output color space ('srgb' | 'display-p3'). */
    colorSpace?: TemplateColorSpace;
}

export function buildRankCard(canvas: CanvasBuilder, opts: RankCardOptions): void {
    const t = resolveTheme(opts.theme ?? 'neon', opts.customColors);
    const accent = opts.accentColor ?? t.accent;
    const accent2 = opts.accentColor ? t.accentSecondary : t.accentSecondary;
    const targetProgress = Math.max(0, Math.min(1, opts.maxXp > 0 ? opts.xp / opts.maxXp : 0));

    canvas.setSize(934, 282).setBackground(t.background);
    if (opts.colorSpace) {
        canvas.setColorSpace(opts.colorSpace);
    }

    if (opts.bannerUrl) {
        canvas.drawImage(opts.bannerUrl, 0, 0, 934, 282, { fit: 'cover' });
        canvas.drawRect(0, 0, 934, 282, 'rgba(8, 8, 16, 0.55)');
    } else {
        canvas.drawGradient(
            'linear',
            0,
            0,
            934,
            282,
            [
                { offset: 0, color: t.background },
                { offset: 0.55, color: t.surface },
                { offset: 1, color: t.backgroundEnd }
            ],
            135
        );
        // Ambient radial light blooms behind the glass panel
        canvas
            .pushState()
            .setBlendMode('screen')
            .drawGradient(
                'radial',
                -40,
                -40,
                420,
                360,
                [
                    { offset: 0, color: t.accentGlow },
                    { offset: 1, color: 'rgba(0,0,0,0)' }
                ]
            )
            .drawGradient(
                'radial',
                620,
                80,
                360,
                280,
                [
                    { offset: 0, color: 'rgba(168, 85, 247, 0.25)' },
                    { offset: 1, color: 'rgba(0,0,0,0)' }
                ]
            )
            .popState();
    }

    // Main frosted glass card container
    canvas.drawGlassRect(18, 18, 898, 246, {
        blur: 18,
        tintColor: t.surfaceGlass,
        borderColor: t.border,
        borderWidth: 1.5,
        radius: 22,
        shadow: { blur: 28, offsetY: 10, color: 'rgba(0, 0, 0, 0.45)' }
    });

    // Subtle ambient sparkles inside card
    canvas.drawParticles({
        x: 24,
        y: 24,
        width: 886,
        height: 234,
        count: 16,
        style: 'sparkles',
        colors: [accent, accent2, '#FFFFFF'],
        opacity: 0.45,
        seed: 4201,
        durationMs: 1800
    });

    // Subtle geometric crest and conic avatar halo
    canvas.drawPath(createCrestPath(42, 42, 7), {
        fillColor: accent,
        opacity: 0.55
    });

    canvas.drawPath(createConicRingPath(124, 141, 79, 83), {
        gradient: {
            type: 'conic',
            stops: [
                { offset: 0, color: accent },
                { offset: 0.5, color: accent2 },
                { offset: 1, color: accent }
            ],
            centerX: 124,
            centerY: 141,
            startAngle: -Math.PI / 4
        },
        opacity: 0.4
    });

    canvas
        .pushState()
        .setOpacity(0.55)
        .drawCircle(124, 141, 90, undefined, t.border, 1.2, {
            lineDash: [5, 7],
            lineDashOffset: 2
        })
        .popState();

    // Avatar with neon gradient ring, glow, and optional Discord status/decoration
    canvas.drawAvatar(opts.avatarUrl, 124, 141, 72, {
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

    // Username (ExtraBold, truncated cleanly so it never collides with badges)
    canvas.drawText(opts.username, 226, 98, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 32,
        fontWeight: 'extrabold',
        color: t.primaryText,
        maxWidth: 390,
        maxLines: 1,
        ellipsis: true,
        shadow: { blur: 10, offsetY: 2, color: 'rgba(0,0,0,0.35)' }
    });

    // Subtitle or optional tag pill under username
    if (opts.tag) {
        canvas.drawBadge(opts.tag.toUpperCase(), 226, 114, {
            bgColor: 'rgba(255, 255, 255, 0.08)',
            borderColor: t.border,
            textColor: t.secondaryText,
            fontSize: 11,
            fontWeight: 'bold',
            paddingX: 10,
            paddingY: 4,
            letterSpacing: 1
        });
    } else {
        canvas.drawText(`SERVER RANKING`, 226, 130, {
            ...LABEL_TEXT_STYLE,
            fontSize: 12,
            fontWeight: 'bold',
            letterSpacing: 1.8,
            color: t.secondaryText
        });
    }

    // Top-right Rank & Level badges (right-aligned so large numbers never clip)
    canvas.drawBadge(`LEVEL ${opts.level}`, 884, 66, {
        align: 'right',
        gradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        borderColor: 'rgba(255,255,255,0.22)',
        textColor: '#FFFFFF',
        fontSize: 14,
        fontWeight: 'extrabold',
        paddingX: 14,
        paddingY: 7,
        letterSpacing: 1,
        shadow: { blur: 16, color: t.accentGlow }
    });

    canvas.drawText(`RANK #${opts.rank}`, 884, 126, {
        ...STUDIO_TEXT_STYLE,
        fontFeatureSettings: '"tnum" 1',
        fontSize: 16,
        fontWeight: 'bold',
        align: 'right',
        letterSpacing: 0.8,
        color: t.secondaryText
    });

    // Subtle dashed hairline divider above XP bar
    canvas.drawLine(226, 156, 884, 156, t.border, 1, 'round', {
        lineDash: [4, 6]
    });

    // Animated XP progress bar + rolling XP counter (rests at 100% target on static PNG exports)
    const barX = 226;
    const barY = 176;
    const barW = 658;
    const barH = 24;

    canvas.animate((frame, state) => {
        // Fill smoothly during first 72% of loop, then hold at full XP so viewers can read final stats cleanly
        const fillPhase = Math.min(1, state.progress / 0.72);
        const eased = 0.18 + 0.82 * state.ease.easeOutExpo(fillPhase);
        const curProgress = targetProgress * (state.progress >= 0.72 ? 1 : eased);
        const curXp = Math.round(opts.xp * (state.progress >= 0.72 ? 1 : eased));
        const pct = Math.round(curProgress * 100);

        frame.drawProgressBar(barX, barY, barW, barH, curProgress, {
            gradient: [
                { offset: 0, color: accent },
                { offset: 1, color: accent2 }
            ],
            bgColor: t.trackBg,
            borderColor: t.border,
            borderWidth: 1,
            glowColor: t.accentGlow,
            glowBlur: 14,
            gloss: true,
            radius: 12
        });

        // XP label left & percentage right below bar
        frame.drawText(
            `${formatCompact(curXp)} / ${formatCompact(opts.maxXp)} XP`,
            barX,
            228,
            {
                ...STUDIO_TEXT_STYLE,
                fontFeatureSettings: '"tnum" 1',
                fontSize: 14,
                fontWeight: 'semibold',
                color: t.secondaryText
            }
        );

        frame.drawText(`${pct}%`, barX + barW, 228, {
            ...STUDIO_TEXT_STYLE,
            fontFeatureSettings: '"tnum" 1',
            fontSize: 14,
            fontWeight: 'bold',
            align: 'right',
            color: t.primaryText
        });
    }, 1600);

    // Specular light shimmer sweep across the filled progress bar
    const filledW = Math.max(0, barW * targetProgress);
    if (filledW > 24) {
        canvas.drawShimmer(barX, barY, filledW, barH, {
            intensity: 0.32,
            radius: 12,
            durationMs: 1600
        });
    }
}

function formatCompact(n: number): string {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
    return n.toLocaleString('en-US');
}
