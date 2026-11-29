# Migration Guide

## Upgrading from v2.0 to v3.0

Animafy v3.0 keeps your existing `CanvasBuilder`, `TimelineBuilder`, and template method calls working while upgrading visual fidelity from 256-color downscaled GIFs to full-resolution **24-bit TrueColor Animated WebP**.

### 1. Animated Templates & Timelines Now Output `.webp` by Default
In v2.0, `animated: true` on templates (`rankCard`, `welcomeCard`, `profileCard`, `leaderboardCard`, `levelUpCard`) and `timeline().export()` produced `.gif` buffers.

In v3.0, `animated: true` and `timeline().export()` output **Animated WebP** (`format: 'webp'`) at full `1x` resolution. Discord natively plays `.webp` animations inline with 16.7 million colors and zero color banding.

Update your Discord.js `AttachmentBuilder` filename extension from `.gif` to `.webp`:

```javascript
const buffer = await animafy.rankCard({
    username: interaction.user.username,
    avatarUrl: interaction.user.displayAvatarURL({ size: 256, forceStatic: false, extension: 'png' }),
    level: 42,
    xp: 8750,
    maxXp: 10000,
    rank: 12,
    animated: true
});

// Name the attachment .webp when animated: true
const attachment = new AttachmentBuilder(buffer, { name: 'rank.webp' });
await interaction.editReply({ files: [attachment] });
```

If you still specifically require a legacy `.gif` buffer, pass `format: 'gif'` on templates (`rankCard({ ..., animated: true, format: 'gif' })`) or call `.exportGIF()` on `CanvasBuilder` / `TimelineBuilder`.

### 2. Custom `CanvasBuilder` Animated Exports
- Prefer `.exportWebP({ fps: 30, quality: 92 })` for crisp TrueColor animations.
- Existing `.exportGIF()` calls continue to work and automatically gain v3's dirty-rectangle local 256-color palettes and temporal frame deduplication.

---

## Upgrading from v1 to v2

Animafy v2.0 introduces powerful new composition capabilities and built-in templates while maintaining core backwards compatibility. However, there are a few structural changes you should be aware of when migrating.

## 1. Avatar URL Fetching (Important)

In v1, you might have written logic to manually force `extension: 'gif'` when fetching user avatars from Discord:

```javascript
// V1 Code (Deprecated & Causes 415 HTTP Errors)
const url = interaction.user.displayAvatarURL({ 
    extension: isAnimated ? 'gif' : 'png', 
    size: 256 
});
```

In v2, Animafy is highly strict about media types. If a user does not have an animated Nitro avatar, forcing `.gif` causes Discord to return a static image disguised as a GIF, breaking the native engine decoding process.

**The Fix:**
Always use `forceStatic: false` and request `extension: 'png'`. Discord will correctly intercept the request and return `.gif` if the user is animated, and `.png` if they are static.

```javascript
// V2/V3 Code (Safe)
const url = interaction.user.displayAvatarURL({ 
    extension: 'png', 
    forceStatic: false, 
    size: 256 
});
```

## 2. Using Built-in Templates

If you previously built manual `/rank` or `/welcome` cards by manually aligning `drawText()` and `drawAvatar()` on `CanvasBuilder`, you can now delete all that boilerplate!

```javascript
const buffer = await animafyClient.rankCard({
    username: 'DiscordUser',
    avatarUrl: url,
    level: 10,
    xp: 500,
    maxXp: 1000,
    rank: 1
});
```
This single call replaces 15+ lines of layout math.

## 3. Background Color Execution

In v1, `setBackground()` was just an operation placed in the operations array. 
In v2+, `setBackground()` modifies internal rendering state *prior* to processing standard operations to ensure transparencies and timeline transitions don't bleed into previous frames.
It is highly recommended to call `.setBackground()` immediately after `.setSize()` on your `CanvasBuilder`.

## 4. Visual Effects State

If you use `setShadow()` or `setFilter()`, these apply to the global canvas context. You MUST encapsulate them using `pushState()` and `popState()` to prevent shadows from bleeding onto unintended text.

```javascript
builder
    .pushState() // Save context
    .setShadow(5, 5, 10, 'rgba(0,0,0,0.5)')
    .drawText('Glowing Title', 100, 100, 40, 'Arial', '#fff')
    .popState() // Restore context, shadow removed!
    .drawText('Normal Subtitle', 100, 150, 20, 'Arial', '#fff');
```
