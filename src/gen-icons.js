/**
 * gen-icons.js — generate minimal teletext-style PNG icons
 *
 * Writes site/icons/icon-192.png and site/icons/icon-512.png.
 * No external dependencies — uses only Node built-ins (zlib, fs).
 *
 * Each icon: solid blue background (#0000ff), white pixel-art
 * "RC" letterform in the centre, as a nod to ReCeefax.
 *
 * PNG format: RGBA, 8-bit, filter type 0 (None) per row.
 */

import { deflateSync } from 'zlib';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = join(__dirname, '..', 'site', 'icons');
mkdirSync(ICONS_DIR, { recursive: true });

// ── PNG helpers ───────────────────────────────────────────────

function uint32BE(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n, 0);
  return b;
}

function crc32(buf) {
  const table = makeCrcTable();
  let crc = 0xffffffff;
  for (const byte of buf) crc = (table[(crc ^ byte) & 0xff] ^ (crc >>> 8)) >>> 0;
  return (crc ^ 0xffffffff) >>> 0;
}

let _crcTable = null;
function makeCrcTable() {
  if (_crcTable) return _crcTable;
  _crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    _crcTable[n] = c >>> 0;
  }
  return _crcTable;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const payload   = Buffer.concat([typeBytes, data]);
  const crc       = uint32BE(crc32(payload));
  return Buffer.concat([uint32BE(data.length), typeBytes, data, crc]);
}

function ihdr(width, height) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width,  0);
  data.writeUInt32BE(height, 4);
  data[8]  = 8;   // bit depth
  data[9]  = 2;   // colour type: RGB
  data[10] = 0;   // compression
  data[11] = 0;   // filter
  data[12] = 0;   // interlace
  return chunk('IHDR', data);
}

/**
 * Build raw image data and compress it into an IDAT chunk.
 * drawFn(x, y) returns [r, g, b].
 */
function idat(width, height, drawFn) {
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0; // filter: None
    for (let x = 0; x < width; x++) {
      const [r, g, b] = drawFn(x, y);
      row[1 + x * 3]     = r;
      row[1 + x * 3 + 1] = g;
      row[1 + x * 3 + 2] = b;
    }
    rows.push(row);
  }
  const raw        = Buffer.concat(rows);
  const compressed = deflateSync(raw, { level: 9 });
  return chunk('IDAT', compressed);
}

function iend() {
  return chunk('IEND', Buffer.alloc(0));
}

function png(width, height, drawFn) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, ihdr(width, height), idat(width, height, drawFn), iend()]);
}

// ── Pixel-art "RC" glyph (14×9 bitmap, 1 = white, 0 = blue) ──
//
//  R R R . . C C C C . . . .
//  R . . R . C . . . . . . .
//  R . . R . C . . . . . . .
//  R R R . . C . . . . . . .
//  R . R . . C . . . . . . .
//  R . . R . C . . . . . . .
//  R . . R . C C C C . . . .

const GLYPH = [
  [1,1,1,0,0,1,1,1,1],
  [1,0,0,1,0,1,0,0,0],
  [1,0,0,1,0,1,0,0,0],
  [1,1,1,0,0,1,0,0,0],
  [1,0,1,0,0,1,0,0,0],
  [1,0,0,1,0,1,0,0,0],
  [1,0,0,1,0,1,1,1,1],
];
const GLYPH_W = GLYPH[0].length;
const GLYPH_H = GLYPH.length;

function makeDrawFn(size) {
  // Scale the glyph to fill ~50% of the icon
  const scale   = Math.max(1, Math.floor(size * 0.5 / GLYPH_W));
  const pw      = GLYPH_W * scale;
  const ph      = GLYPH_H * scale;
  const offsetX = Math.floor((size - pw) / 2);
  const offsetY = Math.floor((size - ph) / 2);

  return (x, y) => {
    const gx = Math.floor((x - offsetX) / scale);
    const gy = Math.floor((y - offsetY) / scale);
    if (gx >= 0 && gx < GLYPH_W && gy >= 0 && gy < GLYPH_H && GLYPH[gy][gx] === 1) {
      return [255, 255, 255]; // white pixel
    }
    return [0, 0, 255]; // blue background
  };
}

// ── Write icons ───────────────────────────────────────────────

for (const size of [192, 512]) {
  const buf  = png(size, size, makeDrawFn(size));
  const path = join(ICONS_DIR, `icon-${size}.png`);
  writeFileSync(path, buf);
  console.log(`Wrote ${path} (${buf.length} bytes)`);
}
