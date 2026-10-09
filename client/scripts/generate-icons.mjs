// client/scripts/generate-icons.mjs
// Generates the PWA icon set (DIKSHA "D" mark on the brand blue) as PNG files — no image libraries needed.
//
//   node scripts/generate-icons.mjs        (run from client/; writes public/icons/*.png and public/apple-touch-icon.png)
//
// Output
//   icons/icon-192x192.png            purpose "any"      rounded square
//   icons/icon-512x512.png            purpose "any"      rounded square
//   icons/icon-512x512-maskable.png   purpose "maskable" full-bleed square, mark inside the 80% safe zone
//   apple-touch-icon.png (180x180)    full-bleed square (iOS applies its own rounding)
//
// The mark is drawn from two analytic shapes (stem + half-ellipse bowl) and anti-aliased by 4x4 supersampling.

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BRAND = [0x1e, 0x40, 0xaf]; // #1e40af (theme_color)
const WHITE = [0xff, 0xff, 0xff];

// ── the "D" glyph in a unit square ────────────────────────────────────────────
const inD = (x, y) => {
  const stem = x >= 0.34 && x <= 0.46 && y >= 0.25 && y <= 0.75;
  const bowlOuter = x >= 0.46 && ((x - 0.46) / 0.22) ** 2 + ((y - 0.5) / 0.25) ** 2 <= 1;
  const hole = x >= 0.46 && ((x - 0.46) / 0.1) ** 2 + ((y - 0.5) / 0.13) ** 2 <= 1;
  return (stem || bowlOuter) && !hole;
};

const inRoundedSquare = (x, y, radius) => {
  if (radius <= 0) return true;
  const cx = x < radius ? radius : x > 1 - radius ? 1 - radius : x;
  const cy = y < radius ? radius : y > 1 - radius ? 1 - radius : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
};

// ── PNG encoding ──────────────────────────────────────────────────────────────
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};
const encodePng = (size, rgba) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    rows[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// ── rendering ─────────────────────────────────────────────────────────────────
const SS = 4; // 4x4 supersampling
const render = (size, { radius, markScale }) => {
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          if (!inRoundedSquare(x, y, radius)) continue;
          // scale the mark about the centre (used to keep it inside the maskable safe zone)
          const mx = (x - 0.5) / markScale + 0.5;
          const my = (y - 0.5) / markScale + 0.5;
          const colour = inD(mx, my) ? WHITE : BRAND;
          r += colour[0]; g += colour[1]; b += colour[2]; a += 255;
        }
      }
      const n = SS * SS;
      const i = (py * size + px) * 4;
      const covered = a / 255; // number of covered subsamples
      rgba[i] = covered ? Math.round(r / covered) : 0;
      rgba[i + 1] = covered ? Math.round(g / covered) : 0;
      rgba[i + 2] = covered ? Math.round(b / covered) : 0;
      rgba[i + 3] = Math.round((covered / n) * 255);
    }
  }
  return encodePng(size, rgba);
};

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '..', 'public');
mkdirSync(join(publicDir, 'icons'), { recursive: true });

const files = [
  ['icons/icon-192x192.png', 192, { radius: 0.18, markScale: 1 }],
  ['icons/icon-512x512.png', 512, { radius: 0.18, markScale: 1 }],
  ['icons/icon-512x512-maskable.png', 512, { radius: 0, markScale: 0.8 }], // 80% safe zone
  ['apple-touch-icon.png', 180, { radius: 0, markScale: 0.9 }],
];
for (const [name, size, options] of files) {
  const png = render(size, options);
  writeFileSync(join(publicDir, name), png);
  console.log(`wrote public/${name} (${size}x${size}, ${png.length} bytes)`);
}
