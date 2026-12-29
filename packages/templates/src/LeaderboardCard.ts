import type { CanvasBuilder } from 'animafy-core';
import {
    LABEL_TEXT_STYLE,
    STUDIO_TEXT_STYLE,
    createCrestPath,
    resolveTheme,
    type TemplateColorSpace,
    type ThemeColors
} from './themes.js';

export interface LeaderboardEntry {
    username: string;
    avatarUrl: string | Buffer;
    score: string;
    /** Optional normalized bar fill [0..1] for visual comparison. */
    progress?: number;
}

export interface LeaderboardCardOptions {
    title?: string;
    subtitle?: string;
    entries: LeaderboardEntry[];
    bannerUrl?: string | Buffer;
    theme?: string;
    accentColor?: string;
    customColors?: Partial<ThemeColors>;
    /** Optional output color space ('srgb' | 'display-p3'). */
    colorSpace?: TemplateColorSpace;
}

export function buildLeaderboardCard(canvas: CanvasBuilder, opts: LeaderboardCardOptions): void {
    const t = resolveTheme(opts.theme ?? 'neon', opts.customColors);
    const accent = opts.accentColor ?? t.accent;
    const accent2 = t.accentSecondary;

    const entries = opts.entries.slice(0, 10);
    const headerHeight = 96;
    const rowHeight = 62;
    const rowGap = 8;
    const paddingBottom = 24;
    const width = 760;
    const totalHeight = headerHeight + entries.length * (rowHeight + rowGap) + paddingBottom;

    canvas.setSize(width, totalHeight).setBackground(t.background);
    if (opts.colorSpace) {
        canvas.setColorSpace(opts.colorSpace);
    }

    if (opts.bannerUrl) {
        canvas.drawImage(opts.bannerUrl, 0, 0, width, totalHeight, { fit: 'cover' });
        canvas.drawRect(0, 0, width, totalHeight, 'rgba(8, 8, 16, 0.68)');
    } else {
        canvas.drawGradient(
            'linear',
            0,
            0,
            width,
            totalHeight,
            [
                { offset: 0, color: t.background },
                { offset: 1, color: t.backgroundEnd }
            ],
            145
        );
        canvas.drawRect(width - 280, 0, 280, headerHeight, {
            gradient: {
                type: 'conic',
                stops: [
                    { offset: 0, color: accent },
                    { offset: 0.45, color: accent2 },
                    { offset: 1, color: 'rgba(0,0,0,0)' }
                ],
                centerX: width - 90,
                centerY: 28,
                startAngle: 0.25
            },
            opacity: 0.14
        });
    }

    // Header title + accent pill
    canvas.drawText(opts.title ?? 'Leaderboard', 32, 52, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 30,
        fontWeight: 'extrabold',
        color: t.primaryText
    });

    canvas.drawText((opts.subtitle ?? `TOP ${entries.length} PLAYERS`).toUpperCase(), 32, 76, {
        ...LABEL_TEXT_STYLE,
        fontSize: 12,
        fontWeight: 'bold',
        letterSpacing: 1.8,
        color: t.secondaryText
    });

    canvas.drawLine(32, 86, width - 32, 86, t.border, 1, 'round', {
        lineDash: [4, 6]
    });

    canvas.drawBadge('LIVE STANDINGS', width - 32, 34, {
        align: 'right',
        gradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        fontSize: 11,
        fontWeight: 'extrabold',
        paddingX: 14,
        paddingY: 6,
        letterSpacing: 1
    });

    const podiumColors = ['#FBBF24', '#E2E8F0', '#F97316']; // Gold, Silver, Bronze

    entries.forEach((entry, i) => {
        const y = headerHeight + i * (rowHeight + rowGap);
        const isTop3 = i < 3;
        const medalColor = isTop3 ? podiumColors[i] : t.secondaryText;

        canvas.drawGlassRect(24, y, width - 48, rowHeight, {
            blur: 14,
            tintColor: isTop3 ? 'rgba(255, 255, 255, 0.06)' : t.surfaceGlass,
            borderColor: isTop3 ? medalColor + '55' : t.border,
            borderWidth: 1,
            radius: 14
        });

        // Rank Pill / Number
        canvas.drawRect(38, y + 15, 44, 32, {
            fillColor: isTop3 ? medalColor + '22' : 'rgba(255,255,255,0.05)',
            strokeColor: isTop3 ? medalColor : t.border,
            strokeWidth: 1,
            radius: 9
        });
        canvas.drawText(`#${i + 1}`, 60, y + 36, {
            ...STUDIO_TEXT_STYLE,
            fontFeatureSettings: '"tnum" 1',
            fontSize: 15,
            fontWeight: 'extrabold',
            align: 'center',
            color: isTop3 ? medalColor : t.secondaryText
        });

        // Avatar
        canvas.drawAvatar(entry.avatarUrl, 114, y + rowHeight / 2, 20, {
            borderColor: isTop3 ? medalColor : accent,
            borderWidth: 2,
            backgroundColor: t.surface
        });

        // Username
        canvas.drawText(entry.username, 148, y + 37, {
            ...STUDIO_TEXT_STYLE,
            fontSize: 18,
            fontWeight: 'bold',
            color: t.primaryText,
            maxWidth: 340,
            maxLines: 1,
            ellipsis: true
        });

        // Right-aligned score and podium crest
        canvas.drawText(entry.score, width - 48, y + 37, {
            ...STUDIO_TEXT_STYLE,
            fontFeatureSettings: '"tnum" 1',
            fontSize: 18,
            fontWeight: 'extrabold',
            align: 'right',
            color: isTop3 ? medalColor : accent
        });

        if (isTop3) {
            canvas.drawPath(createCrestPath(width - 34, y + rowHeight / 2, 4.5), {
                fillColor: medalColor,
                opacity: 0.78
            });
        }
    });
}
