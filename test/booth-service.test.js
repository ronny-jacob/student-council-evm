import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { openStore } from '../src/store.js';
import { BoothService, PinLockedError } from '../src/booth-service.js';
import { parseConfig } from '../src/config.js';

const config = parseConfig(readFileSync(new URL('../fixtures/sample-election.json', import.meta.url), 'utf8'));
const sel = { pres: 'pres1', vp: 'vp2', gensec: 'gensec3', treas: 'treas1' };
const KEYS = ['phase', 'config', 'configId', 'booth', 'unit', 'sessionCode', 'counts', 'ballotsCast', 'pins'].sort();

async function fresh(opts) {
  const store = await openStore('t-' + Math.random());
  const svc = await BoothService.open(store, opts);
  const { recoveryCode } = await svc.setup(config, { unlockPin: '1234', closePin: '9876' });
  return { store, svc, recoveryCode };
}
async function castOne(svc) {
  expect(await svc.unlock('1234')).toBe(true);
  await svc.cast(sel);
}

describe('BoothService', () => {
  it('setup returns recovery code and stores no secrets in clear', async () => {
    const { store, recoveryCode } = await fresh();
    expect(recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const json = JSON.stringify(await store.get('booth'));
    for (const s of ['1234', '9876', recoveryCode]) expect(json).not.toContain(s);
  });

  it('setup rejects bad PINs', async () => {
    const svc = await BoothService.open(await openStore('t-' + Math.random()));
    await expect(svc.setup(config, { unlockPin: '1234', closePin: '1234' })).rejects.toThrow('bad-pins');
    await expect(svc.setup(config, { unlockPin: '12', closePin: '9876' })).rejects.toThrow('bad-pins');
  });

  it('cast without unlock rejects', async () => {
    const { svc } = await fresh();
    await expect(svc.cast(sel)).rejects.toThrow('no-ballot');
  });

  it('double cast after one unlock records one ballot', async () => {
    const { svc } = await fresh();
    await svc.unlock('1234');
    const r = await Promise.allSettled([svc.cast(sel), svc.cast(sel)]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(svc.state.ballotsCast).toBe(1);
  });

  it('reopen after unlock leaves ballot closed', async () => {
    const { store, svc } = await fresh();
    await svc.unlock('1234');
    const again = await BoothService.open(store);
    expect(again.ballotOpen).toBe(false);
    expect(again.state.ballotsCast).toBe(0);
  });

  it('persists across reopen, with only BoothState keys', async () => {
    const { store, svc } = await fresh();
    for (let i = 0; i < 3; i++) await castOne(svc);
    const code = await svc.seal('9876', { booth: 1, unit: 1 });
    expect(code).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
    for (let i = 0; i < 2; i++) await castOne(svc);
    const again = await BoothService.open(store);
    expect(again.state.ballotsCast).toBe(2);
    expect(again.state.sessionCode).toBe(code);
    expect(again.state.phase).toBe('sealed');
    expect(Object.keys(await store.get('booth')).sort()).toEqual(KEYS);
    expect(again.integrityError).toBe(false);
  });

  it('resetMock after sealing does not change counts', async () => {
    const { svc } = await fresh();
    await svc.seal('9876', { booth: 1, unit: 1 });
    await castOne(svc);
    let ok;
    try { ok = await svc.resetMock('9876'); } catch { ok = false; }
    expect(ok).toBe(false);
    expect(svc.state.ballotsCast).toBe(1);
  });

  it('locks out after 5 wrong PINs and recovers after 30s', async () => {
    let t = 1000;
    const { svc } = await fresh({ now: () => t });
    for (let i = 0; i < 5; i++) expect(await svc.unlock('0000')).toBe(false);
    await expect(svc.unlock('1234')).rejects.toBeInstanceOf(PinLockedError);
    await expect(svc.close('9876')).rejects.toBeInstanceOf(PinLockedError);
    t += 30_001;
    expect(await svc.unlock('1234')).toBe(true);
  });

  it('close discards open ballot and blocks later casts', async () => {
    const { svc } = await fresh();
    await svc.seal('9876', { booth: 1, unit: 1 });
    await castOne(svc);
    await svc.unlock('1234');
    expect(await svc.close('9876')).toBe(true);
    expect(svc.state.phase).toBe('closed');
    expect(svc.ballotOpen).toBe(false);
    expect(svc.state.ballotsCast).toBe(1);
    await expect(svc.cast(sel)).rejects.toThrow('no-ballot');
    expect(await svc.unlock('1234')).toBe(false);
  });

  it('close accepts recovery code, rejects wrong PIN', async () => {
    const a = await fresh();
    await a.svc.seal('9876', { booth: 1, unit: 1 });
    expect(await a.svc.close('0000')).toBe(false);
    expect(await a.svc.close(a.recoveryCode.replace('-', '').toLowerCase())).toBe(true);
    expect(a.svc.state.phase).toBe('closed');
  });

  it('changeUnlockPin', async () => {
    const { svc } = await fresh();
    await castOne(svc);
    expect(await svc.changeUnlockPin('9876', '9876')).toBe(false);
    expect(await svc.changeUnlockPin('9876', '5555')).toBe(true);
    expect(await svc.unlock('1234')).toBe(false);
    expect(await svc.unlock('5555')).toBe(true);
    expect(svc.state.ballotsCast).toBe(1);
  });

  it('flags integrityError after hand-editing counts', async () => {
    const { store } = await fresh();
    const s = await store.get('booth');
    s.counts.pres.pres1 += 1;
    await store.put('booth', s);
    expect((await BoothService.open(store)).integrityError).toBe(true);
  });

  it('close refuses when stored record is inconsistent', async () => {
    const { store, svc } = await fresh();
    await svc.seal('9876', { booth: 1, unit: 1 });
    await castOne(svc);
    await svc.unlock('1234');
    const s = await store.get('booth');
    s.counts.pres.pres1 += 1;
    await store.put('booth', s);
    await expect(svc.close('9876')).rejects.toThrow('integrity');
    expect(svc.integrityError).toBe(true);
    expect(svc.ballotOpen).toBe(false);
    expect((await store.get('booth')).phase).toBe('sealed');
  });

  it('parallel wrong guesses cannot bypass lockout', async () => {
    const { svc } = await fresh();
    const wrong = await Promise.allSettled(Array.from({ length: 6 }, () => svc.unlock('0000')));
    expect(wrong.slice(5)[0].status).toBe('rejected');
    await expect(svc.unlock('1234')).rejects.toBeInstanceOf(PinLockedError);
    expect(svc.ballotOpen).toBe(false);
  });

  it('parallel burst with correct PIN last is locked out', async () => {
    const { svc } = await fresh();
    const pins = [...Array.from({ length: 10 }, (_, i) => String(1000 + i * 7)), '1234'];
    const r = await Promise.allSettled(pins.map((p) => svc.unlock(p)));
    expect(r.filter((x) => x.status === 'fulfilled' && x.value === true)).toHaveLength(0);
    expect(r[10].reason).toBeInstanceOf(PinLockedError);
    expect(svc.ballotOpen).toBe(false);
  });

  it('recovery code works for seal and changeUnlockPin', async () => {
    const { svc, recoveryCode } = await fresh();
    expect(await svc.changeUnlockPin(recoveryCode, '5555')).toBe(true);
    expect(await svc.unlock('5555')).toBe(true);
    expect(await svc.seal(recoveryCode, { booth: 1, unit: 1 })).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  });

  it('verifyClose accepts close PIN and recovery code, changes nothing', async () => {
    const { svc, recoveryCode } = await fresh();
    const before = JSON.stringify(svc.state);
    expect(await svc.verifyClose('9876')).toBe(true);
    expect(await svc.verifyClose(recoveryCode)).toBe(true);
    expect(await svc.verifyClose('1234')).toBe(false);
    expect(JSON.stringify(svc.state)).toBe(before);
  });

  it('verifyClose wrong PINs count toward the lockout', async () => {
    const { svc } = await fresh();
    for (let i = 0; i < 5; i++) expect(await svc.verifyClose('0000')).toBe(false);
    await expect(svc.verifyClose('9876')).rejects.toBeInstanceOf(PinLockedError);
    await expect(svc.unlock('1234')).rejects.toBeInstanceOf(PinLockedError);
  });
});
