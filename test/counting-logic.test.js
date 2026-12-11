import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseConfig } from '../src/config.js';
import {
  newTally, addResult, resolveFlag, finalResults, CountError,
} from '../src/counting-logic.js';

const config = parseConfig(readFileSync('fixtures/sample-election.json', 'utf8'));
const CID = 'cfg1';
const SESSION = 'K7P-42Q';

function mk(booth, unit = 1, votes = [5, 3, 2], opts = {}) {
  const counts = {};
  for (const p of config.posts) {
    counts[p.id] = {};
    p.candidates.forEach((c, i) => { counts[p.id][c.id] = votes[i]; });
  }
  const ballotsCast = votes.reduce((a, b) => a + b, 0);
  return { v: 1, configId: CID, booth, unit, sessionCode: SESSION, ballotsCast, counts, checksum: 'X', ...opts };
}
const add = (t, r, o = {}) => addResult(t, config, r, { expectedSessionCode: SESSION, ...o });

describe('counting logic', () => {
  it('combines 4 booths into complete results', () => {
    let t = newTally(config, CID);
    for (let b = 1; b <= 4; b++) {
      const r = add(t, mk(b));
      expect(r.outcome).toBe('added');
      t = r.tally;
    }
    const f = finalResults(t, config);
    expect(f.complete).toBe(true);
    expect(f.ballotsTotal).toBe(40);
    const pres = f.posts[0];
    expect(pres.rows[0]).toMatchObject({ candidateId: 'pres1', votes: 20 });
    expect(pres.winners).toEqual(['pres1']);
    expect(pres.tie).toBe(false);
  });

  it('does not mutate input tally', () => {
    const t = newTally(config, CID);
    const snap = structuredClone(t);
    add(t, mk(1));
    expect(t).toEqual(snap);
  });

  it('wrong configId throws wrong-election', () => {
    const t = newTally(config, CID);
    expect(() => add(t, mk(1, 1, [5, 3, 2], { configId: 'other' }))).toThrow(CountError);
    try { add(t, mk(1, 1, [5, 3, 2], { configId: 'other' })); } catch (e) { expect(e.code).toBe('wrong-election'); }
  });

  it('duplicate booth/unit throws duplicate', () => {
    const t = add(newTally(config, CID), mk(1)).tally;
    try { add(t, mk(1)); throw new Error('no'); } catch (e) { expect(e.code).toBe('duplicate'); }
  });

  it('bad counts throw bad-counts', () => {
    const t = newTally(config, CID);
    const code = (r) => { try { add(t, r); } catch (e) { return e.code; } return null; };
    const sumOff = mk(1); sumOff.counts.pres.pres1 += 1;
    expect(code(sumOff)).toBe('bad-counts');
    const extraCand = mk(1); extraCand.counts.pres.zzz = 0;
    expect(code(extraCand)).toBe('bad-counts');
    const missingPost = mk(1); delete missingPost.counts.vp;
    expect(code(missingPost)).toBe('bad-counts');
    expect(code(mk(5))).toBe('bad-counts');
    expect(code(mk(0))).toBe('bad-counts');
    expect(code(mk(1, 0))).toBe('bad-counts');
    expect(code(mk(1, 1, [5, 3, 2], { ballotsCast: -1 }))).toBe('bad-counts');
  });

  it('extra unit needs confirmation, then sums both', () => {
    let t = add(newTally(config, CID), mk(2, 1)).tally;
    const r = add(t, mk(2, 2));
    expect(r.outcome).toBe('needs-confirmation');
    expect(r.tally.entries.length).toBe(1);
    const r2 = add(t, mk(2, 2), { confirmExtraUnit: true });
    expect(r2.outcome).toBe('added');
    expect(finalResults(r2.tally, config).ballotsTotal).toBe(20);
  });

  it('session mismatch flags; resolveFlag accept/reject', () => {
    let t = newTally(config, CID);
    for (const b of [1, 2, 3]) t = add(t, mk(b)).tally;
    const r = add(t, mk(4, 1, [5, 3, 2], { sessionCode: 'ABC-DEF' }));
    expect(r.outcome).toBe('flagged');
    t = r.tally;
    let f = finalResults(t, config);
    expect(f.complete).toBe(false);
    expect(f.ballotsTotal).toBe(30);
    const acc = resolveFlag(t, 4, 1, true);
    expect(finalResults(acc, config).complete).toBe(true);
    expect(finalResults(acc, config).ballotsTotal).toBe(40);
    const rej = resolveFlag(t, 4, 1, false);
    expect(rej.entries.length).toBe(3);
    expect(finalResults(rej, config).complete).toBe(false);
    expect(resolveFlag(acc, 4, 1, false)).toEqual(acc);
    expect(resolveFlag(t, 9, 1, true)).toEqual(t);
  });

  it('session comparison ignores case and dashes', () => {
    const r = add(newTally(config, CID), mk(1, 1, [5, 3, 2], { sessionCode: 'k7p42q' }));
    expect(r.outcome).toBe('added');
  });

  it('ties and all-zero posts', () => {
    let t = newTally(config, CID);
    t = add(t, mk(1, 1, [40, 40, 10])).tally;
    let f = finalResults(t, config);
    expect(f.posts[0].tie).toBe(true);
    expect(f.posts[0].winners).toEqual(['pres1', 'pres2']);
    t = add(newTally(config, CID), mk(1, 1, [0, 0, 0])).tally;
    f = finalResults(t, config);
    expect(f.posts[0].tie).toBe(true);
    expect(f.posts[0].winners).toEqual(['pres1', 'pres2', 'pres3']);
  });

  it('sorts rows by votes desc, config order on ties', () => {
    const t = add(newTally(config, CID), mk(1, 1, [1, 5, 5])).tally;
    const rows = finalResults(t, config).posts[0].rows;
    expect(rows.map((r) => r.candidateId)).toEqual(['pres2', 'pres3', 'pres1']);
  });
});
