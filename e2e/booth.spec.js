import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pickRole } from './helpers.js';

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
  await pickRole(page, 'role-booth');
  await tid(page, 'config-text').fill(fixture);
  await tid(page, 'load-config').click();
  await expect(page.getByText('Student Council Election 2026')).toBeVisible();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await tid(page, 'do-setup').click();
  await expect(tid(page, 'recovery-code')).toBeVisible();
  expect((await tid(page, 'recovery-code').innerText()).trim().length).toBeGreaterThan(5);
  await expect(page.getByText('It will not be shown again.')).toBeVisible();
  await expect(tid(page, 'recovery-done')).toBeDisabled();
  await tid(page, 'recovery-ack').check();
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
      await expect(page.locator('.pin-pad')).not.toContainText('null');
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
  const cid = (await tid(page, 'closed-config-id').innerText()).trim();
  expect(cid).toMatch(/^[0-9A-F]{6}$/);
  await expect(tid(page, 'manual-numbers')).toContainText(`Config ID: ${cid}`);
});

test('recovery code works where the close PIN does', async ({ page }) => {
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'config-text').fill(fixture);
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await tid(page, 'do-setup').click();
  const recovery = (await tid(page, 'recovery-code').innerText()).trim();
  expect(recovery).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await tid(page, 'recovery-ack').check();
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

// Role + setup + recovery, ends on the mock screen. Returns the recovery code.
async function setupBooth(page) {
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'config-text').fill(fixture);
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await tid(page, 'do-setup').click();
  const recovery = (await tid(page, 'recovery-code').innerText()).trim();
  await tid(page, 'recovery-ack').check();
  await tid(page, 'recovery-done').click();
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible();
  return recovery;
}

async function sealBooth(page) {
  await tid(page, 'seal').click();
  await tid(page, 'seal-next').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'session-code')).toBeVisible();
}

async function eraseDevice(page, pin = '9876') {
  await tid(page, 'erase-device').click();
  await enterPin(page, pin);
  await expect(tid(page, 'erase-confirm')).toBeDisabled();
  await tid(page, 'erase-text').fill('erase');
  await tid(page, 'erase-confirm').click();
}

test('erase from the mock poll returns to the role screen', async ({ page }) => {
  await setupBooth(page);
  await tid(page, 'erase-device').click();
  await enterPin(page, '1111');
  await expect(page.getByText('Wrong PIN')).toBeVisible();
  await enterPin(page, '9876');
  await tid(page, 'erase-text').fill('NOPE');
  await expect(tid(page, 'erase-confirm')).toBeDisabled();
  await tid(page, 'erase-back').click();
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible();
  await eraseDevice(page);
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await page.reload();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await pickRole(page, 'role-counting');
  await expect(page.getByRole('heading', { name: 'Counting Station' })).toBeVisible();
});

test('after the dry run a closed booth can be erased and set up fresh', async ({ page }) => {
  const recovery = await setupBooth(page);
  await sealBooth(page);
  await expect(tid(page, 'erase-device')).toHaveCount(0); // never while sealed
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page);
  await tid(page, 'cast').click();
  await expect(tid(page, 'ballots-cast')).toHaveText('1', { timeout: 10_000 });
  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  await tid(page, 'close-poll').click();
  await tid(page, 'confirm-close').click();
  await expect(page.getByText('Poll closed. This cannot be reopened.')).toBeVisible();
  // erase with the recovery code
  await tid(page, 'erase-device').click();
  await tid(page, 'use-recovery').click();
  await tid(page, 'recovery-input').fill(recovery);
  await tid(page, 'recovery-submit').click();
  await tid(page, 'erase-text').fill('ERASE');
  await tid(page, 'erase-confirm').click();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await pickRole(page, 'role-booth');
  await expect(page.getByRole('heading', { name: 'Booth Setup' })).toBeVisible();
  await tid(page, 'config-text').fill(fixture);
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('2222');
  await tid(page, 'close-pin').fill('3333');
  await tid(page, 'do-setup').click();
  await tid(page, 'recovery-ack').check();
  await tid(page, 'recovery-done').click();
  await tid(page, 'show-mock-tally').click();
  await enterPin(page, '3333');
  await expect(tid(page, 'tally-count-pres1')).toHaveText('0');
});

test('a booth that is not set up can change role', async ({ page }) => {
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'change-role').click();
  await pickRole(page, 'role-counting');
  await expect(page.getByRole('heading', { name: 'Counting Station' })).toBeVisible();
});

