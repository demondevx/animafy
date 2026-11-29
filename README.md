<div align="center">
  <h1>Animafy v3.0</h1>
  <p><strong>TrueColor Animated WebP, GIF & Studio Canvas Engine for Discord Bots and Node.js.</strong></p>
  
  <p>
    <a href="https://www.npmjs.com/package/animafy"><img src="https://img.shields.io/npm/v/animafy?logo=npm" alt="npm" /></a>
    <a href="https://github.com/demondevx/animafy/actions"><img src="https://img.shields.io/github/actions/workflow/status/demondevx/animafy/build.yml?logo=github" alt="build" /></a>
  </p>
</div>

Create crisp, full-resolution Discord cards, Animated WebPs, and GIFs in milliseconds. Animafy v3.0 replaces grainy 256-color GIF compromises with **24-bit TrueColor + 8-bit Alpha Animated WebP**, **Frosted Glassmorphism**, **Procedural Keyframe Motion**, **Native Skia Lottie Vector Animations**, and **6 Studio-Designed Card Templates** (`rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`, and `spotifyCard`). Heavy encoding runs inside an isolated multi-core Worker Pool so your Node.js event loop never blocks.

```ts
import { createAnimafy } from 'animafy';

const animafy = createAnimafy();

// 1. Studio Templates in TrueColor Animated WebP (16.7M colors, zero banding)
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
    animated: true // Outputs full-resolution Animated WebP (send as 'rank.webp')
});

// 2. Procedural Keyframes, Glassmorphism, Particles & Live Timelines
const webpBuffer = await animafy.timeline()
    .setSize(800, 320)
    .setFPS(30)
    .addScene(canvas => {
        canvas.setBackground('#09090F')
            .drawParticles({ count: 24, style: 'sparkles' })
            .drawGlassRect(32, 32, 736, 256, { blur: 18, radius: 22 })
            .animate((frame, state) => {
                const fill = state.ease.easeOutExpo(state.progress);
                frame.drawProgressBar(80, 180, 640, 24, fill, {
                    gradient: [
                        { offset: 0, color: '#FF2E63' },
                        { offset: 1, color: '#A855F7' }
                    ],
                    glowColor: 'rgba(255, 46, 99, 0.55)',
                    radius: 12
                });
            }, 1200);
    }, 1200)
    .transition('slideLeft', 400, 'easeOutExpo')
    .addScene(canvas => {
        canvas.setBackground('#0B1020')
            .drawText('LEVEL UP UNLOCKED', 400, 170, {
                fontSize: 38,
                fontWeight: 'black',
                align: 'center',
                gradient: { stops: [{ offset: 0, color: '#38BDF8' }, { offset: 1, color: '#818CF8' }] }
            });
    }, 1000)
    .exportWebP();
```

## Features

- **TrueColor Animated WebP Engine (v3.0)**: 16.7 million colors + smooth 8-bit alpha with macroblock dirty-rectangle sub-frames and temporal deduplication. Zero 256-color gradient banding and compact file sizes.
- **Procedural Motion & Lottie (v3.0)**: Animate any property with `.animate((frame, state) => ...)` + 17 built-in `Easings`, `.drawParticles()`, `.drawShimmer()`, and native vector `.drawLottie()` via Skia Skottie.
- **Frosted Glassmorphism & Discord UI (v3.0)**: Real backdrop blur (`drawGlassRect`), `fit: 'cover'` banners, Discord presence status cutouts (`online`, `idle`, `dnd`, `streaming`, `offline`), avatar decorations, and pill badges (`drawBadge`).
- **Rich Typography Engine (v3.0)**: Font weights (`200`-`900`), emoji-aware `center`/`right` alignment, automatic `...` ellipsis truncation (`maxLines`), gradient text, strokes, and custom font registration (`registerFont`).
- **6 Studio Card Templates**: `rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`, and `spotifyCard` across 9 built-in themes (`neon`, `cyberpunk`, `aurora`, `ocean`, `sunset`, `emerald`, `dark`, `light`, `pastel`).
- **Live Timeline API**: Multi-scene animations where avatars and particles keep moving across `fade`, `slideLeft`, `slideRight`, `slideUp`, `slideDown`, `zoomIn`, `zoomOut`, and `wipeRight` transitions.
- **Upgraded Smart GIF Support**: Full backwards compatibility with `.exportGIF()` upgraded with dirty-rectangle local 256-color palettes and disposal mode `2`/`3` anti-ghosting.

---

## Why Animafy vs Canvacord / `node-canvas`?

| Capability | **Animafy v3** | Canvacord | Raw `node-canvas` |
| :--- | :--- | :--- | :--- |
| **Installation** | Prebuilt Rust `@napi-rs/canvas` (zero `node-gyp` / Python / Cairo errors) | Often depends on native Cairo or static builders | Requires C++ compiler, Python & Cairo libs |
| **Animated Output** | **24-bit TrueColor Animated WebP (16.7M colors)** + Smart GIF | Static PNG only | Manual frame loop + external encoder |
| **Event Loop Safety** | **Multi-core Worker Thread Pool** (never blocks Discord heartbeat) | Runs on main thread | Runs on main thread |
| **Animated Discord Avatars** | Native GIF & Animated WebP decoding out of the box | Static frame only | Manual GIF frame extraction required |
| **Motion & Vectors** | Procedural `.animate()` easings, particles, timelines & **Skia Lottie** | None | None |
| **UI Effects & Templates** | Frosted glass (`drawGlassRect`), 6 animated cards, 9 themes | Basic static templates | Manual coordinate math |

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
npm install @napi-rs/canvas # Peer dependency
```

See the [Installation Guide](./docs/installation.md) for detailed requirements.

## Documentation

- [**Installation**](./docs/installation.md) - Requirements and setup.
- [**Quickstart**](./docs/quickstart.md) - Your first 5 minutes with Animafy.
- [**Full Guide**](./docs/guide.md) - Comprehensive tutorial for beginners.
- [**Components API**](./docs/components.md) - Detailed reference of all core classes.
- [**Examples**](./docs/examples.md) - Real-world Discord.js commands (Rank cards, Spotify cards, timelines, etc).
- [**Migration Guide**](./MIGRATION.md) - Upgrading from v1/v2 to v3.0.
- [**Troubleshooting**](./docs/troubleshooting.md) - Solutions to common bottlenecks or errors.
