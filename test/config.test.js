import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseConfig, configId, ConfigError } from '../src/config.js';

const fixtureText = readFileSync(new URL('../fixtures/sample-election.json', import.meta.url), 'utf8');
const base = () => JSON.parse(fixtureText);
const bad = (mutate) => {
  const c = base();
  mutate(c);
  return () => parseConfig(JSON.stringify(c));
};

describe('parseConfig', () => {
  it('parses the sample fixture', () => {
    const c = parseConfig(fixtureText);
    expect(c.posts.map((p) => p.id)).toEqual(['pres', 'vp', 'gensec', 'treas']);
    expect(c.booths).toBe(4);
  });

  it('accepts a candidate photo that is a data:image URL', () => {
    const c = base();
    c.posts[0].candidates[0].photo = 'data:image/png;base64,AAAA';
    expect(parseConfig(JSON.stringify(c)).posts[0].candidates[0].photo).toMatch(/^data:image\//);
  });

  it('rejects invalid JSON', () => {
    expect(() => parseConfig('{nope')).toThrow(ConfigError);
  });

  it('rejects booths out of range or non-integer', () => {
    expect(bad((c) => { c.booths = 0; })).toThrow(ConfigError);
    expect(bad((c) => { c.booths = 21; })).toThrow(ConfigError);
    expect(bad((c) => { c.booths = 2.5; })).toThrow(ConfigError);
  });

  it('rejects empty election name', () => {
    expect(bad((c) => { c.electionName = ''; })).toThrow(ConfigError);
  });

  it('rejects empty posts and empty post title', () => {
    expect(bad((c) => { c.posts = []; })).toThrow(ConfigError);
    expect(bad((c) => { c.posts[0].title = ''; })).toThrow(ConfigError);
  });

  it('rejects duplicate post id', () => {
    expect(bad((c) => { c.posts[1].id = 'pres'; })).toThrow(/"pres"/);
  });

  it('rejects a post with no candidates', () => {
    expect(bad((c) => { c.posts[0].candidates = []; })).toThrow(ConfigError);
  });

  it('rejects duplicate candidate id within a post with a plain message', () => {
    expect(bad((c) => { c.posts[1].candidates[1].id = 'vp1'; })).toThrow(
      'Post "vp": candidate id "vp1" is used twice',
    );
  });

  it('rejects empty candidate name', () => {
    expect(bad((c) => { c.posts[0].candidates[0].name = ''; })).toThrow(ConfigError);
  });

  it('rejects a photo that is not a data:image URL', () => {
    expect(bad((c) => { c.posts[0].candidates[0].photo = 'http://x'; })).toThrow(ConfigError);
  });

  it('rejects unknown keys at every level', () => {
    expect(bad((c) => { c.nota = true; })).toThrow(/nota/);
    expect(bad((c) => { c.posts[0].nota = true; })).toThrow(/nota/);
    expect(bad((c) => { c.posts[0].candidates[0].nota = true; })).toThrow(/nota/);
  });

  it('rejects non-object roots', () => {
    expect(() => parseConfig('[]')).toThrow(ConfigError);
    expect(() => parseConfig('null')).toThrow(ConfigError);
  });
});

describe('configId', () => {
  it('is 6 uppercase hex chars, stable, and sensitive to content', async () => {
    const c = parseConfig(fixtureText);
    const id = await configId(c);
    expect(id).toMatch(/^[0-9A-F]{6}$/);
    expect(await configId(c)).toBe(id);
    const c2 = base();
    c2.posts[0].candidates[0].name = 'Changed';
    expect(await configId(c2)).not.toBe(id);
  });
});
