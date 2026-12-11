import { test, expect } from '@playwright/test';
import { makeResult, fixtureText } from './helpers.js';
import { encodeResult } from '../src/result.js';

const tid = (page, id) => page.getByTestId(id);

async function openCounting(page) {
  await page.goto('/');
  await tid(page, 'role-counting').click();
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await expect(tid(page, 'config-id')).toBeVisible();
}

async function addManual(page, result, { expected = result.sessionCode, tamper = false } = {}) {
  await tid(page, 'add-booth').fill(String(result.booth));
  await tid(page, 'add-unit').fill(String(result.unit));
  await tid(page, 'expected-session').fill(expected);
  await tid(page, 'manual').click();
  for (const [post, cs] of Object.entries(result.counts)) {
    for (const [cand, n] of Object.entries(cs)) {
      await tid(page, `count-${post}-${cand}`).fill(String(tamper && post === 'pres' && cand === 'pres1' ? n + 1 : n));
    }
  }
  await tid(page, 'manual-ballots').fill(String(result.ballotsCast));
  await tid(page, 'manual-session').fill(result.sessionCode);
  await tid(page, 'manual-checksum').fill(result.checksum.toLowerCase());
  await tid(page, 'manual-submit').click();
}

test('manual entry of 4 booths gives final results', async ({ page }) => {
  await openCounting(page);
  await expect(tid(page, 'results')).toContainText('No booths counted yet');
  for (let booth = 1; booth <= 4; booth++) {
    await addManual(page, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
    await expect(tid(page, 'add-message')).toContainText('Added');
    if (booth < 4) {
      await expect(tid(page, 'results')).toContainText('Provisional');
      await expect(tid(page, 'results')).not.toContainText('Winner');
    }
  }
  await expect(tid(page, 'results').getByRole('heading', { name: 'Final' })).toBeVisible();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(5); // header + 4
  const row = tid(page, 'results').getByRole('row', { name: /^President Candidate A/ });
  await expect(row).toContainText('12');
  await expect(row).toContainText('Winner');
});

test('wrong checksum is refused', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }), { tamper: true });
  await expect(tid(page, 'add-message')).toContainText("don't match the checksum");
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('session mismatch is flagged until accepted', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'CCC-DDD' }), { expected: 'AAA-BBB' });
  await expect(tid(page, 'add-message')).toContainText("Session code doesn't match what agents recorded");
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
  await expect(tid(page, 'config-id')).toBeVisible();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(3);
});

test('a tie is shown only when final', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) {
    await addManual(page, await makeResult({ booth, sessionCode: 'K7P-42Q', votes: [2, 2, 1] }));
  }
  await expect(tid(page, 'tie').first()).toContainText('President Candidate A');
  await expect(tid(page, 'tie').first()).toContainText('President Candidate B');
});

test('loading a different election asks before clearing results', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  const modified = fixtureText.replace('Student Council Election 2026', 'Another Election');
  const loadModified = async () => {
    await tid(page, 'config-text').fill(modified);
    await tid(page, 'load-config').click();
  };
  await loadModified();
  await expect(tid(page, 'add-message')).toContainText('This will clear 1 booth result(s) already entered. Continue?');
  await tid(page, 'cancel-replace-config').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  await expect(tid(page, 'election-name')).toHaveText('Student Council Election 2026');
  await loadModified();
  await tid(page, 'confirm-replace-config').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
  await expect(tid(page, 'election-name')).toHaveText('Another Election');
});

test('reloading the same election keeps the tally without asking', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await tid(page, 'load-config').click();
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
  await expect(page.getByTestId('confirm-replace-config')).toHaveCount(0);
});

async function typeHeader(page, booth, unit, expected) {
  await tid(page, 'add-booth').fill(booth);
  await tid(page, 'add-unit').fill(unit);
  await tid(page, 'expected-session').fill(expected);
}
const scan = (page, result) => page.evaluate((t) => window.__evmTestScan(t), encodeResult(result));

test('scan with a blank expected session is refused', async ({ page }) => {
  await openCounting(page);
  await typeHeader(page, '1', '1', '');
  await scan(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'add-message')).toContainText('session code');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('scan for a different booth than typed is refused', async ({ page }) => {
  await openCounting(page);
  await typeHeader(page, '1', '1', 'K7P-42Q');
  await scan(page, await makeResult({ booth: 2, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'add-message')).toContainText('This QR is for Booth 2 unit 1, but you entered Booth 1 unit 1.');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(0);
});

test('scan with matching booth and expected session is added', async ({ page }) => {
  await openCounting(page);
  await typeHeader(page, '3', '1', 'K7P-42Q');
  await scan(page, await makeResult({ booth: 3, sessionCode: 'K7P-42Q' }));
  await expect(tid(page, 'add-message')).toContainText('Added');
  await expect(tid(page, 'booth-list').getByRole('row')).toHaveCount(2);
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