test('PIN lockout survives a reload', async ({ page }) => {
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  for (let i = 0; i < 5; i++) {
    await enterPin(page, '1111');
    await expect(tid(page, 'pin-error')).toBeVisible();
    await page.waitForTimeout(300); // let each check finish before the next entry
  }
  await enterPin(page, '1234');
  await expect(tid(page, 'pin-error')).toContainText('Too many wrong PINs');
  await page.reload();
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await expect(tid(page, 'pin-error')).toContainText('Too many wrong PINs');
  await expect(tid(page, 'candidate-pres1')).toHaveCount(0);
});

test('officer menu times out after 60 s and on hiding the page', async ({ page }) => {
  await page.clock.install();
  await setupBooth(page);
  await sealBooth(page);
  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'close-poll')).toBeVisible();
  await page.clock.runFor(30_000);
  await tid(page, 'close-poll').click(); // input resets the timer
  await page.clock.runFor(45_000);
  await expect(tid(page, 'confirm-close')).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(page.getByText('Please wait for the officer.')).toBeVisible();
  await expect(tid(page, 'confirm-close')).toHaveCount(0);

  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'close-poll')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByText('Please wait for the officer.')).toBeVisible();
  await expect(tid(page, 'close-poll')).toHaveCount(0);
});

test('mock tally view times out', async ({ page }) => {
  await page.clock.install();
  await setupBooth(page);
  await tid(page, 'show-mock-tally').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'tally')).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(tid(page, 'tally')).toHaveCount(0);
  await expect(tid(page, 'officer-unlock')).toBeVisible();
});

test('sealing with test votes left asks for confirmation', async ({ page }) => {
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page);
  await tid(page, 'cast').click();
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible({ timeout: 10_000 });
  await tid(page, 'seal').click();
  await expect(tid(page, 'seal-test-votes')).toHaveText('1 test vote(s) will be erased.');
  await expect(page.getByText('Use 1 for the main device. A spare uses the next unused number.')).toBeVisible();
  await tid(page, 'seal-next').click();
  await expect(page.getByText('Tick the box to confirm')).toBeVisible();
  await expect(tid(page, 'pin-ok')).toHaveCount(0);
  await tid(page, 'seal-erase-ok').check();
  await tid(page, 'seal-next').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'ballots-cast')).toHaveText('0');
});

