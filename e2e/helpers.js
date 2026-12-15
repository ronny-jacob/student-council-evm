import { readFileSync } from 'node:fs';
import { buildResult } from '../src/result.js';
import { parseConfig, configId } from '../src/config.js';

export const fixtureText = readFileSync(new URL('../fixtures/sample-election.json', import.meta.url), 'utf8');

// Builds a closed BoothResult for the fixture. `votes` is [A, B, C] applied to every post (default [3, 2, 1]).
export async function makeResult({ booth, unit = 1, sessionCode, votes = [3, 2, 1] }) {
  const config = parseConfig(fixtureText);
  const counts = {};
  for (const post of config.posts) {
    counts[post.id] = Object.fromEntries(post.candidates.map((c, i) => [c.id, votes[i]]));
  }
  return buildResult({
    phase: 'closed',
    configId: await configId(config),
    booth,
    unit,
    sessionCode,
    ballotsCast: votes.reduce((a, b) => a + b, 0),
    counts,
  });
}

// A device with no stored role opens on the welcome page: go through the real-election door, then pick the role.
export async function pickRole(page, roleId) {
  await page.getByTestId('welcome-real').click();
  await page.getByTestId(roleId).click();
}

// Waits for the outcome of an add: a warning shows inline, a success slides up as a snack.
export async function addOutcome(page) {
  await page.waitForFunction(() => {
    const m = document.querySelector('[data-testid="add-message"]');
    const sn = document.querySelector('.snack');
    return Boolean(m?.textContent.trim()) || Boolean(sn?.classList.contains('show'));
  });
}
