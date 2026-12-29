import type {
    Canvas,
    DOMMatrix2DInit,
    Image,
    ImageData,
    ImageSmoothingQuality,
    Path2D,
    SKRSContext2D,
    SvgCanvas,
} from '@napi-rs/canvas';
import type { Easings } from './Easings.js';
import type { FontWeightValue } from './Fonts.js';
import type { CanvasBuilder } from './CanvasBuilder.js';

export type DrawOperation =
    | DrawAvatarOperation
    | DrawTextOperation
    | DrawImageOperation
    | DrawRectOperation
    | DrawGlassRectOperation
    | DrawBadgeOperation
    | DrawPolygonOperation
    | DrawGradientOperation
    | DrawCircleOperation
    | DrawLineOperation
    | DrawProgressBarOperation
    | DrawPathOperation
    | ClipPathOperation
    | DrawCurveOperation
    | DrawCustomOperation
    | DrawPatternOperation
    | AnimateOperation
    | DrawParticlesOperation
    | DrawShimmerOperation
    | DrawLottieOperation
    | SetBlendModeOperation
    | PushStateOperation
    | PopStateOperation
    | SetFilterOperation
    | SetShadowOperation
    | SetOpacityOperation
    | ClearFilterOperation
    | ClearShadowOperation
    | TranslateOperation
    | RotateOperation
    | ScaleOperation
    | TransformOperation
    | SetTransformOperation
    | ResetTransformOperation
    | SetLineDashOperation
    | SetAntialiasOperation
    | AnnotateLinkUrlOperation
    | AnnotateNamedDestinationOperation
    | AnnotateLinkToDestinationOperation;

export interface BaseOperation {
    type: string;
}

export type CornerRadius = number | [number, number, number, number];

export type DiscordStatus = 'online' | 'idle' | 'dnd' | 'streaming' | 'offline';

export type BlendModeValue =
    | 'source-over'
    | 'screen'
    | 'overlay'
    | 'multiply'
    | 'soft-light'
    | 'hard-light'
    | 'color-dodge'
    | 'color-burn'
    | 'darken'
    | 'lighten'
    | 'lighter'
    | 'difference'
    | 'exclusion';

export interface GradientStop {
    offset: number;
    color: string;
}

export interface ShadowStyle {
    offsetX?: number;
    offsetY?: number;
    blur: number;
    color: string;
}

export type PatternSource = string | Buffer | Canvas | SvgCanvas | ImageData | Image;

export type PatternRepeat = 'repeat' | 'repeat-x' | 'repeat-y' | 'no-repeat';

export interface PatternFillOptions {
    source: PatternSource;
    repeat?: PatternRepeat;
    transform?: Partial<DOMMatrix2DInit>;
}

export interface PatternOptions {
    repeat?: PatternRepeat;
    transform?: Partial<DOMMatrix2DInit>;
    radius?: CornerRadius;
    opacity?: number;
    shadow?: ShadowStyle;
}

export interface AvatarOptions {
    shape?: 'circle' | 'rounded';
    roundedRadius?: number;
    borderColor?: string;
    borderGradient?: GradientStop[];
    borderWidth?: number;
    glowColor?: string;
    glowBlur?: number;
    backgroundColor?: string;
    status?: DiscordStatus;
    statusBgColor?: string;
    decorationUrl?: string | Buffer;
}

export interface DrawAvatarOperation extends BaseOperation {
    type: 'avatar';
    url: string;
    x: number;
    y: number;
    radius: number;
    shape?: 'circle' | 'rounded';
    roundedRadius?: number;
    borderColor?: string;
    borderGradient?: GradientStop[];
    borderWidth?: number;
    glowColor?: string;
    glowBlur?: number;
    backgroundColor?: string;
    status?: DiscordStatus;
    statusBgColor?: string;
    decorationUrl?: string;
}

export type TextDirectionValue = 'inherit' | 'ltr' | 'rtl';

export type FontVariantCapsValue =
    | 'normal'
    | 'small-caps'
    | 'all-small-caps'
    | 'petite-caps'
    | 'all-petite-caps'
    | 'unicase'
    | 'titling-caps';

export type FontKerningValue = 'auto' | 'none' | 'normal';

export type FontStretchValue =
    | 'normal'
    | 'ultra-condensed'
    | 'extra-condensed'
    | 'condensed'
    | 'semi-condensed'
    | 'semi-expanded'
    | 'expanded'
    | 'extra-expanded'
    | 'ultra-expanded';

export type TextRenderingValue =
    | 'auto'
    | 'optimizeSpeed'
    | 'optimizeLegibility'
    | 'geometricPrecision';

