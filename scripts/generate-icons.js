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
const CLEAR = [0, 0, 0, 0];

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
      // 2px anti-aliased ring
      const t = (edge + 1) / 2;
      return [
        Math.round(bg[0] + (fg[0] - bg[0]) * t),
        Math.round(bg[1] + (fg[1] - bg[1]) * t),
        Math.round(bg[2] + (fg[2] - bg[2]) * t),
        Math.round(bg[3] + (fg[3] - bg[3]) * t),
      ];
    };
  };
}

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });

const targets = [
  { file: 'icon.png', size: 1024, fn: dot(CHARCOAL, SAGE, 0.26) },
  { file: 'adaptive-icon.png', size: 1024, fn: dot(CLEAR, SAGE, 0.18) },
  { file: 'splash-icon.png', size: 1024, fn: dot(CLEAR, SAGE, 0.16) },
  { file: 'favicon.png', size: 48, fn: dot(CHARCOAL, SAGE, 0.32) },
  // Web/PWA icons with transparent bg — dot is larger (40%) so it fills the
  // dock icon nicely instead of being a tiny speck on a giant transparent canvas.
  { file: '../public/icon-192.png', size: 192, fn: dot(CLEAR, SAGE, 0.4) },
  { file: '../public/icon-512.png', size: 512, fn: dot(CLEAR, SAGE, 0.4) },
  { file: '../public/apple-touch-icon.png', size: 180, fn: dot(CLEAR, SAGE, 0.4) },
];

for (const { file, size, fn } of targets) {
  fs.writeFileSync(path.join(outDir, file), png(size, fn(size)));
  console.log(`  ✓ assets/${file} (${size}×${size})`);
}
console.log('Done.');
