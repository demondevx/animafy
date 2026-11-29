export type EasingFunction = (t: number) => number;

export type EasingName =
    | 'linear'
    | 'easeInQuad'
    | 'easeOutQuad'
    | 'easeInOutQuad'
    | 'easeInCubic'
    | 'easeOutCubic'
    | 'easeInOutCubic'
    | 'easeOutQuart'
    | 'easeInOutQuart'
    | 'easeOutExpo'
    | 'easeInOutExpo'
    | 'easeOutBack'
    | 'easeInOutBack'
    | 'easeOutElastic'
    | 'easeOutBounce'
    | 'spring'
    | 'pulse'
    | 'sineWave';

export function clamp01(t: number): number {
    return Math.max(0, Math.min(1, t));
}

export function lerp(start: number, end: number, t: number): number {
    return start + (end - start) * t;
}

const easeOutBounceFn: EasingFunction = (raw) => {
    const t = clamp01(raw);
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) {
        return n1 * t * t;
    } else if (t < 2 / d1) {
        const u = t - 1.5 / d1;
        return n1 * u * u + 0.75;
    } else if (t < 2.5 / d1) {
        const u = t - 2.25 / d1;
        return n1 * u * u + 0.9375;
    } else {
        const u = t - 2.625 / d1;
        return n1 * u * u + 0.984375;
    }
};

export const Easings: Record<EasingName, EasingFunction> & {
    clamp01: typeof clamp01;
    lerp: typeof lerp;
} = {
    clamp01,
    lerp,

    linear: (t) => clamp01(t),

    easeInQuad: (raw) => {
        const t = clamp01(raw);
        return t * t;
    },

    easeOutQuad: (raw) => {
        const t = clamp01(raw);
        return 1 - (1 - t) * (1 - t);
    },

    easeInOutQuad: (raw) => {
        const t = clamp01(raw);
        return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    },

    easeInCubic: (raw) => {
        const t = clamp01(raw);
        return t * t * t;
    },

    easeOutCubic: (raw) => {
        const t = clamp01(raw);
        return 1 - Math.pow(1 - t, 3);
    },

    easeInOutCubic: (raw) => {
        const t = clamp01(raw);
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    },

    easeOutQuart: (raw) => {
        const t = clamp01(raw);
        return 1 - Math.pow(1 - t, 4);
    },

    easeInOutQuart: (raw) => {
        const t = clamp01(raw);
        return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
    },

    easeOutExpo: (raw) => {
        const t = clamp01(raw);
        return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    },

    easeInOutExpo: (raw) => {
        const t = clamp01(raw);
        if (t === 0) return 0;
        if (t === 1) return 1;
        return t < 0.5
            ? Math.pow(2, 20 * t - 10) / 2
            : (2 - Math.pow(2, -20 * t + 10)) / 2;
    },

    easeOutBack: (raw) => {
        const t = clamp01(raw);
        const c1 = 1.70158;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },

    easeInOutBack: (raw) => {
        const t = clamp01(raw);
        const c1 = 1.70158;
        const c2 = c1 * 1.525;
        return t < 0.5
            ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
            : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
    },

    easeOutElastic: (raw) => {
        const t = clamp01(raw);
        if (t === 0 || t === 1) return t;
        const c4 = (2 * Math.PI) / 3;
        return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    },

    easeOutBounce: easeOutBounceFn,

    spring: (raw) => {
        const t = clamp01(raw);
        return 1 - Math.exp(-6.5 * t) * Math.cos(9.5 * t);
    },

    /** Smoothly loops 0 -> 1 -> 0 across t in [0, 1] for seamless breathing glows. */
    pulse: (raw) => {
        const t = raw - Math.floor(raw);
        return 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
    },

    /** Smooth sine wave oscillating in [-1, 1] across t in [0, 1]. */
    sineWave: (raw) => {
        return Math.sin(raw * Math.PI * 2);
    }
};
