import { describe, it, expect } from 'vitest';
import { sha256Hex, randomCode, randomSalt, hashPin, canonicalJson, CODE_ALPHABET } from '../src/crypto.js';

describe('crypto', () => {
  it('sha256Hex matches the known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('randomCode has the requested groups from the safe alphabet', () => {
    const code = randomCode([3, 3]);
    expect(code).toMatch(/^[23456789A-HJ-NP-Z]{3}-[23456789A-HJ-NP-Z]{3}$/);
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(new Set(Array.from({ length: 50 }, () => randomCode([3, 3]))).size).toBeGreaterThan(45);
  });
  it('randomSalt is 32 hex chars', () => expect(randomSalt()).toMatch(/^[0-9a-f]{32}$/));
  it('hashPin depends on salt and pin', async () => {
    expect(await hashPin('1234', 'a')).not.toBe(await hashPin('1234', 'b'));
    expect(await hashPin('1234', 'a')).toBe(await sha256Hex('a:1234'));
  });
  it('canonicalJson sorts keys recursively', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, 1], c: 0 } })).toBe('{"a":{"c":0,"d":[2,1]},"b":1}');
  });
});
