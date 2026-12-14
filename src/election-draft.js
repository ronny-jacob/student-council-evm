// The "Create election" form's data. A draft is what the officer types: titles, names and photos,
// with no ids. draftToConfig turns it into an election file with short ids in ballot order.
import { parseConfig } from './config.js';

const DEFAULT_POSTS = ['President', 'Vice President', 'General Secretary', 'Treasurer'];

export function newDraft() {
  return { electionName: '', booths: 4, posts: DEFAULT_POSTS.map((title) => ({ title, candidates: [] })) };
}

// Saved text: NFC (é typed as one or two code points becomes the same), stray zero-width spaces
// removed. Joiners (ZWJ/ZWNJ) are kept because Indic spellings need them.
const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\u200B\u2060\uFEFF]/g, '').trim();
// For blank and duplicate checks only: also ignore every invisible format character and
// compatibility forms, so look-alike names are caught.
const fold = (s) => clean(s).normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

// Plain-language problems, in screen order. An empty list means the draft can be saved.
export function draftProblems(draft) {
  const problems = [];
  if (!fold(draft.electionName)) problems.push('Enter the election name.');
  if (!Number.isInteger(draft.booths) || draft.booths < 1 || draft.booths > 20) {
    problems.push('Number of booths must be a whole number from 1 to 20.');
  }
  if (draft.posts.length === 0) problems.push('Add at least one post.');
  const titles = new Set();
  draft.posts.forEach((post, i) => {
    const title = clean(post.title);
    const label = fold(title) ? title : `Post ${i + 1}`;
    if (!fold(title)) problems.push(`Post ${i + 1}: enter a title.`);
    else if (titles.has(fold(title))) problems.push(`Post ${i + 1}: "${title}" is already used by another post.`);
    else titles.add(fold(title));
    if (post.candidates.length === 0) problems.push(`${label}: add at least one candidate.`);
    const names = new Set();
    post.candidates.forEach((c, j) => {
      const name = clean(c.name);
      if (!fold(name)) problems.push(`${label}, candidate ${j + 1}: enter a name.`);
      else if (names.has(fold(name))) problems.push(`${label}: "${name}" is listed twice.`);
      else names.add(fold(name));
    });
  });
  return problems;
}

export function draftToConfig(draft) {
  const problems = draftProblems(draft);
  if (problems.length) throw new Error(problems[0]);
  const config = {
    electionName: clean(draft.electionName),
    booths: draft.booths,
    posts: draft.posts.map((post, i) => ({
      id: `p${i + 1}`,
      title: clean(post.title),
      candidates: post.candidates.map((c, j) => ({
        id: `p${i + 1}c${j + 1}`,
        name: clean(c.name),
        ...(c.photo ? { photo: c.photo } : {}),
      })),
    })),
  };
  return parseConfig(JSON.stringify(config)); // same checks the booths run
}

export function configToDraft(config) {
  return {
    electionName: config.electionName,
    booths: config.booths,
    posts: config.posts.map((p) => ({
      title: p.title,
      candidates: p.candidates.map((c) => (c.photo ? { name: c.name, photo: c.photo } : { name: c.name })),
    })),
  };
}

// Moves list[i] by delta (-1 up, +1 down) in place; moves past either end do nothing.
export function moveItem(list, i, delta) {
  const j = i + delta;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
}
