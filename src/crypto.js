export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomCode(groups) {
  const chars = [];
  for (const size of groups) {
    const bytes = new Uint8Array(size);
    globalThis.crypto.getRandomValues(bytes);
    for (const b of bytes) chars.push(CODE_ALPHABET[b % CODE_ALPHABET.length]);
  }
  let out = '';
  let i = 0;
  groups.forEach((size, gi) => {
    if (gi > 0) out += '-';
    out += chars.slice(i, i + size).join('');
    i += size;
  });
  return out;
}

export function randomSalt() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hashPin(pin, salt) {
  return sha256Hex(salt + ':' + pin);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) sorted[key] = sortKeys(value[key]);
    return sorted;
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(sortKeys(value));
}
