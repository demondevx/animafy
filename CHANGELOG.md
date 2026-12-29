# Changelog

All notable changes to this project will be documented in this file.

## [3.1.0] - 2026-12-29

### Added
- **Upgraded to `@napi-rs/canvas@^1.2.1`**: Unlocks Skia PathKit, Blink variable font shaping, Display-P3 color spaces, AVIF, multi-page PDF annotations, SVG text-to-path export, and native `antialias` control.
- **New Output Formats (`Exporters.ts`)**:
  - Multi-page vector PDF builder (`PdfDocumentBuilder`, `client.pdf()`, `CanvasBuilder.exportPDF()`) with `PDFMetadata`, `pdfa` support, `annotateLinkUrl()`, `annotateNamedDestination()`, and `annotateLinkToDestination()`.
  - Vector SVG export (`CanvasBuilder.exportSVG()`, `SvgExportFlag`, `convertSVGTextToPath()`).
  - AVIF, JPEG, and tuned PNG encoding (`exportAVIF()`, `exportJPEG()`, `exportPNG()` with `PngFilter` and `ChromaSubsampling`), plus `exportStream()`, `exportDataURL()`, and `exportBlob()`.
  - Optional `@napi-rs/webcodecs` peer dependency for MP4 and WebM video export (`exportMP4()`, `exportWebM()`, `exportVideo()`, `TimelineBuilder.exportMP4()` / `exportWebM()`, `isWebCodecsAvailable()`, `loadWebCodecs()`, and `WebCodecsNotInstalledError`).
- **Path2D CSG, Conic Gradients & Repeating Patterns (`Vector.ts`)**:
  - Re-exported `Path2D`, `PathOp`, `FillType`, `StrokeCap`, `StrokeJoin`, `DOMMatrix`, `DOMPoint`, `DOMRect` and added non-mutating helpers (`combinePaths`, `trimPath`, `dashPath`, `roundPath`, `simplifyPath`, `asWindingPath`, `strokePath`, `transformPath`).
  - Added `CanvasBuilder.drawPath()`, `clipPath()`, `drawCurve()`, `drawCustom()`, `drawPattern()` (with `DOMMatrix` transforms), and `drawGradient('conic', ...)`.
- **2D Transforms, Pixel Art & Display-P3**:
  - Added `translate()`, `rotate()`, `scale()`, `transform()`, `setTransform()`, `resetTransform()`, `setLineDash()`, `setAntialias('default' | 'none' | 'gray' | 'subpixel')`, and `setColorSpace('srgb' | 'display-p3')`.
  - Added `imageSmoothingEnabled` and `imageSmoothingQuality` options on `drawImage()`.
- **Variable Fonts, Blink Shaper & `GlobalFonts` Lifecycle (`Fonts.ts`)**:
  - Added `fontVariationSettings`, `fontFeatureSettings`, `direction`, `fontVariantCaps`, `fontKerning`, `fontStretch`, `wordSpacing`, `textRendering`, and `lang` across text measurement and rendering.
  - Added `registerFontKey()`, `setFontAlias()`, `removeFont()`, `removeFonts()`, `removeAllFonts()`, `getFontVariationAxes()`, `hasFontVariations()`, `setTextRenderer()`, and `getTextRenderer()`.
- **Cache Management & Examples**:
  - Added `clearSkiaCache()`, `clearAllCache()`, `client.clearCache()`, and `LottieOptions.resourcePath`.
  - Added optional `colorSpace` and v3.1.0 typography/vector accents across studio card templates, plus the `packages/examples/src/v31-capabilities.ts` showcase.

### Changed
- Replaced `getImageData()` frame readbacks in `AnimationRenderer` and `TimelineBuilder` with `canvas.data()` and single-pass unpremultiplication (`extractStraightRgbaFrame`) for faster encoding with accurate semi-transparent alpha.
- Switched internal canvas-to-canvas blits in `AnimationRenderer` and `TimelineBuilder` to `ctx.drawCanvas()` for Skia display-list reuse.
- Updated Lottie loading and rendering to use `LottieAnimation.loadFromFile()`, `{ resourcePath }`, and direct `animation.render(ctx, rect)` when opacity/shadow isolation is not needed, with clean vector fallbacks for PDF/SVG targets.
- Updated package metadata and maintainer attribution to `demondev_` across all workspace packages.

### Fixed
- Fixed `WebpMuxer.finish()` emitting a 1-frame `ANIM` container when `frames.length === 1`; single-frame exports now produce a standard non-animated WebP.
- Fixed `createAnimafy({ checkUpdates })` forwarding `checkUpdates` into `AnimafyClient` so `checkUpdates: false` suppresses update checks.
- Fixed `GifEncoder.dispose()` and `clearAllCache()` cleanup in `GifWorker` across `init`, `finish`, `dispose`, and error paths, as well as `AnimafyClient.destroy()`.
- Fixed per-frame state isolation and `computeStaticPrefixCount()` tracking for 2D transforms, `clipPath`, `setLineDash`, and `setAntialias`.

## [3.0.0] - 2026-11-29

