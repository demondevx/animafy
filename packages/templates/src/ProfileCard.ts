import type { CanvasBuilder, DiscordStatus } from 'animafy-core';
import {
    LABEL_TEXT_STYLE,
    STUDIO_TEXT_STYLE,
    createCrestPath,
    resolveTheme,
    type TemplateColorSpace,
    type ThemeColors
} from './themes.js';

export interface ProfileCardOptions {
    username: string;
    avatarUrl: string | Buffer;
    bio?: string;
    badges?: string[];
    stats?: Array<{ label: string; value: string }>;
    bannerUrl?: string | Buffer;
    status?: DiscordStatus;
    decorationUrl?: string | Buffer;
    role?: string;
    theme?: string;
    accentColor?: string;
    customColors?: Partial<ThemeColors>;
    /** Optional output color space ('srgb' | 'display-p3'). */
    colorSpace?: TemplateColorSpace;
}

export function buildProfileCard(canvas: CanvasBuilder, opts: ProfileCardOptions): void {
    const t = resolveTheme(opts.theme ?? 'neon', opts.customColors);
    const accent = opts.accentColor ?? t.accent;
    const accent2 = t.accentSecondary;

    canvas.setSize(840, 440).setBackground(t.background);
    if (opts.colorSpace) {
        canvas.setColorSpace(opts.colorSpace);
    }

    // Full-bleed atmospheric backdrop
    canvas.drawGradient(
        'linear',
        0,
        0,
        840,
        440,
        [
            { offset: 0, color: t.background },
            { offset: 1, color: t.backgroundEnd }
        ],
        135
    );

    // Hero top banner (y = 18..154 inside outer rounded frame)
    if (opts.bannerUrl) {
        canvas.drawImage(opts.bannerUrl, 18, 18, 804, 138, {
            fit: 'cover',
            radius: [22, 22, 0, 0]
        });
        canvas.drawRect(18, 18, 804, 138, {
            gradient: {
                type: 'linear',
                stops: [
                    { offset: 0, color: 'rgba(0,0,0,0.08)' },
                    { offset: 1, color: 'rgba(9,9,15,0.65)' }
                ],
                angle: 90
            },
            radius: [22, 22, 0, 0]
        });
    } else {
        canvas.drawRect(18, 18, 804, 138, {
            gradient: {
                type: 'linear',
                stops: [
                    { offset: 0, color: accent },
                    { offset: 0.55, color: accent2 },
                    { offset: 1, color: t.surface }
                ],
                angle: 25
            },
            radius: [22, 22, 0, 0]
        });
        canvas.drawRect(18, 18, 804, 138, {
            gradient: {
                type: 'conic',
                stops: [
                    { offset: 0, color: accent },
                    { offset: 0.45, color: accent2 },
                    { offset: 1, color: accent }
                ],
                centerX: 690,
                centerY: 42,
                startAngle: 0.4
            },
            radius: [22, 22, 0, 0],
            opacity: 0.2
        });
        canvas.drawParticles({
            x: 18,
            y: 18,
            width: 804,
            height: 138,
            count: 18,
            style: 'sparkles',
            colors: ['#FFFFFF', accent],
            opacity: 0.55,
            seed: 912
        });
    }

    // Main frosted card body below hero banner
    canvas.drawGlassRect(18, 140, 804, 282, {
        blur: 18,
        tintColor: t.surfaceGlass,
        borderColor: t.border,
        borderWidth: 1.5,
        radius: [0, 0, 22, 22],
        shadow: { blur: 28, offsetY: 12, color: 'rgba(0,0,0,0.45)' }
    });

    // Corner crest accent on hero banner and dashed orbital ring around avatar
    canvas.drawPath(createCrestPath(796, 44, 7), {
        fillColor: '#FFFFFF',
        opacity: 0.45
    });

    // Dark cutout backing circle around avatar overlapping hero seam
    canvas.drawCircle(114, 146, 66, t.surface);

    canvas
        .pushState()
        .setOpacity(0.35)
        .drawCircle(114, 146, 72, undefined, accent, 1.2, {
            lineDash: [4, 6]
        })
        .popState();

    // Avatar overlapping hero banner
    canvas.drawAvatar(opts.avatarUrl, 114, 146, 58, {
        borderGradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        borderWidth: 4,
        glowColor: t.accentGlow,
        glowBlur: 20,
        backgroundColor: t.surface,
        status: opts.status ?? 'online',
        statusBgColor: t.surface,
        decorationUrl: opts.decorationUrl
    });

    // Optional Role Pill top-right of card body
    if (opts.role) {
        canvas.drawBadge(opts.role.toUpperCase(), 792, 162, {
            align: 'right',
            gradient: [
                { offset: 0, color: accent },
                { offset: 1, color: accent2 }
            ],
            textColor: '#FFFFFF',
            fontSize: 12,
            fontWeight: 'extrabold',
            paddingX: 14,
            paddingY: 6,
            letterSpacing: 1
        });
    }

    // Username & inline badges row
    canvas.drawText(opts.username, 200, 184, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 30,
        fontWeight: 'extrabold',
        color: t.primaryText,
        maxWidth: opts.role ? 410 : 580,
        maxLines: 1,
        ellipsis: true
    });

    if (opts.badges && opts.badges.length > 0) {
        const badgeText = opts.badges.join('  ');
        canvas.drawText(badgeText, 200, 216, {
            ...STUDIO_TEXT_STYLE,
            fontSize: 20,
            fontWeight: 'semibold',
            color: t.secondaryText
        });
    }

    // Subtle dashed separator before bio and stat cards
    canvas.drawLine(48, 238, 792, 238, t.border, 1, 'round', {
        lineDash: [4, 6]
    });

    // Bio text (cleanly wrapped up to 2 lines with ellipsis)
    if (opts.bio) {
        canvas.drawText(opts.bio, 48, 266, {
            ...STUDIO_TEXT_STYLE,
            fontSize: 16,
            fontWeight: 'medium',
            color: t.secondaryText,
            maxWidth: 744,
            maxLines: 2,
            lineHeight: 1.4,
            ellipsis: true
        });
    }

    // Individual frosted stat cards row
    if (opts.stats && opts.stats.length > 0) {
        const visibleStats = opts.stats.slice(0, 4);
        const gap = 16;
        const totalW = 744;
        const cardW = (totalW - gap * (visibleStats.length - 1)) / visibleStats.length;
        const startX = 48;
        const boxY = 324;
        const boxH = 74;

        visibleStats.forEach((stat, i) => {
            const bx = startX + i * (cardW + gap);
            const centerX = bx + cardW / 2;

            canvas.drawRect(bx, boxY, cardW, boxH, {
                fillColor: 'rgba(255, 255, 255, 0.04)',
                strokeColor: t.border,
                strokeWidth: 1,
                radius: 14
            });

            canvas.drawText(stat.value, centerX, boxY + 38, {
                ...STUDIO_TEXT_STYLE,
                fontSize: 24,
                fontWeight: 'extrabold',
                align: 'center',
                maxWidth: cardW - 20,
                maxLines: 1,
                ellipsis: true,
                gradient: {
                    stops: [
                        { offset: 0, color: accent },
                        { offset: 1, color: accent2 }
                    ],
                    angle: 0
                }
            });

            canvas.drawText(stat.label.toUpperCase(), centerX, boxY + 60, {
                ...LABEL_TEXT_STYLE,
                fontSize: 11,
                fontWeight: 'bold',
                align: 'center',
                letterSpacing: 1.4,
                color: t.secondaryText,
                maxWidth: cardW - 16,
                maxLines: 1,
                ellipsis: true
            });
        });
    }
}
