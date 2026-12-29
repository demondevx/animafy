<div align="center">
  <h1>Animafy v3.1</h1>
  <p><strong>TrueColor Animated WebP, Vector Graphics, Multi-Page PDF, AVIF & Studio Canvas Engine for Discord Bots and Node.js.</strong></p>

  <p>
    <a href="https://www.npmjs.com/package/animafy"><img src="https://img.shields.io/npm/v/animafy?logo=npm" alt="npm" /></a>
    <a href="https://github.com/demondevx/animafy/actions"><img src="https://img.shields.io/github/actions/workflow/status/demondevx/animafy/build.yml?logo=github" alt="build" /></a>
  </p>
</div>

Create crisp Discord cards, Animated WebPs, GIFs, multi-page vector PDFs, SVGs, and AVIF images in milliseconds. Built on `@napi-rs/canvas@^1.2.1` (Skia), Animafy v3.1.0 pairs **24-bit TrueColor + 8-bit Alpha Animated WebP**, **Path2D CSG & Conic Gradients**, **Blink Variable Fonts**, **Display-P3 Wide Color Gamut**, and **6 Studio-Designed Card Templates** (`rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`, and `spotifyCard`). Heavy encoding runs inside an isolated multi-core Worker Pool so your Node.js event loop stays responsive.

Maintained by `demondev_`.

```ts
import { createAnimafy, Path2D, PathOp, combinePaths } from 'animafy';

const animafy = createAnimafy();

// 1. Studio Templates in TrueColor Animated WebP (16.7M colors, Display-P3 option)
const rankBuffer = await animafy.rankCard({
    username: user.username,
    avatarUrl: user.displayAvatarURL({ size: 256, forceStatic: false, extension: 'png' }),
    level: 42,
    xp: 8750,
    maxXp: 10000,
    rank: 12,
    status: 'dnd',
    tag: 'Server Booster',
    theme: 'neon',
    colorSpace: 'display-p3',
    animated: true // Outputs Animated WebP (send as 'rank.webp')
});

// 2. Vector Path2D CSG, Conic Gradients, Blink Typography & Multi-Format Export
const outer = new Path2D();
outer.arc(100, 100, 60, 0, Math.PI * 2);
const inner = new Path2D();
inner.arc(100, 100, 34, 0, Math.PI * 2);
const ring = combinePaths(outer, inner, PathOp.Difference);

const card = animafy.canvas()
    .setSize(800, 320)
    .setColorSpace('display-p3')
    .setBackground('#09090F')
    .drawGradient('conic', 40, 40, 120, 120, [
        { offset: 0, color: '#38BDF8' },
        { offset: 0.5, color: '#A855F7' },
        { offset: 1, color: '#38BDF8' }
    ])
    .drawPath(ring, { fillColor: 'rgba(15, 23, 42, 0.7)', strokeColor: '#E2E8F0', strokeWidth: 2 })
    .drawText('LEVEL UP UNLOCKED', 220, 165, {
        fontSize: 36,
        fontWeight: 'black',
        fontKerning: 'normal',
        textRendering: 'optimizeLegibility',
        fontFeatureSettings: '"tnum" 1'
    });

const avifBuffer = await card.exportAVIF({ quality: 70, speed: 6 });
const svgBuffer = await card.exportSVG({ convertTextToPaths: true });
const pdfBuffer = await animafy.pdf({ title: 'Report', author: 'demondev_', pdfa: true })
    .addCanvasPage(card)
    .then(doc => doc.close());
```

## What's New in v3.1.0

- **Expanded Output Formats**: Export multi-page vector PDFs (`animafy.pdf()`, `exportPDF()`, hyperlinks and named destinations), vector SVGs (`exportSVG()`, `SvgExportFlag`, `convertSVGTextToPath()`), AVIF (`exportAVIF()`), JPEG (`exportJPEG()`), tuned PNG (`PngFilter`, `compressionLevel`), web streams (`exportStream()`), `exportDataURL()`, `exportBlob()`, and optional MP4/WebM video (`exportMP4()`, `exportWebM()`) when `@napi-rs/webcodecs` is installed.
- **Path2D CSG, Conic Gradients & Repeating Patterns**: Construct and manipulate paths with `combinePaths()`, `trimPath()`, `dashPath()`, `roundPath()`, `simplifyPath()`, `asWindingPath()`, `strokePath()`, and `transformPath()`. Fill with conic gradients (`drawGradient('conic', ...)`), repeating `DOMMatrix` patterns (`drawPattern()`), arbitrary curves (`drawCurve()`), `clipPath()`, and direct context hooks (`drawCustom()`).
- **2D Transforms, Pixel Art & Display-P3**: Fluent `translate()`, `rotate()`, `scale()`, `transform()`, `setTransform()`, `resetTransform()`, `setLineDash()`, crisp pixel-art rendering via `setAntialias('none')`, and wide-gamut color via `setColorSpace('display-p3')`.
- **Variable Fonts, Blink Shaper & GlobalFonts**: Full OpenType support via `fontVariationSettings`, `fontFeatureSettings`, `fontVariantCaps`, `fontKerning`, `fontStretch`, `wordSpacing`, `textRendering`, `direction`, `lang`, `setTextRenderer()`, plus font handle management (`registerFontKey()`, `setFontAlias()`, `removeFont()`, `removeFonts()`, `removeAllFonts()`, `getFontVariationAxes()`, `hasFontVariations()`).
- **Native Engine Performance & Cleanup**: Uses Skia `ctx.drawCanvas()` for display-list blitting, `canvas.data()` fast pixel readbacks with accurate unpremultiplication (`extractStraightRgbaFrame`), `LottieAnimation.loadFromFile()` / `{ resourcePath }` + direct `animation.render()`, automatic Skia and `GifEncoder` cleanup (`clearSkiaCache()`, `client.clearCache()`, `client.destroy()`), and standard single-frame WebP output in `WebpMuxer`.

