'use strict';

const fs = require('fs');
const zlib = require('zlib');

function crc32(buffer) {
  let crc = ~0;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function writePng(filePath, width, height, paint) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = paint(x, y, width, height);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.mkdirSync(require('path').dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
}

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t), 255];
}

function dist(x, y, cx, cy) {
  const dx = x - cx;
  const dy = y - cy;
  return Math.sqrt(dx * dx + dy * dy);
}

function paintHero(x, y, w, h) {
  const skyT = y / h;
  let color = mix([7, 20, 40], [22, 58, 42], skyT);
  const sun = dist(x, y, w * 0.72, h * 0.38);
  if (sun < 150) color = mix([255, 214, 120], color, Math.min(1, sun / 150));
  const planet = dist(x, y, w * 0.86, h * 0.2);
  if (planet < 105) color = mix([215, 196, 255], [42, 34, 112], planet / 105);
  if (y > h * 0.72) {
    const hill = (y - h * 0.72) / (h * 0.28);
    color = mix([47, 106, 58], [22, 53, 31], hill);
  }
  if ((x * 13 + y * 7) % 97 === 0) color = [255, 255, 255, 255];
  const stars = [
    [430, 250],
    [860, 210],
    [1080, 330],
    [520, 180],
  ];
  for (const [sx, sy] of stars) {
    if (dist(x, y, sx, sy) < 14) color = [255, 229, 138, 255];
  }
  const shipX = w * 0.5;
  const shipY = h * 0.58;
  const dx = x - shipX;
  const dy = y - shipY;
  if (dy > -70 && dy < 70 && Math.abs(dx) < (dy + 70) * 0.45) color = [122, 240, 255, 255];
  return color;
}

function paintThumb(x, y, w, h) {
  return paintHero(Math.round((x / w) * 1600), Math.round((y / h) * 900), 1600, 900);
}

function paintIcon(x, y, w, h) {
  const radius = 48;
  const inside =
    x >= radius && x < w - radius ||
    y >= radius && y < h - radius ||
    dist(x, y, radius, radius) <= radius ||
    dist(x, y, w - radius, radius) <= radius ||
    dist(x, y, radius, h - radius) <= radius ||
    dist(x, y, w - radius, h - radius) <= radius;
  if (!inside) return [0, 0, 0, 0];
  const t = (x + y) / (w + h);
  const base = mix([47, 208, 255], [26, 109, 255], t);
  // Simple D mark
  const cx = w * 0.52;
  const cy = h * 0.5;
  const outer = dist(x, y, cx, cy);
  if (x > w * 0.34 && x < w * 0.7 && y > h * 0.28 && y < h * 0.72) {
    if (x < w * 0.44 || outer > 46 && outer < 62) return [6, 32, 51, 255];
  }
  return base;
}

function paintTemplate(x, y, w, h) {
  const t = y / h;
  return mix([18, 40, 72], [20, 70, 90], t);
}

const path = require('path');
const root = path.join(__dirname, '..');
writePng(path.join(root, 'games/star-catcher/art/hero.png'), 1600, 900, paintHero);
writePng(path.join(root, 'games/star-catcher/art/thumbnail.png'), 256, 256, paintThumb);
writePng(path.join(root, 'assets/games/star-catcher/hero.png'), 1600, 900, paintHero);
writePng(path.join(root, 'assets/games/star-catcher/thumbnail.png'), 256, 256, paintThumb);
writePng(path.join(root, 'assets/icon.png'), 256, 256, paintIcon);
writePng(path.join(root, 'game-template/art/hero.png'), 1600, 900, paintTemplate);
writePng(path.join(root, 'game-template/art/thumbnail.png'), 256, 256, paintTemplate);
console.log('Wrote launcher and game art');
