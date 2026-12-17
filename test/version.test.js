import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { VERSION, versionLabel } from '../src/version.js';

describe('version', () => {
  it('the number shown on screen matches the offline cache name, so one bump changes both', () => {
    const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
    expect(sw).toContain(`const CACHE = 'evm-v${VERSION}';`);
    expect(versionLabel()).toBe(`Version ${VERSION}`);
  });
});
