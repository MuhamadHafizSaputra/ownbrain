#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');
const MASTER_PNG_PATH = path.resolve(__dirname, '../assets/logo-master.png');
const TAURI_ICONS_DIR = path.resolve(__dirname, '../src-tauri/icons');
const WEB_PUBLIC_DIR = path.resolve(REPO_ROOT, 'apps/web/public');
const DOCS_DIR = path.resolve(REPO_ROOT, 'docs');

// Standard IEEE 802.3 CRC32 lookup table.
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

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(pngBuffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!pngBuffer.subarray(0, 8).equals(signature)) {
    throw new Error('Invalid PNG signature in master logo');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = pngBuffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported master PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const recon = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y += 1) {
    const filterType = raw[y * (stride + 1)];
    const rowInStart = y * (stride + 1) + 1;
    const rowOutStart = y * stride;

    for (let i = 0; i < stride; i += 1) {
      const xByte = raw[rowInStart + i];
      const left = i >= bpp ? recon[rowOutStart + i - bpp] : 0;
      const up = y > 0 ? recon[rowOutStart - stride + i] : 0;
      const upLeft = y > 0 && i >= bpp ? recon[rowOutStart - stride + i - bpp] : 0;

      let val = xByte;
      if (filterType === 1) {
        val = (xByte + left) & 0xff;
      } else if (filterType === 2) {
        val = (xByte + up) & 0xff;
      } else if (filterType === 3) {
        val = (xByte + ((left + up) >> 1)) & 0xff;
      } else if (filterType === 4) {
        val = (xByte + paethPredictor(left, up, upLeft)) & 0xff;
      }
      recon[rowOutStart + i] = val;
    }
  }

  if (colorType === 6) {
    return { width, height, rgba: recon };
  }

  const rgba = Buffer.alloc(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    rgba[p * 4] = recon[p * 3];
    rgba[p * 4 + 1] = recon[p * 3 + 1];
    rgba[p * 4 + 2] = recon[p * 3 + 2];
    rgba[p * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

function downsampleRgba(src, srcW, srcH, dstSize) {
  if (srcW === dstSize && srcH === dstSize) {
    return Buffer.from(src);
  }

  const dst = Buffer.alloc(dstSize * dstSize * 4);
  const scaleX = srcW / dstSize;
  const scaleY = srcH / dstSize;

  for (let dy = 0; dy < dstSize; dy += 1) {
    const sy0 = dy * scaleY;
    const sy1 = (dy + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(srcH - 1, Math.ceil(sy1) - 1);

    for (let dx = 0; dx < dstSize; dx += 1) {
      const sx0 = dx * scaleX;
      const sx1 = (dx + 1) * scaleX;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcW - 1, Math.ceil(sx1) - 1);

      let weightSum = 0;
      let premulR = 0;
      let premulG = 0;
      let premulB = 0;
      let alphaSum = 0;

      for (let sy = iy0; sy <= iy1; sy += 1) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;

        for (let sx = ix0; sx <= ix1; sx += 1) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;

          const w = wx * wy;
          const sIdx = (sy * srcW + sx) * 4;
          const a = src[sIdx + 3] / 255;

          weightSum += w;
          alphaSum += a * w;
          premulR += src[sIdx] * a * w;
          premulG += src[sIdx + 1] * a * w;
          premulB += src[sIdx + 2] * a * w;
        }
      }

      const dIdx = (dy * dstSize + dx) * 4;
      const avgA = weightSum > 0 ? alphaSum / weightSum : 0;
      if (avgA <= 1e-6) {
        dst[dIdx] = 0;
        dst[dIdx + 1] = 0;
        dst[dIdx + 2] = 0;
        dst[dIdx + 3] = 0;
      } else {
        dst[dIdx] = Math.min(255, Math.round(premulR / alphaSum));
        dst[dIdx + 1] = Math.min(255, Math.round(premulG / alphaSum));
        dst[dIdx + 2] = Math.min(255, Math.round(premulB / alphaSum));
        dst[dIdx + 3] = Math.min(255, Math.round(avgA * 255));
      }
    }
  }

  return dst;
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

function main() {
  if (!fs.existsSync(MASTER_PNG_PATH)) {
    throw new Error(`Master logo not found at ${MASTER_PNG_PATH}`);
  }

  const masterBuf = fs.readFileSync(MASTER_PNG_PATH);
  const master = decodePngRgba(masterBuf);

  fs.mkdirSync(TAURI_ICONS_DIR, { recursive: true });
  fs.mkdirSync(WEB_PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(DOCS_DIR, { recursive: true });

  const sizes = [16, 32, 48, 128, 180, 192, 256, 512];
  const pngBySize = new Map();
  for (const size of sizes) {
    const rgba = downsampleRgba(master.rgba, master.width, master.height, size);
    pngBySize.set(size, encodePngRgba(size, size, rgba));
  }

  const outputs = [
    // Tauri desktop icons
    [path.join(TAURI_ICONS_DIR, '32x32.png'), pngBySize.get(32)],
    [path.join(TAURI_ICONS_DIR, '128x128.png'), pngBySize.get(128)],
    [path.join(TAURI_ICONS_DIR, '128x128@2x.png'), pngBySize.get(256)],
    [path.join(TAURI_ICONS_DIR, 'icon.png'), pngBySize.get(512)],
    [
      path.join(TAURI_ICONS_DIR, 'icon.ico'),
      encodeIcoFromPngs([
        { size: 16, png: pngBySize.get(16) },
        { size: 32, png: pngBySize.get(32) },
        { size: 48, png: pngBySize.get(48) },
        { size: 256, png: pngBySize.get(256) },
      ]),
    ],
    // Web app public icons & PWA assets
    [path.join(WEB_PUBLIC_DIR, 'favicon-32x32.png'), pngBySize.get(32)],
    [path.join(WEB_PUBLIC_DIR, 'apple-touch-icon.png'), pngBySize.get(180)],
    [path.join(WEB_PUBLIC_DIR, 'logo-192.png'), pngBySize.get(192)],
    [path.join(WEB_PUBLIC_DIR, 'logo.png'), pngBySize.get(256)],
    [path.join(WEB_PUBLIC_DIR, 'logo-512.png'), pngBySize.get(512)],
    // Docs / README header badge
    [path.join(DOCS_DIR, 'logo.png'), pngBySize.get(256)],
  ];

  for (const [outPath, buffer] of outputs) {
    fs.writeFileSync(outPath, buffer);
    const rel = path.relative(REPO_ROOT, outPath);
    console.log(`[generate-icons] Wrote ${rel} (${buffer.length} bytes)`);
  }
}

main();
