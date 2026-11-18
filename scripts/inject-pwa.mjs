// Post-export PWA injector. Expo's web export doesn't add a manifest or service
// worker, so after `expo export --platform web` we copy the PWA assets from
// public/ into dist/ (or the folder given as the first argument) and inject the head + SW registration into index.html.
// Idempotent — safe to run repeatedly.
//
// The HTML itself lives in pwaHtml.mjs, which has tests; this file is the IO.
import { readFile, writeFile, readdir, copyFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildIdFrom,
  injectPwa,
  stampServiceWorker,
  SW_REGISTER_JS,
  SW_REGISTER_PATH,
} from './pwaHtml.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// The app builds to dist/; the public demo (`npm run build:web:demo`) passes
// its own folder, dist-demo/, so building one never overwrites the other.
const outDir = process.argv[2] ?? 'dist';
const dist = path.join(root, outDir);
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
  console.error(`✗ ${outDir}/index.html not found — run \`expo export --platform web\` first.`);
  process.exit(1);
}

// 1. Ensure public/ assets are present in dist.
if (await exists(publicDir)) {
  for (const name of await readdir(publicDir)) {
    await copyFile(path.join(publicDir, name), path.join(dist, name));
  }
}

// 2. The service worker registration, as a file the CSP can allow by origin.
await writeFile(path.join(dist, SW_REGISTER_PATH), SW_REGISTER_JS);

const html = await readFile(indexPath, 'utf8');

// 3. Name the service worker's cache after this build, so a deploy starts a
//    fresh one and `activate` deletes what came before.
const swPath = path.join(dist, 'sw.js');
if (await exists(swPath)) {
  const buildId = buildIdFrom(html);
  await writeFile(swPath, stampServiceWorker(await readFile(swPath, 'utf8'), buildId));
  if (!buildId) console.warn('! no hashed bundle found — the service worker cache is unversioned');
}

// 4. Head tags, global CSS and the registration script tag.
await writeFile(indexPath, injectPwa(html));
console.log('✓ PWA injected — manifest, icons, theme-color, and service worker registered.');
