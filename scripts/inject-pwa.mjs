// Post-export PWA injector. Expo's web export doesn't add a manifest or service
// worker, so after `expo export --platform web` we copy the PWA assets from
// public/ into dist/ and inject the head + SW registration into index.html.
// Idempotent — safe to run repeatedly.
import { readFile, writeFile, readdir, copyFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const publicDir = path.join(root, 'public');

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

const indexPath = path.join(dist, 'index.html');
if (!(await exists(indexPath))) {
  console.error('✗ dist/index.html not found — run `expo export --platform web` first.');
  process.exit(1);
}

// 1. Ensure public/ assets are present in dist.
if (await exists(publicDir)) {
  for (const name of await readdir(publicDir)) {
    await copyFile(path.join(publicDir, name), path.join(dist, name));
  }
}

// 2. Inject head tags + SW registration (only if not already there).
let html = await readFile(indexPath, 'utf8');

const head = `
    <link rel="manifest" href="/manifest.json" />
    <meta name="theme-color" content="#2C2A26" />
    <meta name="description" content="A personal operating system for intentional living." />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="LifeOS" />`;

const swReg = `<script>if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});}</script>`;

if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', `${head}\n  </head>`);
}
if (!html.includes("serviceWorker.register")) {
  html = html.replace('</body>', `  ${swReg}\n</body>`);
}

await writeFile(indexPath, html);
console.log('✓ PWA injected — manifest, icons, theme-color, and service worker registered.');
