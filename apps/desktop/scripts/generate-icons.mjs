#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ICONS_DIR = path.resolve(__dirname, '../src-tauri/icons');

// Build standard IEEE 802.3 CRC32 lookup table once.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colorType = 6 (RGBA)
  ihdr[10] = 0; // compression method
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace method

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIcoFromPngs(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir[2] = 0; // palette count
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // color planes
    dir.writeUInt16LE(32, 6); // bits per pixel
    dir.writeUInt32LE(entry.png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += entry.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((entry) => entry.png)]);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - halfW + radius;
  const qy = Math.abs(py - cy) - halfH + radius;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - radius;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom === 0 ? 0 : Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdCircle(px, py, cx, cy, radius) {
  return Math.hypot(px - cx, py - cy) - radius;
}

function blendOver(dstR, dstG, dstB, dstA, srcR, srcG, srcB, srcA) {
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 1e-6) {
    return [0, 0, 0, 0];
  }
  const outR = (srcR * srcA + dstR * dstA * (1 - srcA)) / outA;
  const outG = (srcG * srcA + dstG * dstA * (1 - srcA)) / outA;
  const outB = (srcB * srcA + dstB * dstA * (1 - srcA)) / outA;
  return [outR, outG, outB, outA];
}

function cov(dist, aa) {
  return Math.max(0, Math.min(1, 0.5 - dist / aa));
}

function sampleEmblemPixel(nx, ny, pixelSize) {
  const aa = Math.max(0.008, 1.35 / pixelSize);

  // Matte-dark rounded-square base (#191919) with subtle rim (#2d2d2d)
  const bgDist = sdRoundedBox(nx, ny, 0.5, 0.5, 0.44, 0.44, 0.19);
  const bgAlpha = cov(bgDist, aa);
  if (bgAlpha <= 0) {
    return [0, 0, 0, 0];
  }

  let r = 0x19;
  let g = 0x19;
  let b = 0x19;
  let a = bgAlpha;

  const innerDist = sdRoundedBox(nx, ny, 0.5, 0.5, 0.415, 0.415, 0.17);
  if (bgDist < 0 && innerDist > -aa) {
    const rimAlpha = cov(Math.abs(bgDist + 0.014) - 0.011, aa) * bgAlpha;
    [r, g, b, a] = blendOver(r, g, b, a, 0x2e, 0x2e, 0x2e, rimAlpha);
  }

  // Geometric open-book / node emblem (#e8e8e8)
  const strokeHalf = Math.max(0.025, 0.026 + 0.22 / pixelSize);
  const thinStrokeHalf = strokeHalf * 0.78;

  const bookSegments = [
    // Center spine
    [0.50, 0.38, 0.50, 0.74, strokeHalf],
    // Left page outer contour
    [0.50, 0.38, 0.23, 0.31, strokeHalf],
    [0.23, 0.31, 0.23, 0.67, strokeHalf],
    [0.23, 0.67, 0.50, 0.74, strokeHalf],
    // Right page outer contour
    [0.50, 0.38, 0.77, 0.31, strokeHalf],
    [0.77, 0.31, 0.77, 0.67, strokeHalf],
    [0.77, 0.67, 0.50, 0.74, strokeHalf],
    // Inner node/line strokes on left and right pages
    [0.31, 0.44, 0.43, 0.47, thinStrokeHalf],
    [0.31, 0.55, 0.43, 0.58, thinStrokeHalf],
    [0.57, 0.47, 0.69, 0.44, thinStrokeHalf],
    [0.57, 0.58, 0.69, 0.55, thinStrokeHalf],
    // Subtle stem connecting spine to top accent node
    [0.50, 0.38, 0.50, 0.26, thinStrokeHalf],
  ];

  let emblemDist = Infinity;
  for (const [ax, ay, bx, by, radius] of bookSegments) {
    const d = sdSegment(nx, ny, ax, ay, bx, by) - radius;
    if (d < emblemDist) {
      emblemDist = d;
    }
  }

  // Crisp corner node dots on the book wings and spine base
  const nodeRadius = strokeHalf * 1.32;
  const bookNodes = [
    [0.23, 0.31, nodeRadius],
    [0.77, 0.31, nodeRadius],
    [0.50, 0.74, nodeRadius * 0.95],
  ];
  for (const [cx, cy, radius] of bookNodes) {
    const d = sdCircle(nx, ny, cx, cy, radius);
    if (d < emblemDist) {
      emblemDist = d;
    }
  }

  const emblemAlpha = cov(emblemDist, aa) * bgAlpha;
  if (emblemAlpha > 0) {
    [r, g, b, a] = blendOver(r, g, b, a, 0xe8, 0xe8, 0xe8, emblemAlpha);
  }

  // Accent node dot (#2383e2) centered above the spine
  const accentRadius = Math.max(0.068, 0.066 + 0.15 / pixelSize);
  const accentDist = sdCircle(nx, ny, 0.50, 0.22, accentRadius);
  const accentAlpha = cov(accentDist, aa) * bgAlpha;
  if (accentAlpha > 0) {
    [r, g, b, a] = blendOver(r, g, b, a, 0x23, 0x83, 0xe2, accentAlpha);
  }

  return [r, g, b, a];
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4;
  const invSamples = 1 / (samples * samples);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;
          const [sr, sg, sb, sa] = sampleEmblemPixel(nx, ny, size);
          sumR += sr * sa;
          sumG += sg * sa;
          sumB += sb * sa;
          sumA += sa;
        }
      }

      const avgA = sumA * invSamples;
      const idx = (y * size + x) * 4;
      if (avgA <= 1e-6) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      } else {
        rgba[idx] = Math.min(255, Math.round((sumR * invSamples) / avgA));
        rgba[idx + 1] = Math.min(255, Math.round((sumG * invSamples) / avgA));
        rgba[idx + 2] = Math.min(255, Math.round((sumB * invSamples) / avgA));
        rgba[idx + 3] = Math.min(255, Math.round(avgA * 255));
      }
    }
  }

  return rgba;
}

function main() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });

  const pngBySize = new Map();
  for (const size of [32, 128, 256]) {
    const rgba = renderIconRgba(size);
    pngBySize.set(size, encodePngRgba(size, size, rgba));
  }

  const outputs = [
    ['32x32.png', pngBySize.get(32)],
    ['128x128.png', pngBySize.get(128)],
    ['128x128@2x.png', pngBySize.get(256)],
    ['icon.png', pngBySize.get(256)],
    [
      'icon.ico',
      encodeIcoFromPngs([
        { size: 32, png: pngBySize.get(32) },
        { size: 256, png: pngBySize.get(256) },
      ]),
    ],
  ];

  for (const [filename, buffer] of outputs) {
    const outPath = path.join(ICONS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`[generate-icons] Wrote ${filename} (${buffer.length} bytes)`);
  }
}

main();
