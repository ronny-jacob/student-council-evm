// The sample election the demo runs on. It ships in the bundle; nothing is fetched.

const post = (n, title, names) => ({
  id: `p${n}`,
  title,
  candidates: names.map((name, i) => ({ id: `p${n}c${i + 1}`, name })),
});

export const SAMPLE_ELECTION = {
  electionName: 'Demo College Student Council 2026',
  booths: 4,
  posts: [
    post(1, 'President', ['Aarav Menon', 'Isha Kapoor', 'Rohan Desai']),
    post(2, 'Vice President', ['Meera Nair', 'Kabir Shah', 'Tara Iyer']),
    post(3, 'General Secretary', ['Dev Malhotra', 'Anika Rao']),
    post(4, 'Treasurer', ['Neil Bhatt', 'Sana Qureshi', 'Vikram Joshi']),
  ],
};

export const SAMPLE_ELECTION_TEXT = JSON.stringify(SAMPLE_ELECTION, null, 2);

export const DEMO_PINS = { unlock: '1234', close: '9876' };

// Booth 1's code is the one the demo booth gets when it is sealed; the engine fills it in.
export const AGENT_CODES = { 1: null, 2: 'K7P-3QX', 3: 'M4T-9RW', 4: 'H2D-8LV' };

// Votes per candidate (in candidate order) for each post, per prefilled booth.
// Per booth, every post's votes add up to that booth's ballots (74, 78, 72).
const BY_POST = {
  2: { ballots: 74, posts: [[30, 28, 16], [33, 15, 26], [41, 33], [20, 24, 30]] },
  3: { ballots: 78, posts: [[20, 35, 23], [31, 22, 25], [30, 48], [25, 22, 31]] },
  4: { ballots: 72, posts: [[22, 24, 26], [30, 18, 24], [39, 33], [18, 26, 28]] },
};

export const PREFILLED = Object.fromEntries(
  Object.entries(BY_POST).map(([booth, { ballots, posts }]) => [
    booth,
    {
      ballotsCast: ballots,
      counts: Object.fromEntries(
        SAMPLE_ELECTION.posts.map((p, pi) => [
          p.id,
          Object.fromEntries(p.candidates.map((c, ci) => [c.id, posts[pi][ci]])),
        ]),
      ),
    },
  ]),
);
