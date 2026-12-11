import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = readFileSync(new URL('../fixtures/sample-election.json', import.meta.url), 'utf8');
const POSTS = ['pres', 'vp', 'gensec', 'treas'];

const tid = (page, id) => page.getByTestId(id);

async function enterPin(page, pin) {
  for (const d of pin) await tid(page, `pin-${d}`).click();
  await tid(page, 'pin-ok').click();
}

// Walks every post choosing candidate number `pick[post]` (default 1), ends on the review screen.
async function fillBallot(page, pick = {}) {
  for (const post of POSTS) {
    await tid(page, `candidate-${post}${pick[post] ?? 1}`).click();
    await tid(page, 'next').click();
  }
}

test('full booth day', async ({ page }) => {
  await page.goto('/');

  // role + setup
  await tid(page, 'role-booth').click();
  await tid(page, 'config-text').fill(fixture);
  await tid(page, 'load-config').click();
  await expect(page.getByText('Student Council Election 2026')).toBeVisible();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await tid(page, 'do-setup').click();
  await expect(tid(page, 'recovery-code')).toBeVisible();
  expect((await tid(page, 'recovery-code').innerText()).trim().length).toBeGreaterThan(5);
  await expect(page.getByText('It will not be shown again.')).toBeVisible();
  await tid(page, 'recovery-done').click();

  // mock poll: one vote for President B
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible();
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page, { pres: 2 });
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible({ timeout: 10_000 });
  await tid(page, 'show-mock-tally').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'tally')).toBeVisible();
  await expect(tid(page, 'tally-count-pres2')).toHaveText('1');
  await expect(tid(page, 'tally-count-pres1')).toHaveText('0');
  await tid(page, 'tally-back').click();

  // reset
  await tid(page, 'reset-mock').click();
  await enterPin(page, '9876');
  await expect(page.getByText('All counts are zero')).toBeVisible();

  // seal
  await tid(page, 'seal').click();
  await tid(page, 'seal-booth').selectOption('1');
  await expect(tid(page, 'seal-unit')).toHaveValue('1');
  await tid(page, 'seal-next').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'session-code')).toHaveText(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  await expect(tid(page, 'ballots-cast')).toHaveText('0');
  await expect(page.getByText('Booth 1 · Unit 1')).toBeVisible();
  await expect(page.getByText('Please wait for the officer.')).toBeVisible();

  // three ballots: pres 1,2,1 ; others all candidate 1 except vp 3 on ballot 2
  const picks = [{}, { pres: 2, vp: 3 }, { pres: 1, treas: 2 }];
  for (let i = 0; i < 3; i++) {
    await tid(page, 'officer-unlock').click();
    // wrong PIN first on the first ballot
    if (i === 0) {
      await enterPin(page, '1111');
      await expect(page.getByText('Wrong PIN')).toBeVisible();
    }
    await enterPin(page, '1234');
    if (i === 0) {
      await expect(tid(page, 'next')).toBeDisabled();
      await tid(page, 'candidate-pres1').click();
      await expect(tid(page, 'candidate-pres1')).toHaveAttribute('aria-checked', 'true');
      await expect(tid(page, 'next')).toBeEnabled();
      await tid(page, 'next').click();
      await tid(page, 'back').click();
      await expect(tid(page, 'candidate-pres1')).toHaveAttribute('aria-checked', 'true');
      await tid(page, 'next').click();
      // cast is disabled until all 4 are picked: first reach review with one missing is impossible;
      // verify review shows all and cast is enabled only at the end.
      for (const post of POSTS.slice(1)) {
        await expect(tid(page, 'next')).toBeDisabled();
        await tid(page, `candidate-${post}1`).click();
        await tid(page, 'next').click();
      }
      await expect(tid(page, 'cast')).toBeEnabled();
    } else {
      await fillBallot(page, picks[i]);
    }
    await tid(page, 'cast').click();
    await expect(tid(page, 'cast')).toBeDisabled();
    await expect(tid(page, 'recorded')).toBeVisible();
    await expect(tid(page, 'ballots-cast')).toHaveText(String(i + 1), { timeout: 10_000 });
  }

  // idle screen never shows tallies
  await expect(tid(page, 'tally')).toHaveCount(0);

  // reload mid-ballot
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await expect(tid(page, 'candidate-pres1')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Please wait for the officer.')).toBeVisible();
  await expect(tid(page, 'ballots-cast')).toHaveText('3');
  await expect(tid(page, 'tally')).toHaveCount(0);

  // close
  await tid(page, 'officer-menu').click();
  await enterPin(page, '1111');
  await expect(page.getByText('Wrong PIN')).toBeVisible();
  await expect(tid(page, 'close-poll')).toHaveCount(0);
  await enterPin(page, '9876');
  await tid(page, 'close-poll').click();
  await expect(page.getByText('Close the poll? This cannot be undone.')).toBeVisible();
  await tid(page, 'confirm-close').click();
  await expect(tid(page, 'tally')).toBeVisible();
  await expect(page.getByText('Poll closed. This cannot be reopened.')).toBeVisible();
  await expect(tid(page, 'ballots-cast')).toHaveText('3');
  await expect(tid(page, 'tally-count-pres1')).toHaveText('2');
  await expect(tid(page, 'tally-count-pres2')).toHaveText('1');
  await expect(tid(page, 'tally-count-vp3')).toHaveText('1');
  await expect(tid(page, 'tally-count-vp1')).toHaveText('2');
  await expect(tid(page, 'tally-count-treas2')).toHaveText('1');
  await expect(tid(page, 'result-qr')).toBeVisible();
  await expect(tid(page, 'manual-numbers')).toBeVisible();
  await expect(tid(page, 'manual-numbers')).toContainText('Checksum');
});

test('recovery code works where the close PIN does', async ({ page }) => {
  await page.goto('/');
  await tid(page, 'role-booth').click();
  await tid(page, 'config-text').fill(fixture);
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await tid(page, 'do-setup').click();
  const recovery = (await tid(page, 'recovery-code').innerText()).trim();
  expect(recovery).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await tid(page, 'recovery-done').click();

  // seal with the recovery code (lower case, no dash: input is normalised to upper case)
  await tid(page, 'seal').click();
  await tid(page, 'seal-next').click();
  await tid(page, 'use-recovery').click();
  await tid(page, 'recovery-input').fill(recovery.replace('-', '').toLowerCase());
  await expect(tid(page, 'recovery-input')).toHaveValue(recovery.replace('-', ''));
  await tid(page, 'recovery-submit').click();
  await expect(tid(page, 'session-code')).toBeVisible();

  // a wrong recovery code is refused
  await tid(page, 'officer-menu').click();
  await tid(page, 'use-recovery').click();
  await tid(page, 'recovery-input').fill('ZZZZ-ZZZZ');
  await tid(page, 'recovery-submit').click();
  await expect(page.getByText('Wrong PIN')).toBeVisible();

  // close with the recovery code
  await tid(page, 'use-recovery').click();
  await tid(page, 'recovery-input').fill(recovery);
  await tid(page, 'recovery-submit').click();
  await tid(page, 'close-poll').click();
  await tid(page, 'confirm-close').click();
  await expect(page.getByText('Poll closed. This cannot be reopened.')).toBeVisible();
  await expect(tid(page, 'result-qr')).toBeVisible();
});
