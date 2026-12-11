export class CountError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CountError';
    this.code = code;
  }
}

const normalize = (s) => String(s).toUpperCase().replace(/-/g, '');
const isInt = (n, min) => Number.isInteger(n) && n >= min;
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const same = (a, b) => a.length === b.length && a.every((k) => b.includes(k));

export function newTally(config, configId) {
  return { configId, booths: config.booths, entries: [] };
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
  if (tally.entries.some((e) => e.booth === result.booth && e.unit === result.unit)) {
    throw new CountError('duplicate', 'This booth and unit has already been added');
  }
  validateCounts(tally, config, result);
  if (tally.entries.some((e) => e.booth === result.booth) && !confirmExtraUnit) {
    return { tally, outcome: 'needs-confirmation' };
  }
  const flagged = normalize(result.sessionCode) !== normalize(expectedSessionCode);
  const entry = {
    booth: result.booth,
    unit: result.unit,
    sessionCode: result.sessionCode,
    ballotsCast: result.ballotsCast,
    counts: structuredClone(result.counts),
    status: flagged ? 'flagged' : 'counted',
  };
  const next = structuredClone(tally);
  next.entries.push(entry);
  return { tally: next, outcome: flagged ? 'flagged' : 'added' };
}

export function resolveFlag(tally, booth, unit, accept) {
  const idx = tally.entries.findIndex((e) => e.booth === booth && e.unit === unit);
  if (idx < 0 || tally.entries[idx].status !== 'flagged') return tally;
  const next = structuredClone(tally);
  if (accept) next.entries[idx].status = 'counted';
  else next.entries.splice(idx, 1);
  return next;
}

export function finalResults(tally, config) {
  const counted = tally.entries.filter((e) => e.status === 'counted');
  let complete = !tally.entries.some((e) => e.status === 'flagged');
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
  return { complete, ballotsTotal, posts };
}
