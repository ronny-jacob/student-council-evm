import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseConfig } from '../src/config.js';
import {
  BallotError, emptyCounts, applyBallot, resetMock, seal, closePoll, isConsistent,
} from '../src/booth-logic.js';

const config = parseConfig(readFileSync(new URL('../fixtures/sample-election.json', import.meta.url), 'utf8'));
const pins = { salt: 's', unlockHash: 'u', closeHash: 'c', recoveryHash: 'r' };
const mk = (phase = 'mock') => ({
  phase, config, configId: 'cid', booth: null, unit: null, sessionCode: null,
  counts: emptyCounts(config), ballotsCast: 0, pins,
});
const sel = { pres: 'pres1', vp: 'vp2', gensec: 'gensec3', treas: 'treas1' };
const codeOf = (fn) => { try { fn(); } catch (e) { return e instanceof BallotError ? e.code : 'other'; } return null; };

describe('booth-logic', () => {
  it('emptyCounts zeroes every candidate', () => {
    const c = emptyCounts(config);
    expect(Object.keys(c)).toEqual(config.posts.map((p) => p.id));
    expect(c.pres.pres1).toBe(0);
  });

  it('applyBallot counts and does not mutate', () => {
    const s = mk();
    const before = structuredClone(s);
    const n = applyBallot(s, sel);
    expect(n.counts.pres.pres1).toBe(1);
    expect(n.counts.vp.vp2).toBe(1);
    expect(n.ballotsCast).toBe(1);
    expect(isConsistent(n)).toBe(true);
    expect(s).toEqual(before);
    expect(n.pins).toEqual(pins);
  });

  it('applyBallot rejects bad input', () => {
    expect(codeOf(() => applyBallot(mk(), { pres: 'pres1', vp: 'vp2', gensec: 'gensec3' }))).toBe('incomplete');
    expect(codeOf(() => applyBallot(mk(), { ...sel, extra: 'x' }))).toBe('incomplete');
    expect(codeOf(() => applyBallot(mk(), { ...sel, pres: 'vp1' }))).toBe('unknown-candidate');
    expect(codeOf(() => applyBallot(mk('closed'), sel))).toBe('wrong-phase');
  });

  it('seal after mock ballots', () => {
    let s = mk();
    s = applyBallot(applyBallot(s, sel), sel);
    const r = seal(s, { booth: 2, unit: 1, sessionCode: 'ABC' });
    expect(r.phase).toBe('sealed');
    expect(r.ballotsCast).toBe(0);
    expect(Object.values(r.counts).every((p) => Object.values(p).every((v) => v === 0))).toBe(true);
    expect([r.booth, r.unit, r.sessionCode]).toEqual([2, 1, 'ABC']);
    expect(s.phase).toBe('mock');
  });

  it('seal validation and phase', () => {
    expect(codeOf(() => seal(mk(), { booth: 5, unit: 1, sessionCode: 'x' }))).toBe('bad-booth');
    expect(codeOf(() => seal(mk(), { booth: 0, unit: 1, sessionCode: 'x' }))).toBe('bad-booth');
    expect(codeOf(() => seal(mk(), { booth: 1, unit: 0, sessionCode: 'x' }))).toBe('bad-booth');
    expect(codeOf(() => seal(mk(), { booth: 1, unit: 1.5, sessionCode: 'x' }))).toBe('bad-booth');
    expect(codeOf(() => seal(mk('sealed'), { booth: 1, unit: 1, sessionCode: 'x' }))).toBe('wrong-phase');
  });

  it('resetMock', () => {
    const s = applyBallot(mk(), sel);
    const r = resetMock(s);
    expect(r.ballotsCast).toBe(0);
    expect(r.counts.pres.pres1).toBe(0);
    expect(codeOf(() => resetMock(mk('sealed')))).toBe('wrong-phase');
  });

  it('closePoll', () => {
    expect(closePoll(mk('sealed')).phase).toBe('closed');
    expect(codeOf(() => closePoll(mk()))).toBe('wrong-phase');
  });

  it('sealed phase accepts ballots', () => {
    expect(applyBallot(mk('sealed'), sel).ballotsCast).toBe(1);
  });

  it('isConsistent detects corruption', () => {
    const n = applyBallot(mk(), sel);
    const bad = structuredClone(n); bad.counts.vp.vp1 += 1;
    expect(isConsistent(bad)).toBe(false);
    const neg = structuredClone(mk()); neg.counts.vp.vp1 = -1; neg.counts.vp.vp2 = 1;
    expect(isConsistent(neg)).toBe(false);
    const frac = structuredClone(mk()); frac.counts.vp.vp1 = 0.5;
    expect(isConsistent(frac)).toBe(false);
    const missingPost = structuredClone(mk()); delete missingPost.counts.vp;
    expect(isConsistent(missingPost)).toBe(false);
    const extraPost = structuredClone(mk()); extraPost.counts.zzz = {};
    expect(isConsistent(extraPost)).toBe(false);
    const missingCand = structuredClone(mk()); delete missingCand.counts.vp.vp1;
    expect(isConsistent(missingCand)).toBe(false);
    const extraCand = structuredClone(mk()); extraCand.counts.vp.zzz = 0;
    expect(isConsistent(extraCand)).toBe(false);
    expect(isConsistent(mk())).toBe(true);
  });
});
