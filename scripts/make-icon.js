// Generates public/icon-512.png with Node built-ins only (zlib + hand-written PNG chunks).
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const N = 512;
const BG = [17, 17, 17];
const FG = [255, 255, 255];
const px = Buffer.alloc(N * N * 3);
for (let i = 0; i < N * N; i++) BG.forEach((v, k) => (px[i * 3 + k] = v));

function rect(x0, y0, x1, y1, c) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) c.forEach((v, k) => (px[(y * N + x) * 3 + k] = v));
}
function line(x0, y0, x1, y1, r, c) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let s = 0; s <= steps; s++) {
    const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
    const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
    rect(cx - r, cy - r, cx + r, cy + r, c);
  }
}

// Ballot box (safe area for maskable icons: stay inside the central ~80%).
rect(131, 230, 381, 400, FG);          // box body
rect(181, 258, 331, 274, BG);          // slot
rect(131, 230, 381, 246, FG);          // lid line
// Check mark above the box.
line(196, 150, 232, 190, 9, FG);
line(232, 190, 316, 100, 9, FG);

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const raw = Buffer.alloc((N * 3 + 1) * N);
for (let y = 0; y < N; y++) px.copy(raw, y * (N * 3 + 1) + 1, y * N * 3, (y + 1) * N * 3);

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(new URL('../public/icon-512.png', import.meta.url), png);
