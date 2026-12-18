import { test, expect } from '@playwright/test';
import { makeResult, fixtureText, pickRole, addOutcome } from './helpers.js';
import { encodeResult } from '../src/result.js';

const tid = (page, id) => page.getByTestId(id);

async function openCounting(page) {
  await page.goto('/');
  await pickRole(page, 'role-counting');
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await expect(tid(page, 'loaded-config-id')).toBeVisible();
}

// Once the result is declared the add form is folded away: open it when it is folded.
async function revealAdd(page) {
  const toggle = tid(page, 'add-another');
  if (await toggle.isVisible()) await toggle.click();
}

// The officer confirms from the session sheet that no spare device is still to come.
async function declare(page) {
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
}

async function addManual(page, result, { expected = result.sessionCode, tamper = false, session = result.sessionCode } = {}) {
  await revealAdd(page);
  await tid(page, 'expected-session').fill(expected);
  await tid(page, 'manual').click();
  await tid(page, 'add-booth').fill(String(result.booth));
  await tid(page, 'add-unit').fill(String(result.unit));
  for (const [post, cs] of Object.entries(result.counts)) {
    for (const [cand, n] of Object.entries(cs)) {
      await tid(page, `count-${post}-${cand}`).fill(String(tamper && post === 'pres' && cand === 'pres1' ? n + 1 : n));
    }
  }
  await tid(page, 'manual-ballots').fill(String(result.ballotsCast));
  await tid(page, 'manual-session').fill(session);
  await tid(page, 'manual-checksum').fill(result.checksum.toLowerCase());
  await tid(page, 'manual-submit').click();
  await addOutcome(page); // wait for this submission's outcome
}

test('manual entry of 4 booths gives final results', async ({ page }) => {
  await openCounting(page);
  await expect(tid(page, 'results')).toContainText('No booths counted yet');
  for (let booth = 1; booth <= 4; booth++) {
    await addManual(page, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
    await expect(tid(page, 'snack')).toContainText('Added');
    if (booth < 4) {
      await expect(tid(page, 'results')).toContainText('Provisional');
      await expect(tid(page, 'results')).not.toContainText('Winner');
    }
  }
  // every booth is in, but Final needs the officer's declaration
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await expect(tid(page, 'results')).not.toContainText('Winner');
  await expect(tid(page, 'print')).toHaveCount(0);
  await tid(page, 'declare-final').click();
  await tid(page, 'cancel-declare').click();
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await declare(page);
  await expect(tid(page, 'results').getByRole('heading', { name: 'Final' })).toBeVisible();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(5); // header + 4
  await page.reload();
  await expect(tid(page, 'results').getByRole('heading', { name: 'Final' })).toBeVisible();
  const row = tid(page, 'results').getByRole('row', { name: /^President Candidate A/ });
  await expect(row).toContainText('12');
  await expect(row).toContainText('Winner');
});

test('wrong checksum is refused', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }), { tamper: true });
  await expect(tid(page, 'add-message')).toContainText("don't match the checksum");
  const cid = (await tid(page, 'loaded-config-id').innerText()).trim();
  await expect(tid(page, 'manual-config-id')).toHaveText(cid);
  await expect(tid(page, 'add-message')).toContainText(`Config ID on the booth screen is ${cid}`);
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('session mismatch is flagged until accepted', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'CCC-DDD' }), { expected: 'AAA-BBB' });
  await expect(tid(page, 'add-message')).toContainText("Session code doesn't match the session sheet");
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await expect(tid(page, 'results')).toContainText('No booths counted yet');
  await tid(page, 'accept-flag').click();
  const row = tid(page, 'results').getByRole('row', { name: /^President Candidate A/ });
  await expect(row).toContainText('3');
  await expect(tid(page, 'booth-list')).toContainText('counted');
});

test('rejecting a flag removes the booth', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'CCC-DDD' }), { expected: 'AAA-BBB' });
  await tid(page, 'reject-flag').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('expected session code is mandatory', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }), { expected: '  ' });
  await expect(tid(page, 'add-message')).toContainText('session code');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('extra unit needs confirmation', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 2, unit: 1, sessionCode: 'K7P-42Q' }));
  await addManual(page, await makeResult({ booth: 2, unit: 2, sessionCode: 'M3N-55R' }));
  await expect(tid(page, 'add-message')).toContainText('Booth 2 already has a unit. Add this as an extra unit?');
  await tid(page, 'confirm-extra').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(3);
  const row = tid(page, 'results').getByRole('row', { name: /^President Candidate A/ });
  await expect(row).toContainText('6');
});