## Core Features

- **TrueColor Animated WebP Engine**: 16.7 million colors + smooth 8-bit alpha with macroblock dirty-rectangle sub-frames and temporal deduplication.
- **Procedural Motion & Lottie**: Animate any property with `.animate((frame, state) => ...)` + 17 built-in `Easings`, `.drawParticles()`, `.drawShimmer()`, and native vector `.drawLottie()` via Skia Skottie.
- **Frosted Glassmorphism & Discord UI**: Real backdrop blur (`drawGlassRect`), `fit: 'cover'` banners, Discord presence status cutouts (`online`, `idle`, `dnd`, `streaming`, `offline`), avatar decorations, and pill badges (`drawBadge`).
- **Rich Typography Engine**: Font weights (`200`-`900`), emoji-aware `center`/`right` alignment, automatic `...` ellipsis truncation (`maxLines`), gradient text, strokes, and custom font registration.
- **6 Studio Card Templates**: `rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`, and `spotifyCard` across 9 built-in themes (`neon`, `cyberpunk`, `aurora`, `ocean`, `sunset`, `emerald`, `dark`, `light`, `pastel`).
- **Live Timeline API**: Multi-scene animations across `fade`, `slideLeft`, `slideRight`, `slideUp`, `slideDown`, `zoomIn`, `zoomOut`, `wipeRight`, and `wipeLeft` transitions, exportable to WebP, GIF, MP4, or WebM.
- **Smart GIF Support**: Backwards-compatible `.exportGIF()` with dirty-rectangle local 256-color palettes and disposal mode `2`/`3` anti-ghosting.

---

## Why Animafy vs Canvacord / `node-canvas`?

| Capability | **Animafy v3.1** | Canvacord | Raw `node-canvas` |
| :--- | :--- | :--- | :--- |
| **Installation** | Prebuilt Rust `@napi-rs/canvas@^1.2.1` (zero `node-gyp` / Cairo errors) | Often depends on native Cairo or static builders | Requires C++ compiler, Python & Cairo libs |
| **Output Formats** | **Animated WebP**, Smart GIF, PNG, JPEG, AVIF, SVG, **Multi-Page PDF**, optional MP4/WebM | Static PNG only | PNG, JPEG, PDF, SVG |
| **Event Loop Safety** | **Multi-core Worker Thread Pool** (never blocks Discord heartbeat) | Runs on main thread | Runs on main thread |
| **Animated Discord Avatars** | Native GIF & Animated WebP decoding out of the box | Static frame only | Manual GIF frame extraction required |
| **Motion & Vectors** | Procedural `.animate()`, particles, timelines, **Path2D CSG**, & **Skia Lottie** | None | Manual path calls only |
| **UI Effects & Templates** | Frosted glass (`drawGlassRect`), 6 animated cards, 9 themes, Display-P3 | Basic static templates | Manual coordinate math |

---

## Showcase

![rank-card](https://raw.githubusercontent.com/demondevx/animafy/main/assets/rank-v3.webp)
*TrueColor Animated WebP `/rank` card with frosted glassmorphism, animated XP fill, and Discord status ring.*

![profile-card](https://raw.githubusercontent.com/demondevx/animafy/main/assets/profile-v3.webp)
*Studio `/profile` showcase card with custom banner, streaming indicator, badges, and stat boxes.*

![spotify-card](https://raw.githubusercontent.com/demondevx/animafy/main/assets/spotify-v3.webp)
*Built-in `/spotify` Now Playing card with blurred cover art and live animated equalizer bars.*

![timeline-card](https://raw.githubusercontent.com/demondevx/animafy/main/assets/timeline-v3.webp)
*Multi-scene `TimelineBuilder` animation with `slideLeft` transition and confetti particles.*

![levelup-card](https://raw.githubusercontent.com/demondevx/animafy/main/assets/levelup-v3.webp)
*Animated `/levelup` alert with rising embers, vector chevrons, and specular shimmer.*

---

## Installation

```bash
npm install animafy
npm install @napi-rs/canvas # Peer dependency (^1.2.1)
npm install @napi-rs/webcodecs # Optional peer dependency for MP4/WebM export
```

See the [Installation Guide](./docs/installation.md) for detailed requirements.

## Documentation

- [**Installation**](./docs/installation.md) - Requirements and setup.
- [**Quickstart**](./docs/quickstart.md) - Your first 5 minutes with Animafy.
- [**Full Guide**](./docs/guide.md) - Comprehensive tutorial for beginners.
- [**Components API**](./docs/components.md) - Detailed reference of all core classes.
- [**Examples**](./docs/examples.md) - Real-world Discord.js commands (Rank cards, Spotify cards, timelines, etc).
- [**Migration Guide**](./MIGRATION.md) - Upgrading from v1/v2 to v3.x.
- [**Troubleshooting**](./docs/troubleshooting.md) - Solutions to common bottlenecks or errors.