test('integrity failure shows stored numbers as INVALID behind the close PIN', async ({ page }) => {
  await setupBooth(page);
  await sealBooth(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('evm', 1);
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite');
      const os = tx.objectStore('kv');
      const g = os.get('booth');
      g.onsuccess = () => { const s = g.result; s.counts.pres.pres1 = 7; os.put(s, 'booth'); };
      tx.oncomplete = () => { req.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(tid(page, 'integrity-error')).toBeVisible();
  await tid(page, 'show-stored-numbers').click();
  await enterPin(page, '1234');
  await expect(page.getByText('Wrong PIN')).toBeVisible();
  await enterPin(page, '9876');
  await expect(tid(page, 'invalid-banner')).toHaveText('INVALID');
  await expect(tid(page, 'stored-numbers')).toContainText('President Candidate A: 7');
  await expect(tid(page, 'stored-numbers')).toContainText('Ballots Cast: 0');
  await expect(tid(page, 'result-qr')).toHaveCount(0);
  await tid(page, 'stored-numbers-back').click();
  await expect(tid(page, 'integrity-error')).toBeVisible();
});

test('picking the election file loads it at once', async ({ page }) => {
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'config-file').setInputFiles(fileURLToPath(new URL('../fixtures/sample-election.json', import.meta.url)));
  await expect(tid(page, 'config-id')).toBeVisible();
  await expect(tid(page, 'unlock-pin')).toBeVisible();
});

test('the mock poll lists its steps and the ballot says what to do', async ({ page }) => {
  await setupBooth(page);
  await expect(tid(page, 'mock-steps').getByRole('listitem')).toHaveCount(4);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await expect(tid(page, 'ballot-hint')).toHaveText('Tap one name, then Next.');
  for (const post of POSTS.slice(0, 3)) {
    await tid(page, `candidate-${post}1`).click();
    await tid(page, 'next').click();
  }
  await expect(tid(page, 'ballot-hint')).toHaveText('Tap one name, then Review.');
});

test('wrong PINs warn before the lock, and the lock counts down then lifts', async ({ page }) => {
  await page.clock.install();
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  for (let i = 1; i <= 5; i++) {
    await enterPin(page, '1111');
    const msg = i < 3 ? 'Wrong PIN. Try again.' : i === 3 ? "Wrong PIN. 2 tries left" : i === 4 ? "Wrong PIN. 1 try left" : 'Too many wrong PINs. Try again in 30 s.';
    await expect(tid(page, 'pin-error')).toContainText(msg);
  }
  await tid(page, 'pin-1').click(); // digits typed during the lock survive the countdown
  await page.clock.runFor(10_000);
  await expect(tid(page, 'pin-error')).toContainText('Try again in 20 s.');
  await expect(tid(page, 'pin-dots')).toHaveText('●');
  await tid(page, 'pin-back').click(); // erase it before the real PIN
  await page.clock.runFor(21_000);
  await expect(tid(page, 'pin-error')).toHaveText('You can try again now.');
  await enterPin(page, '1234');
  await expect(tid(page, 'candidate-pres1')).toBeVisible();
});

test('the sealed and closed screens show the session code large', async ({ page }) => {
  await setupBooth(page);
  await sealBooth(page);
  await expect(page.locator('.code-panel-code')).toHaveText(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
  await expect(page.locator('.code-panel')).toContainText('write it on the session sheet');
});

// Replaces the page's Web Audio with a recorder: each tone started is pushed to window.__beeps as its frequency.
async function recordBeeps(page) {
  await page.addInitScript(() => {
    window.__beeps = [];
    class FakeAudioContext {
      constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() {
        const osc = { type: '', frequency: { value: 0 }, connect() {}, stop() {} };
        osc.start = () => window.__beeps.push(osc.frequency.value);
        return osc;
      }
    }
    window.AudioContext = FakeAudioContext;
    window.webkitAudioContext = FakeAudioContext;
  });
}

test('casting a vote beeps once, and nothing else beeps', async ({ page }) => {
  await recordBeeps(page);
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page);
  expect(await page.evaluate(() => window.__beeps.length)).toBe(0);
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
  expect(await page.evaluate(() => window.__beeps.length)).toBe(1);

  // a cancelled ballot makes no sound
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible({ timeout: 10_000 });
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await tid(page, 'cancel-ballot').click();
  await enterPin(page, '1234');
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible();
  expect(await page.evaluate(() => window.__beeps.length)).toBe(1);
});

// A sound system that starts asleep and takes 300 ms to wake. Each tone started records whether it was awake then.
async function recordSleepyBeeps(page) {
  await page.addInitScript(() => {
    window.__tones = [];
    class SleepyAudioContext {
      constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; window.__audio = this; }
      resume() { return new Promise((ok) => setTimeout(() => { this.state = 'running'; ok(); }, 300)); }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() {
        const osc = { type: '', frequency: { value: 0 }, connect() {}, stop() {} };
        osc.start = () => window.__tones.push(this.state);
        return osc;
      }
    }
    window.AudioContext = SleepyAudioContext;
    window.webkitAudioContext = SleepyAudioContext;
  });
}

async function castOne(page) {
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page);
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
}

test('the beep waits for the sound to wake, and wakes it again after the screen was off', async ({ page }) => {
  await recordSleepyBeeps(page);
  await setupBooth(page);
  await castOne(page);
  await expect.poll(() => page.evaluate(() => window.__tones)).toEqual(['running']);

  // The screen goes off: Safari marks the sound "interrupted", other browsers "suspended".
  for (const asleep of ['interrupted', 'suspended']) {
    await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible({ timeout: 10_000 });
    await page.evaluate((s) => { window.__audio.state = s; }, asleep);
    await castOne(page);
  }
  await expect.poll(() => page.evaluate(() => window.__tones)).toEqual(['running', 'running', 'running']);
});

// The officer's cancel sits at the top, out of the way of the voter's thumbs: above the names and well clear of
// Back, Next and Cast My Vote, and smaller than them.
test('Officer: Cancel Ballot sits at the top, away from Back, Next and Cast My Vote', async ({ page }) => {
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await tid(page, 'candidate-pres1').click();
  const box = (id) => tid(page, id).boundingBox();

  let cancel = await box('cancel-ballot');
  const firstName = await box('candidate-pres1');
  const next = await box('next');
  expect(cancel.y + cancel.height).toBeLessThanOrEqual(firstName.y);
  expect(cancel.y + cancel.height).toBeLessThan(next.y - 150);
  expect(cancel.height).toBeLessThan(next.height);
  // it shares a line with "Post 1 of 4"
  const progress = await page.locator('.progress').boundingBox();
  expect(Math.abs((progress.y + progress.height / 2) - (cancel.y + cancel.height / 2))).toBeLessThan(cancel.height / 2);

  for (const post of POSTS.slice(1)) {
    await tid(page, 'next').click();
    await tid(page, `candidate-${post}1`).click();
  }
  await tid(page, 'next').click();
  await expect(page.getByRole('heading', { name: 'Check Your Choices' })).toBeVisible();
  cancel = await box('cancel-ballot');
  const firstRow = await box('review-pres');
  const cast = await box('cast');
  expect(cancel.y + cancel.height).toBeLessThanOrEqual(firstRow.y);
  expect(cancel.y + cancel.height).toBeLessThan(cast.y - 150);
  expect(cancel.height).toBeLessThan(cast.height);
});

