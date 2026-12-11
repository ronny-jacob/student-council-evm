import { describe, it, expect } from 'vitest';
import QRCode from 'qrcode';
import { decodeQr } from '../src/qr.js';
import { encodeResult } from '../src/result.js';

function toImage(text) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const px = 4, quiet = 4, n = modules.size + quiet * 2, width = n * px;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const r = Math.floor(y / px) - quiet, c = Math.floor(x / px) - quiet;
    if (r >= 0 && c >= 0 && r < modules.size && c < modules.size && modules.get(r, c)) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
  }
  return { data, width, height: width };
}

describe('qr', () => {
  it('decodes a full result', () => {
    const counts = {};
    for (const p of ['pres', 'vp', 'gensec', 'treas']) {
      counts[p] = { [p + '1']: 120, [p + '2']: 85, [p + '3']: 33 };
    }
    const text = encodeResult({ v: 1, configId: 'a'.repeat(64), booth: 2, unit: 1, sessionCode: 'ABC123', ballotsCast: 238, counts, checksum: 'ABCDEF0123' });
    expect(decodeQr(toImage(text))).toBe(text);
  });
  it('returns null when there is no code', () => {
    expect(decodeQr({ data: new Uint8ClampedArray(40 * 40 * 4).fill(255), width: 40, height: 40 })).toBeNull();
  });
});
