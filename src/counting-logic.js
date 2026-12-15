export class CountError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CountError';
    this.code = code;
  }
}

const normalize = (s) => String(s).toUpperCase().replace(/[\s-]/g, '');
const SESSION_RE = /^[A-Z2-9]{3}-[A-Z2-9]{3}$/;

// Session codes may be typed in lower case, with spaces or without the dash.
// Returns the canonical "ABC-DEF" form, or null if it is not a valid session code.
export function normalizeSessionCode(input) {
  const s = normalize(input ?? '');
  if (s.length !== 6) return null;
  const code = `${s.slice(0, 3)}-${s.slice(3)}`;
  return SESSION_RE.test(code) ? code : null;
}

// Expected session codes are kept per entry: booth + unit + session code (normalised).
export const expectedKey = (booth, unit, session) => `${booth}-${unit}-${normalizeSessionCode(session) ?? session}`;

const sameEntry = (e, booth, unit, sessionCode) =>
  e.booth === booth && e.unit === unit && normalize(e.sessionCode) === normalize(sessionCode);
const lostOf = (tally) => tally.lostUnits ?? [];
const isInt = (n, min) => Number.isInteger(n) && n >= min;
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const same = (a, b) => a.length === b.length && a.every((k) => b.includes(k));

export function newTally(config, configId) {
  return { configId, booths: config.booths, entries: [], lostUnits: [] };
}

function validateCounts(tally, config, result) {
  const bad = (m) => new CountError('bad-counts', m);
  if (!isInt(result.booth, 1) || result.booth > tally.booths) throw bad('Booth number is out of range');
  if (!isInt(result.unit, 1)) throw bad('Invalid unit number');
  if (!isInt(result.ballotsCast, 0)) throw bad('Invalid ballot count');
  const counts = result.counts;
  if (!isObj(counts) || !same(Object.keys(counts), config.posts.map((p) => p.id))) {
    throw bad('Counts do not match the election posts');
  }
  for (const post of config.posts) {
    const pc = counts[post.id];
    if (!isObj(pc) || !same(Object.keys(pc), post.candidates.map((c) => c.id))) {
      throw bad(`Counts do not match the candidates of ${post.id}`);
    }
    let sum = 0;
    for (const v of Object.values(pc)) {
      if (!isInt(v, 0)) throw bad('Invalid vote count');
      sum += v;
    }
    if (sum !== result.ballotsCast) throw bad(`Votes for ${post.id} do not add up to ballots cast`);
  }
}

export function addResult(tally, config, result, { expectedSessionCode, confirmExtraUnit = false } = {}) {
  if (result.configId !== tally.configId) {
    throw new CountError('wrong-election', 'This result belongs to a different election');
  }
  // An entry is identified by booth + unit + session code.
  if (tally.entries.some((e) => sameEntry(e, result.booth, result.unit, result.sessionCode))) {
    throw new CountError('duplicate', 'This booth and unit has already been added');
  }
  validateCounts(tally, config, result);
  // Same booth + unit but a different session: two devices may have been sealed with the same unit number.
  const clash = tally.entries.some((e) => e.booth === result.booth && e.unit === result.unit);
  if (!clash && tally.entries.some((e) => e.booth === result.booth) && !confirmExtraUnit) {
    return { tally, outcome: 'needs-confirmation' };
  }
  const mismatch = normalize(result.sessionCode) !== normalize(expectedSessionCode);
  const flag = clash ? 'unit-clash' : mismatch ? 'session-mismatch' : null;
  const entry = {
    booth: result.booth,
    unit: result.unit,
    sessionCode: result.sessionCode,
    ballotsCast: result.ballotsCast,
    counts: structuredClone(result.counts),
    status: flag ? 'flagged' : 'counted',
  };
  if (flag) entry.flag = flag;
  const next = structuredClone(tally);
  next.entries.push(entry);
  delete next.declared; // anything new makes the result provisional again
  // A unit that turns up after being marked lost is no longer lost.
  next.lostUnits = lostOf(tally).filter((l) => !(l.booth === result.booth && l.unit === result.unit));
  return flag ? { tally: next, outcome: 'flagged', reason: flag } : { tally: next, outcome: 'added' };
}

