import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseConfig } from '../src/config.js';
import {
  newTally, addResult, resolveFlag, finalResults, markUnitLost, normalizeSessionCode, CountError, declareFinal,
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

  it('duplicate booth/unit/session throws duplicate (session compared normalised)', () => {
    const t = add(newTally(config, CID), mk(1)).tally;
    try { add(t, mk(1)); throw new Error('no'); } catch (e) { expect(e.code).toBe('duplicate'); }
    try { add(t, mk(1, 1, [5, 3, 2], { sessionCode: 'k7p42q' })); throw new Error('no'); } catch (e) { expect(e.code).toBe('duplicate'); }
  });

  it('same booth+unit with a different session code is flagged as a unit clash', () => {
    let t = add(newTally(config, CID), mk(2, 1)).tally;
    const r = add(t, mk(2, 1, [1, 1, 1], { sessionCode: 'M3N-55R' }), { expectedSessionCode: 'M3N-55R' });
    expect(r.outcome).toBe('flagged');
    expect(r.reason).toBe('unit-clash');
    expect(r.tally.entries).toHaveLength(2);
    const clash = r.tally.entries[1];
    expect(clash).toMatchObject({ booth: 2, unit: 1, sessionCode: 'M3N-55R', status: 'flagged', flag: 'unit-clash' });
    expect(r.tally.entries[0].status).toBe('counted');
    t = r.tally;
    expect(finalResults(t, config).ballotsTotal).toBe(10);
    const acc = resolveFlag(t, 2, 1, 'M3N-55R', true);
    expect(acc.entries.map((e) => e.status)).toEqual(['counted', 'counted']);
    expect(finalResults(acc, config).ballotsTotal).toBe(13);
    const rej = resolveFlag(t, 2, 1, 'M3N-55R', false);
    expect(rej.entries).toHaveLength(1);
    expect(rej.entries[0].sessionCode).toBe(SESSION);
  });

  it('session mismatch flag is marked session-mismatch', () => {
    const r = add(newTally(config, CID), mk(1, 1, [5, 3, 2], { sessionCode: 'ABC-DEF' }));
    expect(r.reason).toBe('session-mismatch');
    expect(r.tally.entries[0].flag).toBe('session-mismatch');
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
    const acc = resolveFlag(t, 4, 1, 'ABC-DEF', true);
    expect(finalResults(acc, config).complete).toBe(true);
    expect(finalResults(acc, config).ballotsTotal).toBe(40);
    const rej = resolveFlag(t, 4, 1, 'abcdef', false);
    expect(rej.entries.length).toBe(3);
    expect(finalResults(rej, config).complete).toBe(false);
    expect(resolveFlag(acc, 4, 1, 'ABC-DEF', false)).toEqual(acc);
    expect(resolveFlag(t, 9, 1, 'ABC-DEF', true)).toEqual(t);
    expect(resolveFlag(t, 4, 1, 'ZZZ-ZZZ', true)).toEqual(t);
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

  it('normalizeSessionCode accepts lower case, spaces and missing dash', () => {
    expect(normalizeSessionCode('k7p42q')).toBe('K7P-42Q');
    expect(normalizeSessionCode(' k7p - 42q ')).toBe('K7P-42Q');
    expect(normalizeSessionCode('K7P-42Q')).toBe('K7P-42Q');
    expect(normalizeSessionCode('K7P42')).toBe(null);
    expect(normalizeSessionCode('K1P-42Q')).toBe(null); // 1 is not in the alphabet
    expect(normalizeSessionCode('')).toBe(null);
  });

  it('newTally starts with no lost units', () => {
    expect(newTally(config, CID).lostUnits).toEqual([]);
  });

  it('a gap in unit numbers is missing and blocks final', () => {
    let t = newTally(config, CID);
    for (const b of [1, 2, 3, 4]) t = add(t, mk(b)).tally;
    t = add(t, mk(2, 3), { confirmExtraUnit: true }).tally;
    const f = finalResults(t, config);
    expect(f.missingUnits).toEqual([{ booth: 2, unit: 2 }]);
    expect(f.complete).toBe(false);
  });

  it('a flagged unit with no counted entry is missing', () => {
    let t = newTally(config, CID);
    for (const b of [1, 2, 3]) t = add(t, mk(b)).tally;
    t = add(t, mk(4, 1, [5, 3, 2], { sessionCode: 'ABC-DEF' })).tally;
    expect(finalResults(t, config).missingUnits).toEqual([{ booth: 4, unit: 1 }]);
  });

  it('markUnitLost acknowledges a missing unit and allows final', () => {
    let t = newTally(config, CID);
    for (const b of [1, 2, 3, 4]) t = add(t, mk(b)).tally;
    t = add(t, mk(2, 3), { confirmExtraUnit: true }).tally;
    const snap = structuredClone(t);
    const lost = markUnitLost(t, 2, 2);
    expect(t).toEqual(snap);
    expect(lost.lostUnits).toEqual([{ booth: 2, unit: 2 }]);
    const f = finalResults(lost, config);
    expect(f.missingUnits).toEqual([]);
    expect(f.lostUnits).toEqual([{ booth: 2, unit: 2 }]);
    expect(f.complete).toBe(true);
    expect(markUnitLost(lost, 2, 2)).toEqual(lost);
  });

  it('markUnitLost refuses a counted unit and bad numbers', () => {
    const t = add(newTally(config, CID), mk(1)).tally;
    const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
    expect(code(() => markUnitLost(t, 1, 1))).toBe('not-missing');
    expect(code(() => markUnitLost(t, 9, 1))).toBe('bad-counts');
    expect(code(() => markUnitLost(t, 1, 0))).toBe('bad-counts');
  });

  it('adding a result for a lost unit clears the lost mark', () => {
    let t = newTally(config, CID);
    for (const b of [1, 2, 3, 4]) t = add(t, mk(b)).tally;
    t = add(t, mk(2, 3), { confirmExtraUnit: true }).tally;
    t = markUnitLost(t, 2, 2);
    t = add(t, mk(2, 2), { confirmExtraUnit: true }).tally;
    const f = finalResults(t, config);
    expect(f.lostUnits).toEqual([]);
    expect(f.complete).toBe(true);
  });

  it('tallies saved before lostUnits existed still work', () => {
    let t = add(newTally(config, CID), mk(1)).tally;
    delete t.lostUnits;
    expect(finalResults(t, config).lostUnits).toEqual([]);
    t = add(t, mk(2)).tally;
    expect(markUnitLost(t, 3, 1).lostUnits).toEqual([{ booth: 3, unit: 1 }]);
  });
});

describe('declaring the result final', () => {
  const four = () => {
    let t = newTally(config, CID);
    for (let b = 1; b <= 4; b++) t = add(t, mk(b)).tally;
    return t;
  };

  it('is complete but not final until the returning officer declares it', () => {
    const t = four();
    expect(finalResults(t, config)).toMatchObject({ complete: true, final: false });
    expect(finalResults(declareFinal(t, config), config)).toMatchObject({ complete: true, final: true });
  });

  it('cannot be declared while results are missing or flagged', () => {
    let t = newTally(config, CID);
    t = add(t, mk(1)).tally;
    expect(() => declareFinal(t, config)).toThrow(CountError);
    for (let b = 2; b <= 4; b++) t = add(t, mk(b)).tally;
    t = add(t, mk(4, 2, [1, 1, 1], { sessionCode: 'ZZZ-ZZZ' }), { confirmExtraUnit: true }).tally; // mismatch: flagged
    expect(() => declareFinal(t, config)).toThrow(CountError);
  });

  it('goes back to provisional when anything changes afterwards', () => {
    const d = declareFinal(four(), config);
    const spare = add(d, mk(4, 2, [1, 1, 1], { sessionCode: 'Q2W-E3R' }), { expectedSessionCode: 'Q2W-E3R', confirmExtraUnit: true }).tally;
    expect(finalResults(spare, config).final).toBe(false);
    expect(finalResults(markUnitLost(d, 2, 2), config).final).toBe(false);
    // resolving a flag clears a declaration (forced here: a flagged tally cannot normally be declared)
    const flagged = add(d, mk(3, 2, [1, 1, 1], { sessionCode: 'ZZZ-ZZZ' }), { confirmExtraUnit: true }).tally;
    expect(resolveFlag({ ...flagged, declared: true }, 3, 2, 'ZZZ-ZZZ', true).declared).toBeUndefined();
    expect(resolveFlag({ ...flagged, declared: true }, 3, 2, 'ZZZ-ZZZ', false).declared).toBeUndefined();
    // a result that only asks for confirmation changes nothing
    const asks = add(d, mk(1, 2, [1, 1, 1], { sessionCode: 'Q2W-E3R' }), { expectedSessionCode: 'Q2W-E3R' });
    expect(asks.outcome).toBe('needs-confirmation');
    expect(asks.tally).toBe(d);
  });
});