test('reload keeps the tally', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await addManual(page, await makeResult({ booth: 2, sessionCode: 'K7P-42R' }));
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(3);
  await page.reload();
  await expect(tid(page, 'loaded-config-id')).toBeVisible();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(3);
});

test('a tie is shown only when final', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) {
    await addManual(page, await makeResult({ booth, sessionCode: 'K7P-42Q', votes: [2, 2, 1] }));
  }
  await expect(tid(page, 'tie')).toHaveCount(0);
  await declare(page);
  await expect(tid(page, 'tie').first()).toContainText('President Candidate A');
  await expect(tid(page, 'tie').first()).toContainText('President Candidate B');
});

test('loading a different election asks before clearing results', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  const modified = fixtureText.replace('Student Council Election 2026', 'Another Election');
  const loadModified = async () => {
    await tid(page, 'change-election').click();
    await tid(page, 'config-text').fill(modified);
    await tid(page, 'load-config').click();
  };
  await loadModified();
  await expect(tid(page, 'add-message')).toContainText('This will clear 1 booth result(s) already entered. Continue?');
  await tid(page, 'cancel-replace-config').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  await expect(tid(page, 'loaded-config-id')).toBeVisible();
  await expect(tid(page, 'config-text')).toBeHidden(); // file box folded away again
  await expect(page.locator('.loaded-bar')).toContainText('Student Council Election 2026');
  await loadModified();
  await tid(page, 'confirm-replace-config').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
  await expect(page.locator('.loaded-bar')).toContainText('Another Election');
});

test('reloading the same election keeps the tally without asking', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await tid(page, 'change-election').click();
  await tid(page, 'load-config').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  await expect(page.getByTestId('confirm-replace-config')).toHaveCount(0);
});

async function typeCode(page, expected) {
  await revealAdd(page);
  await tid(page, 'expected-session').fill(expected);
}
const scan = async (page, result) => {
  await page.evaluate((t) => window.__evmTestScan(t), encodeResult(result));
  await addOutcome(page); // wait for this submission's outcome
};

test('scan with a blank expected session is refused', async ({ page }) => {
  await openCounting(page);
  await typeCode(page, '');
  await tid(page, 'scan').click();
  await expect(tid(page, 'add-message')).toContainText('session code from the session sheet');
  await expect(tid(page, 'scan-video')).toBeHidden(); // camera does not start without it
  await scan(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'add-message')).toContainText('session code');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('a scan takes booth and unit from the QR code and clears the form after', async ({ page }) => {
  await openCounting(page);
  await typeCode(page, 'K7P-42Q');
  await scan(page, await makeResult({ booth: 3, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'snack')).toContainText('Added booth 3 unit 1');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  await expect(tid(page, 'expected-session')).toHaveValue('');
});

test('a scan whose session code differs from the sheet is flagged', async ({ page }) => {
  await openCounting(page);
  await typeCode(page, 'K7P-42Q');
  await scan(page, await makeResult({ booth: 2, sessionCode: 'M3N-55R' }));
  await expect(tid(page, 'add-message')).toContainText("Session code doesn't match");
  await expect(tid(page, 'add-message')).toHaveClass(/alert-box/);
  await expect(tid(page, 'flag-card')).toBeVisible();
});

test('a failed save is reported and rolled back', async ({ page }) => {
  await openCounting(page);
  await page.evaluate(() => window.__evmTestFailNextSave());
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'add-message')).toContainText('Could not save this result. Do not reload. Call the returning officer.');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
  await tid(page, 'manual-submit').click(); // retry succeeds
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
});

const rows = (page) => tid(page, 'booth-list').getByRole('row');

test('manual session code typed in lower case without a dash is accepted', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }), { session: 'k7p42q', expected: 'k7p 42q' });
  await expect(tid(page, 'snack')).toContainText('Added booth 1 unit 1');
  await expect(tid(page, 'booth-list')).toContainText('K7P-42Q');
});

test('a bad manual session code is refused', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }), { session: 'K7P4' });
  await expect(tid(page, 'add-message')).toContainText('Type the session code shown on the booth screen');
  await expect(rows(page)).toHaveCount(0);
});

