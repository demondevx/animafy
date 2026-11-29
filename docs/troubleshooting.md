# Troubleshooting

While Animafy is built to handle edge cases gracefully, you may run into issues depending on your hardware, network, or Node.js environment. Here is how to fix common problems.

### My GIF exports are taking 2-3 seconds and feeling slow
GIF encoding is mathematically expensive. 
**Solution:** Pass `{ fastMode: true }` to `exportGIF()`. This will cut the frame rate in half and use native downsampling, usually dropping export times from ~2.5s to ~300ms.

### My bot gets "Interaction Failed" when generating GIFs
If you are generating complex GIFs without `fastMode` on slower hardware, it might take more than 3 seconds. Discord enforces a strict 3-second limit to respond to interactions.
**Solution:** Always call `await interaction.deferReply()` as the very first line in your execute function. This gives you 15 minutes to process and upload the final image.

### `Failed to fetch asset... Unsupported Media Type` when loading avatars
This happens when you force Discord to return a `.gif` for a user who does not have an animated Nitro avatar. Discord returns a static image under the hood with a PNG/WebP mime type, causing the AssetManager to safely abort the request.
**Solution:** Never use `extension: isAnimated ? 'gif' : 'png'`. Instead, use `user.displayAvatarURL({ size: 256, forceStatic: false, extension: 'png' })`. Discord will automatically and safely upgrade the request to a GIF if the user is animated, avoiding all 415 HTTP fetch errors.

### I'm getting `Error: Server busy`
Animafy protects your server from memory crashes by capping the internal Worker Queue to 100 concurrent jobs. If you exceed this, it rejects new requests to save the bot from crashing.
**Solution:** This usually means your bot is being spammed. Ensure you have Discord rate-limiting or cooldowns on your canvas commands. Alternatively, use `fastMode` to clear the queue faster.

### The text is rendering as blocks or random characters
This means `@napi-rs/canvas` cannot find the font family you specified on the host OS.
**Solution:** Ensure you pass a generic fallback like `'sans-serif'` in your `drawText` calls, or explicitly load and register a `.ttf` font file using `@napi-rs/canvas` GlobalFonts API during your bot's startup phase.

### Emojis aren't rendering / showing up as squares
Animafy automatically detects Unicode emojis and fetches SVG representations, but if you are attempting to use Discord Custom Emojis (e.g. `<:pepe:12345678>`), those are not raw unicode!
**Solution:** Animafy's `drawText` currently only parses raw unicode (like 🔥 or 🌍). Custom Discord emojis are actually images and must be parsed and downloaded separately, then drawn via `drawAvatar` or standard rendering APIs.

### Process is hanging / won't gracefully exit
Animafy Worker Threads are detached properly (`unref`), but if you are running tests or scripts that exit immediately after generating a canvas, ensure the promises have fully resolved.
**Solution:** Always `await` your `exportGIF()` calls before calling `process.exit()`. 

### RAM usage feels high
Rendering graphic sequences requires holding pixel buffers in memory.
**Solution:** Animafy actively purges memory, but V8 Garbage Collection happens on its own schedule. If you are doing manual load testing in a tight loop, you will see memory rise before it plummets. This is normal. If you need stricter limits, reduce the cache size: `createAnimafy({ cache: { maxSize: 50 } })`.


### My v3.0 animated template doesn't animate in Discord when named `.png`
In v3.0, `animated: true` outputs an **Animated WebP** buffer by default. Make sure you set your Discord `AttachmentBuilder` filename to end in `.webp` (for example `{ name: 'rank.webp' }`) so Discord's client plays the animation inline.

### Note on Custom Discord Emojis in v3.0
In v3.0, `drawText` natively parses and renders both Unicode emojis (via `jdecked/twemoji` CDN with automatic offline OS Color Emoji fallback) and custom Discord emojis (`<:name:id>` and animated `<a:name:id>`).

### Disabling Automatic Update Warnings
Starting in v3.0, `createAnimafy()` performs a lightweight background check against npm on startup and logs a console warning if a newer version is available. You can disable this by passing `createAnimafy({ checkUpdates: false })`.
