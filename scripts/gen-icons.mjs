/**
 * 生成应用图标（无外部依赖，纯 PNG 编码）。
 * 产出：build/icon.png（512x512，用于 builder）、build/icon.ico（多尺寸）。
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const outDir = path.join(root, 'build');
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 绘制一个简单的"取词框+气泡"图标 */
function drawIcon(size) {
  const px = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const r = size * 0.44;
  const set = (x, y, r0, g0, b0, a0) => {
    const i = (y * size + x) * 4;
    px[i] = r0; px[i + 1] = g0; px[i + 2] = b0; px[i + 3] = a0;
  };
  // 背景圆：蓝色渐变
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - cx, y - cx);
      if (d <= r) {
        const t = (x + y) / (2 * size);
        const r0 = Math.round(56 + t * 40);
        const g0 = Math.round(132 + t * 60);
        const b0 = Math.round(232 - t * 20);
        set(x, y, r0, g0, b0, 255);
      }
    }
  }
  // 高光
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - cx * 0.72, y - cx * 0.68);
      if (d <= r * 0.52) {
        const i = (y * size + x) * 4;
        const a = px[i + 3];
        if (a) {
          px[i] = Math.min(255, px[i] + 40);
          px[i + 1] = Math.min(255, px[i + 1] + 40);
          px[i + 2] = Math.min(255, px[i + 2] + 40);
        }
      }
    }
  }
  // 中间一个"取词框"
  const bw = size * 0.42, bh = size * 0.2;
  const bx0 = Math.round(cx - bw / 2), by0 = Math.round(cx - bh / 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const onEdge =
        x >= bx0 && x < bx0 + bw && y >= by0 && y < by0 + bh &&
        (x === bx0 || x === bx0 + bw - 1 || y === by0 || y === by0 + bh - 1);
      const onBar = x >= bx0 - size * 0.04 && x < bx0 + bw + size * 0.04 &&
        Math.abs(y - (by0 + bh * 0.55)) < size * 0.028;
      if (onEdge || onBar) set(x, y, 255, 255, 255, 255);
    }
  }
  // 底部气泡
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - (cx + size * 0.18);
      const d = Math.hypot(dx, dy);
      if (d <= size * 0.2) set(x, y, 255, 255, 255, 235);
      if (Math.abs(x - cx) <= size * 0.045 && y > cx + size * 0.18 && y < cx + size * 0.34) {
        set(x, y, 255, 255, 255, 235);
      }
    }
  }
  return px;
}

const PNG_SIZES = [512];
const ICO_SIZES = [16, 32, 48, 64, 128, 256];

// PNG
for (const size of PNG_SIZES) {
  const png = encodePNG(size, size, drawIcon(size));
  writeFileSync(path.join(outDir, `icon${size === 512 ? '' : `-${size}`}.png`), png);
}
writeFileSync(path.join(outDir, 'icon.png'), encodePNG(512, 512, drawIcon(512)));

// ICO (PNG-compressed entries, supported by electron-builder)
function buildICO(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + entries.length * 16;
  const dir = [];
  for (const { size, data } of entries) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0; e[3] = 0;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    dir.push(e);
    offset += data.length;
  }
  return Buffer.concat([header, ...dir, ...entries.map((e) => e.data)]);
}

const icoEntries = ICO_SIZES.map((size) => ({ size, data: encodePNG(size, size, drawIcon(size)) }));
writeFileSync(path.join(outDir, 'icon.ico'), buildICO(icoEntries));

console.log('[icons] generated build/icon.png, build/icon.ico');