test('a missing unit blocks Final until marked lost', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: 'K7P-42Q' }));
  await declare(page);
  await expect(tid(page, 'results').getByRole('heading', { name: 'Final' })).toBeVisible();
  // a spare turns up after the declaration: back to provisional
  await addManual(page, await makeResult({ booth: 2, unit: 3, sessionCode: 'M3N-55R' }));
  await tid(page, 'confirm-extra').click();
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await expect(tid(page, 'missing-unit')).toContainText('Booth 2 unit 2 has no counted result');
  await tid(page, 'mark-lost-2-2').click();
  await tid(page, 'cancel-mark-lost').click();
  await expect(tid(page, 'missing-unit')).toHaveCount(1);
  await tid(page, 'mark-lost-2-2').click();
  await expect(tid(page, 'add-message')).toContainText('as lost? Its votes will not be counted.');
  await tid(page, 'confirm-mark-lost').click();
  await expect(tid(page, 'missing-unit')).toHaveCount(0);
  await declare(page);
  await expect(tid(page, 'results').getByRole('heading', { name: 'Final' })).toBeVisible();
  await expect(tid(page, 'lost-units')).toContainText('Booth 2 unit 2');
  await page.reload();
  await expect(tid(page, 'lost-units')).toContainText('Booth 2 unit 2');
});

test('two devices sealed with the same unit are flagged, not refused', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 2, unit: 1, sessionCode: 'K7P-42Q' }));
  await addManual(page, await makeResult({ booth: 2, unit: 1, sessionCode: 'M3N-55R' }));
  await expect(tid(page, 'add-message')).toContainText('Booth 2 unit 1 already has a result with a different session code');
  await expect(tid(page, 'flag-card')).toContainText('Two devices may have been sealed with the same unit number');
  await expect(tid(page, 'flag-expected')).toHaveText('M3N-55R');
  await expect(tid(page, 'flag-received')).toHaveText('M3N-55R');
  await expect(rows(page)).toHaveCount(3);
  await tid(page, 'accept-flag').click();
  await expect(tid(page, 'booth-list')).not.toContainText('flagged');
  const row = tid(page, 'results').getByRole('row', { name: /^President Candidate A/ });
  await expect(row).toContainText('6');
  // the exact same result again is a duplicate
  await addManual(page, await makeResult({ booth: 2, unit: 1, sessionCode: 'M3N-55R' }));
  await expect(tid(page, 'add-message')).toContainText('has already been added');
});

test('flag card shows expected and received session codes', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'CCC-DDD' }), { expected: 'aaa-bbb' });
  await expect(tid(page, 'flag-expected')).toHaveText('AAA-BBB');
  await expect(tid(page, 'flag-received')).toHaveText('CCC-DDD');
});

test('start a new count clears results but keeps the election; change role only when empty', async ({ page }) => {
  await openCounting(page);
  await expect(tid(page, 'change-role')).toBeVisible();
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'change-role')).toHaveCount(0);
  await tid(page, 'new-count').click();
  await expect(tid(page, 'add-message')).toContainText('This clears 1 booth result(s) and all expected session codes. Continue?');
  await tid(page, 'cancel-new-count').click();
  await expect(rows(page)).toHaveCount(2);
  await tid(page, 'new-count').click();
  await tid(page, 'confirm-new-count').click();
  await expect(tid(page, 'booth-list-empty')).toBeVisible();
  await expect(page.locator('.loaded-bar')).toContainText('Student Council Election 2026');
  // the same booth and unit can be added again
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'snack')).toContainText('Added booth 1 unit 1');
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  await tid(page, 'new-count').click();
  await tid(page, 'confirm-new-count').click();
  await tid(page, 'change-role').click();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await page.reload();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await pickRole(page, 'role-counting');
  await expect(tid(page, 'loaded-config-id')).toHaveCount(0); // election file was cleared too
  await expect(tid(page, 'config-text')).toBeVisible();
});

