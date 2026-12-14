import { describe, it, expect } from 'vitest';
import { newDraft, draftProblems, draftToConfig, configToDraft, moveItem } from '../src/election-draft.js';
import { parseConfig } from '../src/config.js';

function filled() {
  const d = newDraft();
  d.electionName = 'Student Council Election 2026';
  d.posts.forEach((p, i) => {
    p.candidates = [{ name: `Alpha ${i}` }, { name: `Beta ${i}` }];
  });
  return d;
}

describe('newDraft', () => {
  it('starts with 4 booths and the four council posts, no candidates', () => {
    const d = newDraft();
    expect(d.electionName).toBe('');
    expect(d.booths).toBe(4);
    expect(d.posts.map((p) => p.title)).toEqual(['President', 'Vice President', 'General Secretary', 'Treasurer']);
    expect(d.posts.every((p) => p.candidates.length === 0)).toBe(true);
  });
});

describe('draftProblems', () => {
  it('lists a blank name and posts without candidates for a new draft', () => {
    const problems = draftProblems(newDraft());
    expect(problems).toContain('Enter the election name.');
    expect(problems).toContain('President: add at least one candidate.');
    expect(problems).toHaveLength(5);
  });

  it('is empty for a complete draft', () => {
    expect(draftProblems(filled())).toEqual([]);
  });

  it('checks booths are a whole number from 1 to 20', () => {
    for (const booths of [0, 21, 2.5, NaN]) {
      const d = filled();
      d.booths = booths;
      expect(draftProblems(d)).toEqual(['Number of booths must be a whole number from 1 to 20.']);
    }
  });

  it('needs at least one post', () => {
    const d = filled();
    d.posts = [];
    expect(draftProblems(d)).toEqual(['Add at least one post.']);
  });

  it('flags blank and repeated post titles (ignoring case and spaces)', () => {
    const d = filled();
    d.posts[1].title = '  ';
    d.posts[3].title = ' president ';
    expect(draftProblems(d)).toEqual(['Post 2: enter a title.', 'Post 4: "president" is already used by another post.']);
  });

  it('flags blank and repeated candidate names within a post', () => {
    const d = filled();
    d.posts[0].candidates.push({ name: ' ' }, { name: 'alpha 0' });
    expect(draftProblems(d)).toEqual([
      'President, candidate 3: enter a name.',
      'President: "alpha 0" is listed twice.',
    ]);
  });

  it('catches look-alike duplicates and invisible-only names', () => {
    const d = filled();
    d.posts[0].candidates = [{ name: 'Jos\u00e9' }, { name: 'Jose\u0301' }, { name: '\u200b\u200d' }];
    expect(draftProblems(d)).toEqual([
      'President: "José" is listed twice.',
      'President, candidate 3: enter a name.',
    ]);
  });

  it('allows the same name under different posts', () => {
    const d = filled();
    d.posts[1].candidates[0].name = 'Alpha 0';
    expect(draftProblems(d)).toEqual([]);
  });
});

describe('draftToConfig', () => {
  it('builds a file the booths accept, with short generated ids in ballot order', () => {
    const d = filled();
    d.posts[0].candidates[1].photo = 'data:image/jpeg;base64,AAAA';
    d.electionName = '  Council 2026  ';
    const config = draftToConfig(d);
    expect(parseConfig(JSON.stringify(config))).toEqual(config);
    expect(config.electionName).toBe('Council 2026');
    expect(config.booths).toBe(4);
    expect(config.posts.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(config.posts[0].candidates).toEqual([
      { id: 'p1c1', name: 'Alpha 0' },
      { id: 'p1c2', name: 'Beta 0', photo: 'data:image/jpeg;base64,AAAA' },
    ]);
  });

  it('saves names in NFC, drops zero-width spaces and keeps Indic joiners', () => {
    const d = filled();
    d.posts[0].candidates[0].name = 'Jose\u0301\u200b';
    d.posts[0].candidates[1].name = 'സ\u200dന്';
    const names = draftToConfig(d).posts[0].candidates.map((c) => c.name);
    expect(names).toEqual(['Jos\u00e9', 'സ\u200dന്']);
  });

  it('refuses a draft with problems', () => {
    expect(() => draftToConfig(newDraft())).toThrow('Enter the election name.');
  });
});

describe('configToDraft', () => {
  it('round-trips a file back into the form without ids', () => {
    const config = draftToConfig(filled());
    const d = configToDraft(config);
    expect(d.posts[0]).toEqual({ title: 'President', candidates: [{ name: 'Alpha 0' }, { name: 'Beta 0' }] });
    expect(draftToConfig(d)).toEqual(config);
  });

  it('keeps photos', () => {
    const d0 = filled();
    d0.posts[2].candidates[0].photo = 'data:image/png;base64,BBBB';
    expect(configToDraft(draftToConfig(d0)).posts[2].candidates[0].photo).toBe('data:image/png;base64,BBBB');
  });
});

describe('moveItem', () => {
  it('moves an item up or down in place and ignores moves past the ends', () => {
    const list = ['a', 'b', 'c'];
    moveItem(list, 2, -1);
    expect(list).toEqual(['a', 'c', 'b']);
    moveItem(list, 0, -1);
    moveItem(list, 2, 1);
    expect(list).toEqual(['a', 'c', 'b']);
  });
});