export interface TextOptions {
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: FontWeightValue;
    fontStyle?: 'normal' | 'italic';
    color?: string;
    gradient?: {
        stops: GradientStop[];
        angle?: number;
    };
    align?: 'left' | 'center' | 'right';
    baseline?: 'alphabetic' | 'top' | 'middle' | 'bottom';
    letterSpacing?: number;
    lineHeight?: number;
    maxWidth?: number;
    maxLines?: number;
    ellipsis?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
    shadow?: ShadowStyle;
    fontVariationSettings?: string;
    fontFeatureSettings?: string;
    direction?: TextDirectionValue;
    fontVariantCaps?: FontVariantCapsValue;
    fontKerning?: FontKerningValue;
    fontStretch?: FontStretchValue;
    wordSpacing?: number | string;
    textRendering?: TextRenderingValue;
    lang?: string;
}

export interface DrawTextOperation extends BaseOperation {
    type: 'text';
    text: string;
    x: number;
    y: number;
    fontSize: number;
    fontFamily: string;
    fontWeight?: FontWeightValue;
    fontStyle?: 'normal' | 'italic';
    color: string;
    gradient?: {
        stops: GradientStop[];
        angle?: number;
    };
    align?: 'left' | 'center' | 'right';
    baseline?: 'alphabetic' | 'top' | 'middle' | 'bottom';
    letterSpacing?: number;
    lineHeight?: number;
    maxWidth?: number;
    maxLines?: number;
    ellipsis?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
    shadow?: ShadowStyle;
    fontVariationSettings?: string;
    fontFeatureSettings?: string;
    direction?: TextDirectionValue;
    fontVariantCaps?: FontVariantCapsValue;
    fontKerning?: FontKerningValue;
    fontStretch?: FontStretchValue;
    wordSpacing?: number | string;
    textRendering?: TextRenderingValue;
    lang?: string;
}

export interface ImageOptions {
    fit?: 'fill' | 'cover' | 'contain';
    radius?: CornerRadius;
    opacity?: number;
    borderColor?: string;
    borderWidth?: number;
    shadow?: ShadowStyle;
    imageSmoothingEnabled?: boolean;
    imageSmoothingQuality?: ImageSmoothingQuality;
}

export interface DrawImageOperation extends BaseOperation {
    type: 'image';
    url: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fit?: 'fill' | 'cover' | 'contain';
    radius?: CornerRadius;
    opacity?: number;
    borderColor?: string;
    borderWidth?: number;
    shadow?: ShadowStyle;
    imageSmoothingEnabled?: boolean;
    imageSmoothingQuality?: ImageSmoothingQuality;
}

export interface RectGradientOptions {
    type?: 'linear' | 'radial' | 'conic';
    stops: GradientStop[];
    angle?: number;
    startAngle?: number;
    centerX?: number;
    centerY?: number;
}

export interface RectOptions {
    fillColor?: string;
    gradient?: RectGradientOptions;
    pattern?: PatternFillOptions;
    radius?: CornerRadius;
    strokeColor?: string;
    strokeWidth?: number;
    lineDash?: number[];
    lineDashOffset?: number;
    shadow?: ShadowStyle;
    opacity?: number;
}

export interface DrawRectOperation extends BaseOperation {
    type: 'rect';
    x: number;
    y: number;
    width: number;
    height: number;
    color: string;
    gradient?: RectGradientOptions;
    pattern?: PatternFillOptions;
    radius?: CornerRadius;
    strokeColor?: string;
    strokeWidth?: number;
    lineDash?: number[];
    lineDashOffset?: number;
    shadow?: ShadowStyle;
    opacity?: number;
}

export interface GlassRectOptions {
    blur?: number;
    tintColor?: string;
    borderColor?: string;
    borderWidth?: number;
    radius?: CornerRadius;
    shadow?: ShadowStyle;
    highlight?: boolean;
}

export interface DrawGlassRectOperation extends BaseOperation {
    type: 'glassRect';
    x: number;
    y: number;
    width: number;
    height: number;
    blur: number;
    tintColor: string;
    borderColor: string;
    borderWidth: number;
    radius: CornerRadius;
    shadow?: ShadowStyle;
    highlight: boolean;
}

export interface BadgeOptions {
    bgColor?: string;
    gradient?: GradientStop[];
    textColor?: string;
    borderColor?: string;
    borderWidth?: number;
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: FontWeightValue;
    paddingX?: number;
    paddingY?: number;
    radius?: number;
    align?: 'left' | 'center' | 'right';
    letterSpacing?: number;
    shadow?: ShadowStyle;
}

