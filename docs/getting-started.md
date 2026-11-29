# Getting Started with Animafy

Welcome to **Animafy**, a blazing fast canvas and Animated WebP rendering engine built primarily for Discord bot development.

## Prerequisites
- Node.js 18.x or higher
- Discord.js v14 (if building a Discord bot)

## Installation
```bash
npm install animafy @napi-rs/canvas
```

## Basic Concepts

Animafy relies on a central `AssetManager` to safely cache and load image data across your application. To make this easy, we provide a dual-layer API:

### 1. Beginner API (Recommended)
This instantiates a safe, isolated client with built-in cache limits and decoders designed for Discord.

```typescript
import { createAnimafy } from 'animafy';
const animafy = createAnimafy();

const buffer = await animafy.canvas()
  .setSize(800, 300)
  .setBackground('#09090F')
  .drawGlassRect(24, 24, 752, 252, { blur: 16, radius: 20 })
  .drawText("Hello World", 400, 160, { fontSize: 36, fontWeight: 'extrabold', align: 'center' })
  .exportPNG();
```

### 2. Custom Configuration
For heavily sharded or multi-bot environments where you want custom worker pool and cache limits:

```typescript
import { createAnimafy } from 'animafy';

const client = createAnimafy({
  cache: {
    maxSize: 500, // Maximum cached assets in LRU memory
    ttl: 10 * 60 * 1000 // 10 minutes
  },
  workerPoolSize: 4,
  checkUpdates: true
});
```
