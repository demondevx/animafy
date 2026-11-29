# Release Notes: Animafy v3.0.0

**Animafy v3.0.0** is a complete visual and encoding upgrade focused on eliminating blurry GIF downscaling, 256-color gradient banding, and static card layouts.

## Highlights

### 1. TrueColor Animated WebP Engine (`exportWebP` & `WebpDecoder`)
GIF is limited to 256 colors per frame, which crushes smooth gradients, drop shadows, and Discord avatars into grainy bands.
- **24-bit TrueColor + 8-bit Alpha**: Animafy v3.0 introduces a native RFC 9649 Animated WebP muxer and demuxer (`WebpMuxer` & `WebpDecoder`) powered by Skia `libwebp` inside the multi-core Worker Pool.
- **Dirty-Rectangle Sub-Frames & Temporal Deduplication**: Unchanged pixels across frames are skipped or merged into frame durations, keeping full `1x` resolution animations compact and fast.
- **Upgraded `.exportGIF()`**: Existing `.exportGIF()` callers remain supported and automatically gain dirty-rectangle local palettes plus GIF89a disposal `2` and `3` anti-ghosting fixes.

### 2. Procedural Keyframes, Particles & Native Lottie Animations
Cards now animate smoothly even when a user has a static PNG avatar:
- **`.animate((frame, state) => ...)` + `Easings`**: Animate progress bars, counters, opacity, or coordinates using 17 built-in easing curves (`easeOutExpo`, `easeInOutCubic`, `spring`, `pulse`, etc.).
- **`.drawParticles()` & `.drawShimmer()`**: Seamlessly looping sparkles, rising embers, falling confetti, bokeh orbs, and specular light sweeps.
- **`.drawLottie()`**: Render vector After Effects Lottie JSON animations directly onto any canvas via Skia Skottie with zero extra npm dependencies.
- **Live `TimelineBuilder` Transitions**: Animated scenes stay live across `fade`, `slideLeft`, `slideRight`, `slideUp`, `slideDown`, `zoomIn`, `zoomOut`, `wipeRight`, and `wipeLeft` transitions.

### 3. Frosted Glassmorphism, Rich Typography & Discord UI Primitives
- **`drawGlassRect()`**: True backdrop Gaussian blur with translucent tinting, top specular sheen, and 1px glass borders.
- **Rich `drawText()` Options**: Font weights (`200-900`), emoji-aware `center` and `right` alignment, `letterSpacing`, `maxLines` with automatic `...` ellipsis truncation, gradient fills, strokes, and `registerFont()`.
- **Discord Native Details**: Presence status cutout indicators (`online`, `idle`, `dnd`, `streaming`, `offline`), avatar decoration overlays (`decorationUrl`), `fit: 'cover'` banners, and auto-sized `drawBadge()` pills.

### 4. 6 Studio-Redesigned Card Templates & 9 Themes
All built-in cards (`rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`) have been rebuilt with frosted glass layouts and procedural animations, joined by the new **`spotifyCard`** template and 5 new themes (`cyberpunk`, `aurora`, `ocean`, `sunset`, `emerald`).

## Upgrade Instructions
```bash
npm install animafy@latest
```
When using `animated: true` on templates or `timeline().export()`, attach the returned buffer as `.webp` (e.g. `{ name: 'rank.webp' }`). See [MIGRATION.md](./MIGRATION.md) for details.