### Added
- **TrueColor Animated WebP Engine (`WebpMuxer` & `.exportWebP()`)**: RFC 9649 multi-frame Animated WebP encoder supporting 24-bit RGB + 8-bit Alpha (`quality` `1-100`, where `100` uses lossless `VP8L`), global `ICCP` deduplication, macroblock-aligned dirty-rectangle sub-frames, and temporal frame deduplication.
- **Animated WebP Decoder (`WebpDecoder`)**: Full `ANMF` blend and disposal compositor registered in `AssetManager` so animated `.webp` avatars, stickers, and overlays decode natively.
- **Procedural Motion Engine**:
  - `.animate((frame, state) => ..., durationMs?)` for keyframing any drawing operation over normalized progress `0..1`.
  - `Easings` curve library (`easeOutExpo`, `easeInOutCubic`, `spring`, `easeOutBack`, `pulse`, `sineWave`, etc.).
  - `.drawParticles()` with deterministic seamless looping (`sparkles`, `embers`, `confetti`, `orbs`).
  - `.drawShimmer()` for diagonal specular light sweeps.
  - `.drawLottie()` powered natively by Skia Skottie (`LottieAnimation`) for vector After Effects animations.
- **Frosted Glassmorphism & Discord UI Primitives**:
  - `.drawGlassRect()` real backdrop blur with specular sheen and crisp 1px glass highlight border.
  - `.drawImage()` `fit: 'cover' | 'contain'` + corner `radius` clipping + `Buffer` input support.
  - `.drawAvatar()` Discord presence `status` cutout badges (`online`, `idle`, `dnd`, `streaming`, `offline`), `borderGradient`, neon glow, and `decorationUrl` support.
  - `.drawBadge()`, `.drawPolygon()`, and `.setBlendMode()`.
- **Rich Typography & Font Management**:
  - `TextOptions` overload on `drawText()` supporting `fontWeight` (`100-900`), `align` (`left` | `center` | `right` including inline emojis), `letterSpacing`, `maxLines` with `...` ellipsis truncation, gradient fills, text strokes, and scoped shadows.
  - `registerFont()`, `hasFont()`, and `loadFontsFromDir()` on `AnimafyClient`.
- **New `spotifyCard()` Template & 9 Built-in Themes**: Added `spotifyCard()` plus `cyberpunk`, `aurora`, `ocean`, `sunset`, and `emerald` themes.
- **Live `TimelineBuilder` Scenes & Transitions**: Scenes now keep animated avatars, particles, keyframes, and Lottie animations moving across `fade`, `slideLeft`, `slideRight`, `slideUp`, `slideDown`, `zoomIn`, `zoomOut`, `wipeRight`, and `wipeLeft` transitions.
- **`client.destroy()`**: Graceful worker pool teardown and fixed `worker.unref()` listener ordering so standalone Node CLI scripts exit immediately without hanging.

### Changed
- Built-in templates (`rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`, `spotifyCard`) have been redesigned with frosted glassmorphism, proper modern OS font stacks, vector chevrons, and procedural animations, and now default to full `1x` resolution **Animated WebP** (`format: 'webp'`) when `animated: true` instead of `0.5x` downscaled GIFs.
- Updated `EmojiFetcher` from the retired `twemoji.maxcdn.com` domain to `cdn.jsdelivr.net/gh/jdecked/twemoji` with automatic native OS Color Emoji font fallback when offline.

### Fixed
- Fixed `OmggifDecoder` ghosting trails on transparent animated emojis/stickers by implementing GIF89a disposal modes `2` (clear to transparent) and `3` (restore previous).
- Fixed generic `'sans-serif'` mapping to condensed fallback fonts (`Agency FB`) and missing Unicode arrow glyphs (`□`) on Windows/Linux.
- Fixed N-API external `ArrayBuffer` `DataCloneError` when transferring image buffers to worker threads.

## [2.0.0] - 2026-07-20

### Added
- **Timeline API (`TimelineBuilder`)**: Create multi-frame GIFs with specific timings and built-in transitions (e.g., crossfade).
- **Template Engine**: Shipped built-in templates to automatically render standard graphics without manual layout positioning.
  - `rankCard()`
  - `profileCard()`
  - `welcomeCard()`
  - `leaderboardCard()`
  - `levelUpCard()`
- **Visual Effects System**:
  - `drawRect()` and `drawCircle()`
  - `drawLine()`
  - `drawProgressBar()`
  - `drawGradient()` (Linear and Radial)
  - `setShadow()` and `clearShadow()`
  - `setFilter()` and `clearFilter()`
  - `setOpacity()`
  - State management (`pushState()`, `popState()`) to isolate effects.
- **Dynamic Avatar Handling**: Supported seamless `exportPNG()` and `exportGIF()` routing. Discord's automatic fallback behavior (`forceStatic: false`) is fully documented and encouraged.
- **Text Wrapping Support**: Intelligently handles multi-line rendering when `maxWidth` is passed to `drawText()`.

### Changed
- Refactored project architecture into a scalable Monorepo workspace setup.
- Deprecated forced `.gif` extensions in Discord avatar fetches.

### Fixed
- Fixed `createAnimafy()` not properly forwarding initialization options (`workerPoolSize`, `cache.ttl`).
- Fixed `setBackground` execution order. The background color is now cleanly painted before operations loop, preventing transparency wiping.
- Fixed `setFilter` and `setShadow` leaking state across rendering frames.
- Fixed 415 HTTP Fetch errors regarding avatar `.gif` forced fetches.
