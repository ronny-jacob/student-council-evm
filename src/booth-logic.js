// Pure booth state machine. Secret ballot: state holds only counters and ballotsCast,
// never per-ballot records, timestamps or ordering.

export class BallotError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BallotError';
    this.code = code;
  }
}

export function emptyCounts(config) {
  const counts = {};
  for (const post of config.posts) {
    counts[post.id] = {};
    for (const c of post.candidates) counts[post.id][c.id] = 0;
  }
  return counts;
}

function requirePhase(state, phases, action) {
  if (!phases.includes(state.phase)) {
    throw new BallotError('wrong-phase', `Cannot ${action} while the booth is in "${state.phase}" phase`);
  }
}

export function applyBallot(state, selections) {
  requirePhase(state, ['mock', 'sealed'], 'record a vote');
  const postIds = state.config.posts.map((p) => p.id);
  const keys = Object.keys(selections ?? {});
  if (keys.length !== postIds.length || !postIds.every((id) => Object.hasOwn(selections, id))) {
    throw new BallotError('incomplete', 'Ballot must choose exactly one candidate for every post');
  }
  for (const post of state.config.posts) {
    if (!post.candidates.some((c) => c.id === selections[post.id])) {
      throw new BallotError('unknown-candidate', `"${selections[post.id]}" is not a candidate for post "${post.id}"`);
    }
  }
  const next = structuredClone(state);
  for (const post of state.config.posts) next.counts[post.id][selections[post.id]] += 1;
  next.ballotsCast += 1;
  return next;
}

export function resetMock(state) {
  requirePhase(state, ['mock'], 'reset the mock poll');
  const next = structuredClone(state);
  next.counts = emptyCounts(next.config);
  next.ballotsCast = 0;
  return next;
}

export function seal(state, { booth, unit, sessionCode }) {
  requirePhase(state, ['mock'], 'seal the booth');
  if (!Number.isInteger(booth) || booth < 1 || booth > state.config.booths) {
    throw new BallotError('bad-booth', `"booth" must be a whole number from 1 to ${state.config.booths}`);
  }
  if (!Number.isInteger(unit) || unit < 1) {
    throw new BallotError('bad-booth', '"unit" must be a whole number of at least 1');
  }
  const next = structuredClone(state);
  next.phase = 'sealed';
  next.booth = booth;
  next.unit = unit;
  next.sessionCode = sessionCode;
  next.counts = emptyCounts(next.config);
  next.ballotsCast = 0;
  return next;
}

export function closePoll(state) {
  requirePhase(state, ['sealed'], 'close the poll');
  const next = structuredClone(state);
  next.phase = 'closed';
  return next;
}

export function isConsistent(state) {
  const { config, counts, ballotsCast } = state;
  if (!counts || typeof counts !== 'object') return false;
  if (!Number.isInteger(ballotsCast) || ballotsCast < 0) return false;
  const postKeys = Object.keys(counts);
  if (postKeys.length !== config.posts.length) return false;
  for (const post of config.posts) {
    const row = counts[post.id];
    if (!row || typeof row !== 'object') return false;
    const keys = Object.keys(row);
    if (keys.length !== post.candidates.length) return false;
    let sum = 0;
    for (const c of post.candidates) {
      const n = row[c.id];
      if (!Number.isInteger(n) || n < 0) return false;
      sum += n;
    }
    if (sum !== ballotsCast) return false;
  }
  return true;
}