export interface DrawBadgeOperation extends BaseOperation {
    type: 'badge';
    text: string;
    x: number;
    y: number;
    options: BadgeOptions;
}

export interface PolygonOptions {
    fillColor?: string;
    gradient?: GradientStop[];
    strokeColor?: string;
    strokeWidth?: number;
    closePath?: boolean;
    lineCap?: 'butt' | 'round' | 'square';
    lineJoin?: 'miter' | 'round' | 'bevel';
    lineDash?: number[];
    lineDashOffset?: number;
    shadow?: ShadowStyle;
}

export interface DrawPolygonOperation extends BaseOperation {
    type: 'polygon';
    points: Array<{ x: number; y: number }>;
    options: PolygonOptions;
}

export interface DrawGradientOperation extends BaseOperation {
    type: 'gradient';
    gradientType: 'linear' | 'radial' | 'conic';
    x: number;
    y: number;
    width: number;
    height: number;
    stops: GradientStop[];
    angle?: number;
    startAngle?: number;
    centerX?: number;
    centerY?: number;
    radius?: CornerRadius;
}

export interface DrawCircleOperation extends BaseOperation {
    type: 'circle';
    x: number;
    y: number;
    radius: number;
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    lineDash?: number[];
    lineDashOffset?: number;
}

export interface DrawLineOperation extends BaseOperation {
    type: 'line';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    lineWidth: number;
    lineCap?: 'butt' | 'round' | 'square';
    lineDash?: number[];
    lineDashOffset?: number;
}

export interface ProgressBarOptions {
    barColor?: string;
    gradient?: GradientStop[];
    bgColor?: string;
    borderColor?: string;
    borderWidth?: number;
    glowColor?: string;
    glowBlur?: number;
    gloss?: boolean;
    radius?: number;
}

export interface DrawProgressBarOperation extends BaseOperation {
    type: 'progressBar';
    x: number;
    y: number;
    width: number;
    height: number;
    progress: number;
    barColor: string;
    gradient?: GradientStop[];
    bgColor: string;
    borderColor?: string;
    borderWidth?: number;
    glowColor?: string;
    glowBlur?: number;
    gloss?: boolean;
    radius?: number;
}

export interface PathDrawOptions {
    fillColor?: string;
    gradient?: RectGradientOptions;
    pattern?: PatternFillOptions;
    fillRule?: 'nonzero' | 'evenodd';
    strokeColor?: string;
    strokeWidth?: number;
    lineCap?: 'butt' | 'round' | 'square';
    lineJoin?: 'miter' | 'round' | 'bevel';
    miterLimit?: number;
    lineDash?: number[];
    lineDashOffset?: number;
    opacity?: number;
    shadow?: ShadowStyle;
}

export interface DrawPathOperation extends BaseOperation {
    type: 'path';
    path: Path2D | string;
    options: PathDrawOptions;
}

export interface ClipPathOperation extends BaseOperation {
    type: 'clipPath';
    path: Path2D | string;
    fillRule?: 'nonzero' | 'evenodd';
}

export type CurveSegment =
    | { type: 'moveTo'; x: number; y: number }
    | { type: 'lineTo'; x: number; y: number }
    | { type: 'bezierCurveTo'; cp1x: number; cp1y: number; cp2x: number; cp2y: number; x: number; y: number }
    | { type: 'quadraticCurveTo'; cpx: number; cpy: number; x: number; y: number }
    | { type: 'arcTo'; x1: number; y1: number; x2: number; y2: number; radius: number }
    | {
        type: 'ellipse';
        x: number;
        y: number;
        radiusX: number;
        radiusY: number;
        rotation?: number;
        startAngle?: number;
        endAngle?: number;
        anticlockwise?: boolean;
    }
    | {
        type: 'arc';
        x: number;
        y: number;
        radius: number;
        startAngle: number;
        endAngle: number;
        anticlockwise?: boolean;
    }
    | { type: 'rect'; x: number; y: number; width: number; height: number }
    | { type: 'roundRect'; x: number; y: number; width: number; height: number; radius?: CornerRadius }
    | { type: 'closePath' };

export interface DrawCurveOperation extends BaseOperation {
    type: 'curve';
    segments: CurveSegment[];
    options: PathDrawOptions;
}

export interface DrawCustomOperation extends BaseOperation {
    type: 'custom';
    callback: (ctx: SKRSContext2D, width: number, height: number) => void;
}

export interface DrawPatternOperation extends BaseOperation {
    type: 'pattern';
    source: PatternSource;
    x: number;
    y: number;
    width: number;
    height: number;
    options: PatternOptions;
}

