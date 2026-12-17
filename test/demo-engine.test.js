import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { DemoEngine } from '../src/demo/engine.js';
import { SAMPLE_ELECTION_TEXT, PREFILLED, SHEET_CODES, DEMO_PINS } from '../src/demo/sample.js';
import { encodeResult, decodeResult, verifyResult } from '../src/result.js';
import { openStore } from '../src/store.js';
import { parseConfig } from '../src/config.js';
import { BoothService } from '../src/booth-service.js';
import { addResult, finalResults, normalizeSessionCode, expectedKey } from '../src/counting-logic.js';

describe('demo engine', () => {
  it('the sample election parses and its prefilled booths add up', () => {
    const config = parseConfig(SAMPLE_ELECTION_TEXT);
    expect(config.booths).toBe(4);
    expect(config.posts.map((p) => p.candidates.length)).toEqual([3, 3, 2, 3]);
    for (const code of ['K7P-3QX', 'M4T-9RW', 'H2D-8LV']) expect(normalizeSessionCode(code)).toBe(code);
    expect(Object.keys(PREFILLED)).toEqual(['2', '3', '4']);
    for (const { ballotsCast, counts } of Object.values(PREFILLED)) {
      expect(ballotsCast).toBeGreaterThanOrEqual(70);
      expect(ballotsCast).toBeLessThanOrEqual(80);
      for (const p of config.posts) {
        expect(Object.keys(counts[p.id])).toEqual(p.candidates.map((c) => c.id));
        expect(Object.values(counts[p.id]).reduce((a, b) => a + b, 0)).toBe(ballotsCast);
      }
    }
    expect(expectedKey(2, 1, 'k7p3qx')).toBe('2-1-K7P-3QX');
  });

  it('start() wipes a left-over demo', async () => {
    const old = await openStore('evm-demo');
    await old.put('leftover', 1);
    old.close();
    const e = await DemoEngine.start();
    expect(await e.store.get('leftover')).toBeUndefined();
    const booth = await e.store.get('booth');
    expect(booth.phase).toBe('sealed');
    expect(booth.ballotsCast).toBe(0);
    expect(e.sheetCodes[1]).toBe(booth.sessionCode);
    expect(normalizeSessionCode(e.sheetCodes[1])).toBe(e.sheetCodes[1]);
    await e.leave();
  });

  it('voters, close and counting give final totals with booth 1 included', async () => {
    const e = await DemoEngine.start();
    await e.addVoters(3);
    const result = await e.closeBooth();
    expect(result.ballotsCast).toBe(3);
    await e.prepareCounting({ fresh: true });
    const tally = await e.store.get('tally');
    expect(await e.store.get('counting-config')).toBe(SAMPLE_ELECTION_TEXT);
    const expected = await e.store.get('expected-sessions');
    expect(Object.keys(expected).sort()).toEqual([1, 2, 3, 4].map((b) => `${b}-1-${e.sheetCodes[b]}`).sort());
    const out = addResult(tally, e.config, result, { expectedSessionCode: e.sheetCodes[1] });
    expect(out.outcome).toBe('added');
    const fin = finalResults(out.tally, e.config);
    expect(fin.complete).toBe(true);
    const sum = Object.values(PREFILLED).reduce((s, b) => s + b.ballotsCast, 0);
    expect(fin.ballotsTotal).toBe(3 + sum);
    await e.leave();
  });

  it('engine actions see ballots cast by another BoothService on the same store', async () => {
    const e = await DemoEngine.start();
    const other = await BoothService.open(e.store);
    expect(await other.unlock(DEMO_PINS.unlock)).toBe(true);
    await other.cast(Object.fromEntries(e.config.posts.map((p) => [p.id, p.candidates[0].id])));
    await e.addVoters(2);
    const result = await e.closeBooth();
    expect(result.ballotsCast).toBe(3);
    await e.leave();
  });

  it('the cheat works after another BoothService closed the booth (engine re-reads the store)', async () => {
    const e = await DemoEngine.start();
    const other = await BoothService.open(e.store);
    expect(await other.close(DEMO_PINS.close)).toBe(true);
    const cheat = await e.cheat();
    expect(cheat.ballotsCast).toBe(10);
    await e.leave();
  });

  it('prepareCounting({ fresh: false }) keeps an existing tally, fresh replaces it', async () => {
    const e = await DemoEngine.start();
    await e.store.put('tally', { configId: e.id, booths: 4, entries: [], lostUnits: [], marker: 1 });
    await e.prepareCounting({ fresh: false });
    expect((await e.store.get('tally')).marker).toBe(1);
    await e.prepareCounting({ fresh: true });
    const t = await e.store.get('tally');
    expect(t.marker).toBeUndefined();
    expect(t.entries).toHaveLength(3);
    await e.leave();
  });

  it('the cheat gets a new session code and is flagged as a possible reset on a fresh count', async () => {
    const e = await DemoEngine.start();
    await e.addVoters(3);
    await e.closeBooth();
    await e.prepareCounting({ fresh: true });
    const code1 = e.sheetCodes[1];
    const cheat = await e.cheat();
    expect(cheat.sessionCode).not.toBe(code1);
    expect(cheat.ballotsCast).toBe(10);
    expect(e.sheetCodes[1]).toBe(code1);
    await e.prepareCounting({ fresh: true });
    const tally = await e.store.get('tally');
    const out = addResult(tally, e.config, cheat, { expectedSessionCode: e.sheetCodes[1] });
    expect(out.outcome).toBe('flagged');
    expect(out.reason).toBe('session-mismatch');
    await e.leave();
  });

  it('prefilled booths are real results that survive the QR path with a valid checksum', async () => {
    const e = await DemoEngine.start();
    for (const booth of [2, 3, 4]) {
      const r = await e.prefilledResult(booth);
      expect(typeof r.checksum).toBe('string');
      expect(await verifyResult(r)).toBe(true);
      const back = await decodeResult(encodeResult(r));
      expect(back).toEqual(r);
      expect(back.sessionCode).toBe(SHEET_CODES[booth]);
    }
    await e.prepareCounting({ fresh: true });
    expect((await e.store.get('tally')).entries).toHaveLength(3);
    await e.leave();
  });

  it('never touches the real database', async () => {
    const real = await openStore('evm');
    await real.put('role', 'booth');
    const e = await DemoEngine.start();
    await e.addVoters(2);
    await e.closeBooth();
    await e.prepareCounting({ fresh: true });
    await e.cheat();
    await e.leave();
    expect(await real.get('role')).toBe('booth');
    expect(await real.get('booth')).toBeUndefined();
    expect(await real.get('tally')).toBeUndefined();
    expect(await real.get('pin-guard')).toBeUndefined();
    real.close();
    expect(DEMO_PINS.unlock).not.toBe(DEMO_PINS.close);
    expect(SHEET_CODES[2]).toBe('K7P-3QX');
  });
});