// Records, in front of agents, that a unit's device is lost and its result will never be added.
export function markUnitLost(tally, booth, unit) {
  if (!isInt(booth, 1) || booth > tally.booths) throw new CountError('bad-counts', 'Booth number is out of range');
  if (!isInt(unit, 1)) throw new CountError('bad-counts', 'Invalid unit number');
  if (tally.entries.some((e) => e.booth === booth && e.unit === unit && e.status === 'counted')) {
    throw new CountError('not-missing', 'This unit already has a counted result');
  }
  const lost = lostOf(tally);
  if (lost.some((l) => l.booth === booth && l.unit === unit)) return tally;
  const next = structuredClone(tally);
  next.lostUnits = [...lost, { booth, unit }];
  delete next.declared;
  return next;
}

export function resolveFlag(tally, booth, unit, sessionCode, accept) {
  const idx = tally.entries.findIndex((e) => sameEntry(e, booth, unit, sessionCode));
  if (idx < 0 || tally.entries[idx].status !== 'flagged') return tally;
  const next = structuredClone(tally);
  delete next.declared;
  if (accept) {
    next.entries[idx].status = 'counted';
    delete next.entries[idx].flag;
  } else {
    next.entries.splice(idx, 1);
  }
  return next;
}

export function finalResults(tally, config) {
  const counted = tally.entries.filter((e) => e.status === 'counted');
  const lostUnits = structuredClone(lostOf(tally));
  // For each booth, every unit from 1 up to the highest unit seen must be counted or marked lost.
  const missingUnits = [];
  for (let b = 1; b <= tally.booths; b++) {
    const units = tally.entries.filter((e) => e.booth === b).map((e) => e.unit);
    const max = units.length ? Math.max(...units) : 0;
    for (let u = 1; u <= max; u++) {
      const ok = counted.some((e) => e.booth === b && e.unit === u) || lostUnits.some((l) => l.booth === b && l.unit === u);
      if (!ok) missingUnits.push({ booth: b, unit: u });
    }
  }
  let complete = !tally.entries.some((e) => e.status === 'flagged') && missingUnits.length === 0;
  for (let b = 1; b <= tally.booths; b++) {
    if (!counted.some((e) => e.booth === b)) complete = false;
  }
  const ballotsTotal = counted.reduce((s, e) => s + e.ballotsCast, 0);
  const posts = config.posts.map((post) => {
    const rows = post.candidates.map((c) => ({
      candidateId: c.id,
      name: c.name,
      votes: counted.reduce((s, e) => s + (e.counts[post.id]?.[c.id] ?? 0), 0),
    }));
    const max = Math.max(...rows.map((r) => r.votes));
    const winners = rows.filter((r) => r.votes === max).map((r) => r.candidateId);
    const sorted = rows
      .map((r, i) => ({ r, i }))
      .sort((a, b) => b.r.votes - a.r.votes || a.i - b.i)
      .map((x) => x.r);
    return { postId: post.id, title: post.title, rows: sorted, winners, tie: winners.length > 1 };
  });
  // complete: every result that has arrived is counted. final: the returning officer has also
  // confirmed, from the agents' sheets, that no device (such as a spare) is still to come.
  const final = complete && tally.declared === true;
  return { complete, final, ballotsTotal, posts, missingUnits, lostUnits };
}

// The returning officer declares the result final after checking the agents' sheets for
// spare devices: the laptop cannot know about a spare that has not been added yet.
export function declareFinal(tally, config) {
  if (!finalResults(tally, config).complete) throw new CountError('not-complete', 'Some results are missing or flagged');
  return { ...structuredClone(tally), declared: true };
}
