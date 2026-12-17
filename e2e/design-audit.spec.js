import { test, expect } from '@playwright/test';
import { makeResult, fixtureText, pickRole, addOutcome } from './helpers.js';

const tid = (page, id) => page.getByTestId(id);
const css = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);

async function enterPin(page, pin) {
  for (const d of pin) await tid(page, `pin-${d}`).click();
  await tid(page, 'pin-ok').click();
}

async function setupBooth(page) {
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await tid(page, 'do-setup').click();
  await tid(page, 'recovery-ack').check();
  await tid(page, 'recovery-done').click();
}

async function openCounting(page) {
  await page.goto('/');
  await pickRole(page, 'role-counting');
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await expect(tid(page, 'loaded-config-id')).toBeVisible();
}

async function addManual(page, result, { expected = result.sessionCode, session = result.sessionCode } = {}) {
  await tid(page, 'expected-session').fill(expected);
  await tid(page, 'manual').click();
  await tid(page, 'add-booth').fill(String(result.booth));
  await tid(page, 'add-unit').fill(String(result.unit));
  for (const [post, cs] of Object.entries(result.counts)) {
    for (const [cand, n] of Object.entries(cs)) await tid(page, `count-${post}-${cand}`).fill(String(n));
  }
  await tid(page, 'manual-ballots').fill(String(result.ballotsCast));
  await tid(page, 'manual-session').fill(session);
  await tid(page, 'manual-checksum').fill(result.checksum.toLowerCase());
  await tid(page, 'manual-submit').click();
  await addOutcome(page); // wait for this submission's outcome
}

test('flag card: Accept and Reject have equal visual weight', async ({ page }) => {
  await openCounting(page);
  // session code in the result differs from the one typed from the sheet: flagged
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }), { expected: 'ZZZ-999' });
  await expect(tid(page, 'flag-card')).toBeVisible();
  const accept = tid(page, 'accept-flag');
  const reject = tid(page, 'reject-flag');
  // Reject is outlined red with a warning icon, Accept outlined navy: same fill, same outline weight, same size
  for (const prop of ['backgroundColor', 'borderTopWidth', 'minHeight', 'fontWeight', 'fontSize']) {
    expect(await css(accept, prop)).toBe(await css(reject, prop));
  }
  expect(await css(accept, 'borderTopColor')).toBe('rgb(7, 30, 56)');
  expect(await css(reject, 'borderTopColor')).toBe('rgb(198, 40, 40)');
  expect(await css(accept, 'backgroundColor')).toBe('rgb(255, 255, 255)');
});

test('recorded screen: big tick, title bar at the very top', async ({ page }) => {
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  for (const post of ['pres', 'vp', 'gensec', 'treas']) {
    await tid(page, `candidate-${post}1`).click();
    await tid(page, 'next').click();
  }
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
  const tick = page.locator('.recorded svg.tick');
  await expect(tick).toBeVisible();
  await expect(tick).toHaveAttribute('aria-hidden', 'true');
  const box = await tick.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(140);
  const bar = await page.locator('.recorded > h1').boundingBox();
  expect(Math.abs(bar.y)).toBeLessThan(2);
  expect(box.y).toBeGreaterThan(bar.y + bar.height);
  await expect(page.getByText('Thank you. You may leave the booth.')).toBeVisible();
  expect(parseFloat(await css(page.getByText('Thank you. You may leave the booth.'), 'fontSize'))).toBeGreaterThanOrEqual(1.3 * 18);
});