export interface FrameAnimationContext {
    /** Normalized timeline progress in [0.0, 1.0]. Evaluates to 1.0 on static PNG exports. */
    progress: number;
    /** Elapsed animation time in milliseconds. */
    timeMs: number;
    /** Current 0-based frame index. */
    frameIndex: number;
    /** Total frame count in this animation render. */
    totalFrames: number;
    /** Total animation duration in milliseconds. */
    durationMs: number;
    /** Canvas width in pixels. */
    width: number;
    /** Canvas height in pixels. */
    height: number;
    /** Built-in easing curves & lerp helpers. */
    ease: typeof Easings;
}

export type FrameAnimationCallback = (frame: CanvasBuilder, state: FrameAnimationContext) => void;

export interface AnimateOperation extends BaseOperation {
    type: 'animate';
    callback: FrameAnimationCallback;
    durationMs?: number;
}

export interface ParticleOptions {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    count?: number;
    style?: 'sparkles' | 'embers' | 'confetti' | 'orbs';
    colors?: string[];
    minSize?: number;
    maxSize?: number;
    opacity?: number;
    seed?: number;
    durationMs?: number;
}

export interface DrawParticlesOperation extends BaseOperation {
    type: 'particles';
    options: ParticleOptions;
}

export interface ShimmerOptions {
    color?: string;
    intensity?: number;
    angle?: number;
    bandWidth?: number;
    radius?: CornerRadius;
    durationMs?: number;
}

export interface DrawShimmerOperation extends BaseOperation {
    type: 'shimmer';
    x: number;
    y: number;
    width: number;
    height: number;
    options: ShimmerOptions;
}

export interface LottieOptions {
    /** Speed multiplier (default: 1.0). */
    speed?: number;
    /** Normalized position [0..1] rendered when exporting a static PNG (default: 0.5). */
    staticProgress?: number;
    opacity?: number;
    shadow?: ShadowStyle;
    /** Base path for resolving external images or fonts referenced by the Lottie JSON. */
    resourcePath?: string;
}

export interface DrawLottieOperation extends BaseOperation {
    type: 'lottie';
    /** Either 'inline:<json>' or a URL / file path. */
    source: string;
    x: number;
    y: number;
    width: number;
    height: number;
    options: LottieOptions;
}

export interface SetBlendModeOperation extends BaseOperation {
    type: 'blendMode';
    mode: BlendModeValue;
}

export interface PushStateOperation extends BaseOperation {
    type: 'pushState';
}

export interface PopStateOperation extends BaseOperation {
    type: 'popState';
}

export interface SetFilterOperation extends BaseOperation {
    type: 'filter';
    filter: string;
}

export interface SetShadowOperation extends BaseOperation {
    type: 'shadow';
    offsetX: number;
    offsetY: number;
    blur: number;
    color: string;
}

export interface SetOpacityOperation extends BaseOperation {
    type: 'opacity';
    value: number;
}

export interface ClearFilterOperation extends BaseOperation {
    type: 'clearFilter';
}

export interface ClearShadowOperation extends BaseOperation {
    type: 'clearShadow';
}

export interface TranslateOperation extends BaseOperation {
    type: 'translate';
    x: number;
    y: number;
}

export interface RotateOperation extends BaseOperation {
    type: 'rotate';
    angleRad: number;
}

export interface ScaleOperation extends BaseOperation {
    type: 'scale';
    x: number;
    y: number;
}

export interface TransformOperation extends BaseOperation {
    type: 'transform';
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
}

export interface SetTransformOperation extends BaseOperation {
    type: 'setTransform';
    matrixOrA: number | Partial<DOMMatrix2DInit>;
    b?: number;
    c?: number;
    d?: number;
    e?: number;
    f?: number;
}

export interface ResetTransformOperation extends BaseOperation {
    type: 'resetTransform';
}

export interface SetLineDashOperation extends BaseOperation {
    type: 'setLineDash';
    segments: number[];
    offset?: number;
}

export type AntialiasMode = 'default' | 'none' | 'gray' | 'subpixel';

export interface SetAntialiasOperation extends BaseOperation {
    type: 'setAntialias';
    mode: AntialiasMode;
}

export interface AnnotateLinkUrlOperation extends BaseOperation {
    type: 'annotateLinkUrl';
    left: number;
    top: number;
    right: number;
    bottom: number;
    url: string;
}

export interface AnnotateNamedDestinationOperation extends BaseOperation {
    type: 'annotateNamedDestination';
    x: number;
    y: number;
    name: string;
}

export interface AnnotateLinkToDestinationOperation extends BaseOperation {
    type: 'annotateLinkToDestination';
    left: number;
    top: number;
    right: number;
    bottom: number;
    name: string;
}