// Makes the next write to the phone's storage fail, as a full or broken storage would.
async function failNextWrite(page) {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function failOnce() {
      IDBObjectStore.prototype.put = put;
      throw new DOMException('Storage failed', 'UnknownError');
    };
  });
}

test('a vote that fails to save says so, counts nothing and makes no beep', async ({ page }) => {
  await recordBeeps(page);
  await setupBooth(page);
  await sealBooth(page);
  await expect(tid(page, 'ballots-cast')).toHaveText('0');

  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page);
  await failNextWrite(page);
  await tid(page, 'cast').click();
  await expect(tid(page, 'flash')).toHaveText('Your vote could not be recorded. Call the officer.');
  await expect(tid(page, 'recorded')).toHaveCount(0);
  await expect(tid(page, 'ballots-cast')).toHaveText('0');
  expect(await page.evaluate(() => window.__beeps.length)).toBe(0);

  // The next voter votes normally, and that vote beeps.
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await fillBallot(page);
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__beeps.length)).toBe(1);
  await page.reload();
  await expect(tid(page, 'ballots-cast')).toHaveText('1');
});

// With long names ("General Secretary Candidate A") the review list must still fit the space the ballot saves,
// so Cast My Vote lands exactly where Next was. At 320 px (the narrowest phones) that name is too long for one line,
// so its review row wraps and Cast My Vote may only move down, never up or over a row.
for (const width of [320, 360, 390]) {
  test(`with long names Cast My Vote sits where Next was, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await setupBooth(page);
    await tid(page, 'officer-unlock').click();
    await enterPin(page, '1234');
    // measured from the top of the page, so scrolling while tapping does not count
    const pageTop = (id) => tid(page, id).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const tops = [];
    for (const post of POSTS) {
      tops.push(await pageTop('next'));
      await tid(page, `candidate-${post}1`).click();
      await tid(page, 'next').click();
    }
    const cast = await pageTop('cast');
    for (const t of tops) expect(Math.abs(t - tops[0])).toBeLessThanOrEqual(1);
    if (width >= 360) expect(Math.abs(cast - tops[0])).toBeLessThanOrEqual(1);
    else expect(cast).toBeGreaterThanOrEqual(tops[0] - 1);
    const lastRow = await tid(page, 'review-treas').evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
    expect(cast).toBeGreaterThanOrEqual(lastRow + 12 - 1);
    // each row shows the post, then the chosen name
    await expect(tid(page, 'review-gensec')).toContainText('General Secretary');
    await expect(tid(page, 'review-gensec')).toContainText('General Secretary Candidate A');
  });
}

test('the mock poll screen shows the version', async ({ page }) => {
  const { VERSION } = await import('../src/version.js');
  await setupBooth(page);
  await expect(tid(page, 'app-version')).toHaveText(`Version ${VERSION}`);
});

// A phone's sound output can die while still reporting itself as "running" (another app or the system took the
// sound, or it stalled after a long idle). Pressing the power button used to be the only cure. Every vote must beep
// on sound opened by that vote's own Cast tap, so a dead one is never reused.
test('a vote still beeps when the phone silently lost its sound output', async ({ page }) => {
  await page.addInitScript(() => {
    window.__tones = [];
    window.__ctxs = [];
    class StallingAudioContext {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.dead = false; window.__ctxs.push(this); }
      resume() { return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() {
        const osc = { type: '', frequency: { value: 0 }, connect() {}, stop() {} };
        osc.start = () => window.__tones.push(this.dead ? 'silent' : 'heard');
        return osc;
      }
    }
    window.AudioContext = StallingAudioContext;
    window.webkitAudioContext = StallingAudioContext;
  });
  await setupBooth(page);
  await castOne(page);
  await expect.poll(() => page.evaluate(() => window.__tones)).toEqual(['heard']);

  // The output dies but still says "running".
  await page.evaluate(() => window.__ctxs.forEach((c) => { c.dead = true; }));
  for (let i = 0; i < 2; i++) {
    await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible({ timeout: 10_000 });
    await castOne(page);
  }
  await expect.poll(() => page.evaluate(() => window.__tones)).toEqual(['heard', 'heard', 'heard']);
});