test('after declaring, Final leads and the add form is folded away', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: 'K7P-42Q' }));
  // not declared: the form is first
  const y = async (loc) => (await loc.boundingBox()).y;
  await expect(tid(page, 'expected-session')).toBeVisible();
  expect(await y(tid(page, 'expected-session'))).toBeLessThan(await y(tid(page, 'results')));
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
  const finalHeading = tid(page, 'results').getByRole('heading', { name: 'Final' });
  await expect(finalHeading).toBeVisible();
  await expect(page.getByText('Final result declared. Print it and have it signed.')).toBeVisible();
  await expect(tid(page, 'expected-session')).toBeHidden();
  const order = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="results"]');
    const b = document.querySelector('.add-result');
    return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);
  await expect(tid(page, 'print')).toBeVisible();
  await tid(page, 'add-another').click();
  await expect(tid(page, 'expected-session')).toBeVisible();
  await expect(tid(page, 'add-another')).toBeHidden();
  // adding a result still un-declares
  await addManual(page, await makeResult({ booth: 2, unit: 3, sessionCode: 'M3N-55R' }));
  await tid(page, 'confirm-extra').click();
  await expect(tid(page, 'results').getByRole('heading', { name: 'Provisional' })).toBeVisible();
  await expect(tid(page, 'expected-session')).toBeVisible();
});

test('mock screen: Erase this device is red and apart, Seal is the main step', async ({ page }) => {
  await setupBooth(page);
  const erase = tid(page, 'erase-device');
  expect(await css(erase, 'color')).toBe('rgb(198, 40, 40)');
  expect(await css(erase, 'borderTopColor')).toBe('rgb(198, 40, 40)');
  expect(await css(erase, 'backgroundColor')).toBe('rgb(255, 255, 255)');
  expect(await css(tid(page, 'seal'), 'backgroundColor')).toBe('rgb(7, 30, 56)');
  expect(await css(tid(page, 'show-mock-tally'), 'backgroundColor')).toBe('rgb(255, 255, 255)');
  const seal = await tid(page, 'seal').boundingBox();
  const e = await erase.boundingBox();
  expect(e.y - (seal.y + seal.height)).toBeGreaterThanOrEqual(32);
  // same size class as "Officer: Start a Vote" (the long label may wrap to a second line on a phone)
  expect(await css(tid(page, 'seal'), 'fontSize')).toBe(await css(tid(page, 'officer-unlock'), 'fontSize'));
  expect(await css(tid(page, 'seal'), 'minHeight')).toBe(await css(tid(page, 'officer-unlock'), 'minHeight'));
});

test('PIN lock: OK looks held back, digits stay usable, and the countdown is large', async ({ page }) => {
  await page.clock.install();
  await setupBooth(page);
  await tid(page, 'officer-unlock').click();
  const key = tid(page, 'pin-5');
  expect(await css(key, 'backgroundColor')).toBe('rgb(255, 255, 255)');
  for (let i = 0; i < 5; i++) await enterPin(page, '1111');
  const msg = tid(page, 'pin-error');
  await expect(msg).toContainText('Too many wrong PINs');
  expect(await css(key, 'backgroundColor')).toBe('rgb(255, 255, 255)'); // digits can still be typed during the lock
  await key.click();
  expect(await css(tid(page, 'pin-ok'), 'backgroundColor')).toBe('rgb(221, 221, 221)'); // OK stays held back even with a digit typed
  expect(await css(tid(page, 'pin-ok'), 'cursor')).toBe('not-allowed');
  await tid(page, 'pin-back').click();
  expect(parseFloat(await css(msg, 'fontSize'))).toBeGreaterThanOrEqual(1.4 * 18);
  expect(await css(msg, 'textAlign')).toBe('center');
  await page.clock.runFor(31_000);
  await expect(msg).toHaveText('You can try again now.');
  expect(await css(key, 'backgroundColor')).toBe('rgb(255, 255, 255)');
});

test('Start a new count sits after the results, in red', async ({ page }) => {
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  const btn = tid(page, 'new-count');
  const after = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="results"]');
    const b = document.querySelector('[data-testid="new-count"]');
    return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after).toBe(true);
  expect(await css(btn, 'color')).toBe('rgb(198, 40, 40)');
  expect(await css(btn, 'backgroundColor')).toBe('rgb(255, 255, 255)');
  await btn.click();
  await expect(tid(page, 'confirm-new-count')).toBeVisible();
});
