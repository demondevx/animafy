import {
    Path2D,
    PathOp,
    FillType,
    StrokeCap,
    StrokeJoin,
    DOMMatrix,
    DOMPoint,
    DOMRect,
} from '@napi-rs/canvas';
import type { StrokeOptions, DOMMatrix2DInit } from '@napi-rs/canvas';

export {
    Path2D,
    PathOp,
    FillType,
    StrokeCap,
    StrokeJoin,
    DOMMatrix,
    DOMPoint,
    DOMRect,
};
export type { StrokeOptions, DOMMatrix2DInit };

/**
 * Full 2D/3D matrix dictionary accepted by `DOMMatrix.fromMatrix()`.
 * Derived from `DOMMatrix.fromMatrix` because `@napi-rs/canvas` does not
 * export `DOMMatrixInit` directly from its declaration entrypoint.
 */
export type DOMMatrixInit = NonNullable<Parameters<typeof DOMMatrix.fromMatrix>[0]>;

/**
 * Converts an SVG path string or existing `Path2D` into a `Path2D` instance.
 */
export function toPath2D(path: Path2D | string): Path2D {
    return path instanceof Path2D ? path : new Path2D(path);
}

/**
 * Creates a fresh `Path2D` copy so in-place PathKit operations never mutate
 * the caller's original path.
 */
function clonePath(path: Path2D | string): Path2D {
    return new Path2D(path);
}

/**
 * Combines two paths using a PathKit boolean operation (`Difference`,
 * `Intersect`, `Union`, `Xor`, or `ReverseDifference`) without mutating inputs.
 */
export function combinePaths(a: Path2D | string, b: Path2D | string, op: PathOp): Path2D {
    const result = clonePath(a);
    result.op(toPath2D(b), op);
    return result;
}

/**
 * Trims a path to the normalized `[start, end]` range (or its complement when
 * `isComplement` is true) without mutating the input path.
 */
export function trimPath(
    path: Path2D | string,
    start: number,
    end: number,
    isComplement = false,
): Path2D {
    const result = clonePath(path);
    result.trim(start, end, isComplement);
    return result;
}

/**
 * Converts a path into dashed segments with the given `on`/`off` lengths and
 * optional starting `phase` offset without mutating the input path.
 */
export function dashPath(path: Path2D | string, on: number, off: number, phase = 0): Path2D {
    const result = clonePath(path);
    result.dash(on, off, phase);
    return result;
}

/**
 * Rounds sharp path corners by the specified `radius` without mutating the
 * input path.
 */
export function roundPath(path: Path2D | string, radius: number): Path2D {
    const result = clonePath(path);
    result.round(radius);
    return result;
}

/**
 * Simplifies overlapping contours in a path without mutating the input path.
 */
export function simplifyPath(path: Path2D | string): Path2D {
    const result = clonePath(path);
    result.simplify();
    return result;
}

/**
 * Normalizes a path to winding fill orientation without mutating the input path.
 */
export function asWindingPath(path: Path2D | string): Path2D {
    const result = clonePath(path);
    result.asWinding();
    return result;
}

/**
 * Expands a path stroke into a filled outline using the provided stroke
 * options without mutating the input path.
 */
export function strokePath(path: Path2D | string, options?: StrokeOptions): Path2D {
    const result = clonePath(path);
    result.stroke(options ?? {});
    return result;
}

/**
 * Applies a 2D affine matrix to a path without mutating the input path.
 * Partial matrix dictionaries are normalized via `DOMMatrix.fromMatrix()` so
 * all six `a..f` components required by `@napi-rs/canvas@1.2.1` are present.
 */
export function transformPath(
    path: Path2D | string,
    matrix: DOMMatrix2DInit | Partial<DOMMatrix2DInit>,
): Path2D {
    const normalized = DOMMatrix.fromMatrix(matrix as DOMMatrixInit);
    const result = clonePath(path);
    result.transform(normalized);
    return result;
}
