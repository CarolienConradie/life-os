// Post-export PWA injector. Expo's web export doesn't add a manifest or service
// worker, so after `expo export --platform web` we copy the PWA assets from
// public/ into dist/ and inject the head + SW registration into index.html.
// Idempotent — safe to run repeatedly.
//
// The HTML itself lives in pwaHtml.mjs, which has tests; this file is the IO.
import { readFile, writeFile, readdir, copyFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { injectPwa, SW_REGISTER_JS, SW_REGISTER_PATH } from './pwaHtml.mjs';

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

// 2. The service worker registration, as a file the CSP can allow by origin.
await writeFile(path.join(dist, SW_REGISTER_PATH), SW_REGISTER_JS);

// 3. Head tags, global CSS and the registration script tag.
await writeFile(indexPath, injectPwa(await readFile(indexPath, 'utf8')));
console.log('✓ PWA injected — manifest, icons, theme-color, and service worker registered.');
