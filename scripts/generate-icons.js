/**
 * Generates LifeOS app icons as PNGs — no native image tooling required.
 * A calm brand mark: a sage dot on charcoal (or transparent for overlays).
 *
 *   node scripts/generate-icons.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const crcTable = (() => {
  const t = [];
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** pixelFn(x, y) -> [r, g, b, a] */
function png(size, pixelFn) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  let p = 0;
  for (let y = 0; y < size; y += 1) {
    raw[p++] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = pixelFn(x, y);
      raw[p++] = r;
      raw[p++] = g;
      raw[p++] = b;
      raw[p++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CHARCOAL = [44, 42, 38, 255];
const SAGE = [126, 155, 138, 255];
const CREAM = [247, 246, 242, 255];
const CLEAR = [0, 0, 0, 0];

function lerp(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
    Math.round(a[3] + (b[3] - a[3]) * t),
  ];
}

/** Soft-edged filled circle over a background. */
function dot(bg, fg, radiusRatio) {
  return (size) => {
    const cx = size / 2;
    const cy = size / 2;
    const r = size * radiusRatio;
    return (x, y) => {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const edge = r - d;
      if (edge >= 1) return fg;
      if (edge <= -1) return bg;
      const t = (edge + 1) / 2;
      return lerp(bg, fg, t);
    };
  };
}

/**
 * Full-bleed icon: charcoal background with a large sage circle, a cream
 * highlight in the top-left for depth, and subtle darkening at the bottom
 * edge. Fills the whole canvas so macOS's built-in rounded-corner masking
 * produces a clean, proportional dock icon that looks native.
 */
function fullIcon(radiusRatio) {
  return (size) => {
    const cx = size / 2;
    const cy = size / 2;
    const r = size * radiusRatio;
    // Highlight (light reflection) offset to top-left inside the sage circle
    const lx = cx - r * 0.3;
    const ly = cy - r * 0.35;
    const lr = r * 0.55;
    return (x, y) => {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const edge = r - d;
      if (edge <= -1) return CHARCOAL;
      if (edge >= 1) {
        let c = SAGE;
        // Cream highlight gradient in top-left
        const ld = Math.hypot(x + 0.5 - lx, y + 0.5 - ly);
        if (ld < lr) {
          const t = Math.max(0, 1 - ld / lr);
          c = lerp(c, CREAM, t * t * 0.3);
        }
        // Subtle darkening toward the bottom edge for depth
        const down = Math.max(0, (d - r * 0.5) / (r * 0.5));
        c = lerp(c, CHARCOAL, down * down * 0.08);
        return c;
      }
      return lerp(CHARCOAL, SAGE, (edge + 1) / 2);
    };
  };
}

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });

// All full-bleed icons use the polished fullIcon design — charcoal bg with a
// large sage circle + subtle cream reflection. These fill the canvas so macOS
// and iOS can apply their natural rounded-corner masking cleanly.
const full = fullIcon(0.35);
const targets = [
  { file: 'icon.png', size: 1024, fn: full },
  { file: 'adaptive-icon.png', size: 1024, fn: dot(CLEAR, SAGE, 0.18) },
  { file: 'splash-icon.png', size: 1024, fn: dot(CLEAR, SAGE, 0.16) },
  { file: 'favicon.png', size: 48, fn: full },
  { file: '../public/icon-192.png', size: 192, fn: full },
  { file: '../public/icon-512.png', size: 512, fn: full },
  { file: '../public/apple-touch-icon.png', size: 180, fn: full },
];

for (const { file, size, fn } of targets) {
  fs.writeFileSync(path.join(outDir, file), png(size, fn(size)));
  console.log(`  ✓ assets/${file} (${size}×${size})`);
}
console.log('Done.');
