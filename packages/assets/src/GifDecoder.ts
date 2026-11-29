import type { AnimatedAsset } from './AnimatedAsset.js';

/**
 * Defines the contract for any animated image decoder (GIF, Animated WebP, etc.).
 */
export interface AnimationDecoder {
    /**
     * Decodes a raw binary buffer into an AnimatedAsset.
     */
    decode(buffer: Buffer): AnimatedAsset | Promise<AnimatedAsset>;
}

/**
 * Defines the contract for any GIF decoding implementation.
 * Allows swapping out the underlying decoder without modifying the core animation pipeline.
 */
export interface GifDecoder extends AnimationDecoder {
    decode(buffer: Buffer): AnimatedAsset;
}