test('printed record has a header, session codes and signature lines', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
  await declare(page);
  await expect(tid(page, 'print-header')).toBeHidden();
  await expect(tid(page, 'signatures')).toBeHidden();
  const cid = (await tid(page, 'loaded-config-id').innerText()).trim();
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await expect(tid(page, 'print-header')).toBeVisible();
  await expect(tid(page, 'print-header')).toContainText('Student Council Election 2026');
  await expect(tid(page, 'print-header')).toContainText(`Config ID: ${cid}`);
  await expect(tid(page, 'print-header')).toContainText('Printed on:');
  await expect(tid(page, 'signatures')).toContainText('Returning officer');
  await expect(tid(page, 'signatures')).not.toContainText('agent');
  await expect(tid(page, 'booth-list')).toContainText('K7P-42T');
  await expect(tid(page, 'expected-session')).toBeHidden();
  await expect(tid(page, 'declare-card')).toHaveCount(0);
  await expect(tid(page, 'add-message')).toBeHidden();
  await expect(tid(page, 'print')).toBeHidden();
  await expect(tid(page, 'new-count')).toBeHidden();
  const stored = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('evm', 1);
    req.onsuccess = () => {
      const g = req.result.transaction('kv').objectStore('kv').get('tally');
      g.onsuccess = () => resolve(JSON.stringify(g.result));
    };
  }));
  expect(stored).not.toMatch(/Printed|20\d\d-\d\d|\d{1,2}\/\d{1,2}\/\d{2,4}/);
});

test('a spare waiting for "Add as extra unit" blocks and undoes the declaration', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: 'K7P-42Q' }));
  // the spare is scanned before declaring: no declaring until it is decided
  await revealAdd(page);
  await tid(page, 'expected-session').fill('M3N-55R');
  await scan(page, await makeResult({ booth: 2, unit: 2, sessionCode: 'M3N-55R' }));
  await expect(tid(page, 'confirm-extra')).toBeVisible();
  await expect(tid(page, 'declare-final')).toHaveCount(0);
  await tid(page, 'cancel-extra').click();
  await expect(tid(page, 'declare-final')).toBeVisible();
  await declare(page);
  await expect(tid(page, 'results').getByRole('heading', { name: 'Final' })).toBeVisible();
  // the spare turns up after declaring: back to provisional, even if the officer cancels
  await revealAdd(page);
  await tid(page, 'expected-session').fill('M3N-55R');
  await scan(page, await makeResult({ booth: 2, unit: 2, sessionCode: 'M3N-55R' }));
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await expect(tid(page, 'print')).toHaveCount(0);
  await tid(page, 'cancel-extra').click();
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await page.reload();
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
});

test('a provisional printout says so and has no signature lines', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await expect(tid(page, 'print-header')).toContainText('PROVISIONAL: not the official result');
  await expect(tid(page, 'signatures')).toBeHidden();
});

test('a missing session code does not hide a half-typed manual form', async ({ page }) => {
  await openCounting(page);
  await tid(page, 'manual').click();
  await tid(page, 'add-booth').fill('2');
  await tid(page, 'scan').click();
  await expect(tid(page, 'add-booth')).toHaveValue('2');
  await expect(tid(page, 'add-booth')).toBeVisible();
});

// The counting table hears a ding when a booth's QR code is read and its result is added, and nothing when the
// result is refused, so the officer can look away from the screen while holding up the next phone.
test('a scanned result that is added dings; a refused one does not', async ({ page }) => {
  await page.addInitScript(() => {
    window.__tones = [];
    class FakeAudioContext {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() {
        const osc = { type: '', frequency: { value: 0 }, connect() {}, stop() {} };
        osc.start = () => window.__tones.push(osc.frequency.value);
        return osc;
      }
    }
    window.AudioContext = FakeAudioContext;
    window.webkitAudioContext = FakeAudioContext;
  });
  await openCounting(page);
  const result = await makeResult({ booth: 1, sessionCode: 'K7P-42Q' });

  await typeCode(page, 'K7P-42Q');
  await page.evaluate(() => window.__evmTestScan('not a booth result')); // a damaged code: refused
  await addOutcome(page);
  await expect(tid(page, 'snack')).not.toContainText('Added');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__tones)).toEqual([]);

  await typeCode(page, 'K7P-42Q');
  await scan(page, result);
  await expect(tid(page, 'snack')).toContainText('Added booth 1 unit 1');
  await expect.poll(() => page.evaluate(() => window.__tones.length)).toBeGreaterThan(0);
  const tones = await page.evaluate(() => window.__tones);
  expect(tones.every((f) => f !== 1000)).toBe(true); // not the booth's vote beep
});
