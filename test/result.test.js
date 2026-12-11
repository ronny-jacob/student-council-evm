import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseConfig, configId } from '../src/config.js';
import { emptyCounts, applyBallot, seal, closePoll } from '../src/booth-logic.js';
import { buildResult, encodeResult, decodeResult, verifyResult, computeChecksum, ResultError } from '../src/result.js';

const config = parseConfig(readFileSync(new URL('../fixtures/sample-election.json', import.meta.url), 'utf8'));

async function sealedState() {
  const mock = {
    phase: 'mock', config, configId: await configId(config), booth: null, unit: null, sessionCode: null,
    counts: emptyCounts(config), ballotsCast: 0,
    pins: { salt: 's', unlockHash: 'u', closeHash: 'c', recoveryHash: 'r' },
  };
  return seal(mock, { booth: 2, unit: 1, sessionCode: 'ABC123' });
}
async function closedState() {
  let s = await sealedState();
  const sel = { pres: 'pres1', vp: 'vp2', gensec: 'gensec1', treas: 'treas3' };
  for (let i = 0; i < 3; i++) s = applyBallot(s, sel);
  return closePoll(s);
}
const rejectsWith = async (p, code) => {
  const err = await p.then(() => null, (e) => e);
  expect(err).toBeInstanceOf(ResultError);
  expect(err.code).toBe(code);
};

describe('result', () => {
  it('round-trips and holds only the listed fields', async () => {
    const r = await buildResult(await closedState());
    expect(Object.keys(r).sort()).toEqual(['ballotsCast', 'booth', 'checksum', 'configId', 'counts', 'sessionCode', 'unit', 'v']);
    expect(r.ballotsCast).toBe(3);
    expect(await decodeResult(encodeResult(r))).toEqual(r);
    expect(await verifyResult(r)).toBe(true);
    const { checksum, ...rest } = r;
    expect(checksum).toBe(await computeChecksum(rest));
    expect(checksum).toMatch(/^[0-9A-F]{10}$/);
  });
  it('rejects a tampered count with checksum', async () => {
    const text = encodeResult(await buildResult(await closedState()));
    const bad = text.replace('"pres1":3', '"pres1":2');
    expect(bad).not.toBe(text);
    await rejectsWith(decodeResult(bad), 'checksum');
  });
  it('rejects bad format', async () => {
    await rejectsWith(decodeResult('hello'), 'format');
    await rejectsWith(decodeResult('EVM1:{nope'), 'format');
    const r = await buildResult(await closedState());
    await rejectsWith(decodeResult(encodeResult({ ...r, ballotsCast: -1 })), 'format');
    await rejectsWith(decodeResult(encodeResult({ ...r, v: 2 })), 'format');
    await rejectsWith(decodeResult(encodeResult({ ...r, counts: { pres: { a: 1.5 } } })), 'format');
  });
  it('rejects unknown fields and prototype keys even with a valid checksum', async () => {
    const { checksum, ...body } = await buildResult(await closedState());
    const sign = async (b) => ({ ...b, checksum: await computeChecksum(b) });
    await rejectsWith(decodeResult(encodeResult(await sign({ ...body, x: 1 }))), 'format');
    // canonicalJson drops __proto__, so splice the key into the text by hand; the checksum still matches.
    const good = encodeResult(await buildResult(await closedState()));
    const inPost = good.replace('"pres1":3', '"__proto__":1,"pres1":3');
    expect(inPost).not.toBe(good);
    await rejectsWith(decodeResult(inPost), 'format');
    const inCounts = good.replace('"counts":{', '"counts":{"__proto__":{"a":1},');
    expect(inCounts).not.toBe(good);
    await rejectsWith(decodeResult(inCounts), 'format');
  });
  it('rejects a sealed state with not-closed', async () => {
    await rejectsWith(buildResult(await sealedState()), 'not-closed');
  });
});
