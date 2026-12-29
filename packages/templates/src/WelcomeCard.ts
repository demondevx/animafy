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

export interface WelcomeCardOptions {
    username: string;
    avatarUrl: string | Buffer;
    serverName: string;
    memberCount?: number;
    bannerUrl?: string | Buffer;
    status?: DiscordStatus;
    decorationUrl?: string | Buffer;
    subtitle?: string;
    theme?: string;
    accentColor?: string;
    customColors?: Partial<ThemeColors>;
    /** Optional output color space ('srgb' | 'display-p3'). */
    colorSpace?: TemplateColorSpace;
}

export function buildWelcomeCard(canvas: CanvasBuilder, opts: WelcomeCardOptions): void {
    const t = resolveTheme(opts.theme ?? 'neon', opts.customColors);
    const accent = opts.accentColor ?? t.accent;
    const accent2 = t.accentSecondary;

    canvas.setSize(1024, 450).setBackground(t.background);
    if (opts.colorSpace) {
        canvas.setColorSpace(opts.colorSpace);
    }

    if (opts.bannerUrl) {
        canvas.drawImage(opts.bannerUrl, 0, 0, 1024, 450, { fit: 'cover' });
        canvas.drawRect(0, 0, 1024, 450, 'rgba(8, 8, 16, 0.58)');
    } else {
        canvas.drawGradient(
            'linear',
            0,
            0,
            1024,
            450,
            [
                { offset: 0, color: t.background },
                { offset: 0.5, color: t.surface },
                { offset: 1, color: t.backgroundEnd }
            ],
            135
        );
        canvas
            .pushState()
            .setBlendMode('screen')
            .drawGradient(
                'radial',
                262,
                -30,
                500,
                380,
                [
                    { offset: 0, color: t.accentGlow },
                    { offset: 1, color: 'rgba(0,0,0,0)' }
                ]
            )
            .popState();
    }

    // Centerpiece frosted glass showcase panel
    canvas.drawGlassRect(56, 36, 912, 378, {
        blur: 20,
        tintColor: t.surfaceGlass,
        borderColor: t.border,
        borderWidth: 1.5,
        radius: 28,
        shadow: { blur: 32, offsetY: 12, color: 'rgba(0,0,0,0.48)' }
    });

    // Ambient floating sparkles
    canvas.drawParticles({
        x: 64,
        y: 44,
        width: 896,
        height: 362,
        count: 24,
        style: 'sparkles',
        colors: [accent, accent2, '#FFFFFF'],
        opacity: 0.55,
        seed: 777,
        durationMs: 2000
    });

    // Corner geometric crests and conic orbital ring around avatar
    canvas.drawPath(createCrestPath(88, 68, 7), {
        fillColor: accent,
        opacity: 0.48
    });
    canvas.drawPath(createCrestPath(936, 68, 7), {
        fillColor: accent2,
        opacity: 0.48
    });

    canvas.drawPath(createConicRingPath(512, 152, 92, 95), {
        gradient: {
            type: 'conic',
            stops: [
                { offset: 0, color: accent },
                { offset: 0.5, color: accent2 },
                { offset: 1, color: accent }
            ],
            centerX: 512,
            centerY: 152,
            startAngle: -Math.PI / 2
        },
        opacity: 0.35
    });

    canvas
        .pushState()
        .setOpacity(0.45)
        .drawCircle(512, 152, 104, undefined, t.border, 1.2, {
            lineDash: [5, 8]
        })
        .popState();

    // Breathing halo behind avatar
    canvas.animate((frame, state) => {
        const pulse = state.ease.pulse(state.progress);
        const haloR = 82 + pulse * 8;
        frame
            .pushState()
            .setOpacity(0.28 + pulse * 0.22)
            .drawCircle(512, 152, haloR, undefined, accent, 2.5)
            .popState();
    }, 2000);

    // Centered circular avatar
    canvas.drawAvatar(opts.avatarUrl, 512, 152, 72, {
        borderGradient: [
            { offset: 0, color: accent },
            { offset: 1, color: accent2 }
        ],
        borderWidth: 4,
        glowColor: t.accentGlow,
        glowBlur: 26,
        backgroundColor: t.surface,
        status: opts.status ?? 'online',
        statusBgColor: t.surface,
        decorationUrl: opts.decorationUrl
    });

    // Tracked uppercase WELCOME label (true center-aligned!)
    canvas.drawText((opts.subtitle ?? 'WELCOME TO THE SERVER').toUpperCase(), 512, 266, {
        ...LABEL_TEXT_STYLE,
        fontSize: 13,
        fontWeight: 'extrabold',
        align: 'center',
        letterSpacing: 3.2,
        color: t.secondaryText
    });

    // Centered ExtraBold Username
    canvas.drawText(opts.username, 512, 314, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 40,
        fontWeight: 'extrabold',
        align: 'center',
        color: t.primaryText,
        maxWidth: 800,
        maxLines: 1,
        ellipsis: true,
        shadow: { blur: 14, offsetY: 3, color: 'rgba(0,0,0,0.4)' }
    });

    // Server Name with gradient text fill
    canvas.drawText(opts.serverName, 512, 352, {
        ...STUDIO_TEXT_STYLE,
        fontSize: 20,
        fontWeight: 'bold',
        align: 'center',
        maxWidth: 760,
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

    // Member Count Pill Badge
    if (opts.memberCount !== undefined) {
        canvas.drawBadge(`MEMBER #${opts.memberCount.toLocaleString('en-US')}`, 512, 368, {
            align: 'center',
            bgColor: 'rgba(255, 255, 255, 0.08)',
            borderColor: t.border,
            textColor: t.primaryText,
            fontSize: 12,
            fontWeight: 'bold',
            paddingX: 16,
            paddingY: 6,
            letterSpacing: 1.4
        });
    }
}
