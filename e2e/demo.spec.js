import { test, expect } from '@playwright/test';

const tid = (page, id) => page.getByTestId(id);
const POSTS = ['p1', 'p2', 'p3', 'p4'];

async function startDemo(page) {
  await page.clock.install();
  await page.goto('/');
  await tid(page, 'welcome-demo').click();
  await expect(tid(page, 'demo-banner')).toHaveText('DEMO – not a real vote');
}

// Unlocks with the filled-in officer PIN and casts one ballot (first name for each post).
async function voteOnce(page) {
  await tid(page, 'officer-unlock').click();
  await expect(tid(page, 'pin-dots')).toHaveText('●●●●');
  await expect(page.getByText("Demo: the officer's PIN is filled in. Tap OK.")).toBeVisible();
  await tid(page, 'pin-ok').click();
  await expect(tid(page, 'demo-narration')).toContainText('Pick one name for each post, check, and cast.');
  for (const post of POSTS) {
    await tid(page, `candidate-${post}c1`).click();
    await tid(page, 'next').click();
  }
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
}

const resultsHeading = (page) => tid(page, 'results').locator('h2').first();

// Steps 1 to 5 of the demo, ending with the cheat caught.
async function wholeDemo(page) {
  await expect(tid(page, 'demo-narration')).toContainText('writes this session code on the session sheet.');
  await expect(tid(page, 'ballots-cast')).toHaveText('0');
  await voteOnce(page);
  await page.clock.runFor(61_000);
  await expect(tid(page, 'ballots-cast')).toHaveText('1');
  await expect(tid(page, 'demo-narration')).toContainText('Vote again as another student');
  await tid(page, 'demo-more-voters').click();
  await expect(tid(page, 'ballots-cast')).toHaveText('21');
  await tid(page, 'demo-close-booth').click();
  await expect(tid(page, 'result-qr')).toBeVisible();
  await expect(tid(page, 'ballots-cast')).toHaveText('21');
  await expect(tid(page, 'demo-narration')).toContainText('At the counting table this QR code is scanned in seconds.');
  await tid(page, 'demo-to-counting').click();
  await expect(tid(page, 'demo-narration')).toContainText("Every booth's result is combined in minutes, not hours.");
  await expect(tid(page, 'booth-list').locator('tbody tr')).toHaveCount(3);
  // The demo's counting screen has no way to wipe the walkthrough: Exit demo is the way out.
  await expect(tid(page, 'new-count')).toHaveCount(0);
  await expect(tid(page, 'change-election')).toHaveCount(0);
  await expect(tid(page, 'change-role')).toHaveCount(0);
  await tid(page, 'demo-handover').click();
  await expect(tid(page, 'snack')).toContainText('Added booth 1 unit 1');
  await expect(tid(page, 'demo-narration')).toContainText('The officer checks the session sheet for spare phones, then declares the result.');
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
  await expect(resultsHeading(page)).toHaveText('Final');
  await expect(tid(page, 'demo-narration')).toContainText('Now replay the day');
  await tid(page, 'demo-cheat').click();
  await expect(tid(page, 'add-message')).toContainText("Session code doesn't match the session sheet");
  await expect(tid(page, 'flag-card')).toBeVisible();
  await expect(resultsHeading(page)).toHaveText('Provisional');
  await expect(tid(page, 'demo-narration')).toContainText('It is not counted until the officer decides.');
}

// Every key and value of a database, read in the page. Only called once the app has opened `evm` itself.
function dumpDb(page, name) {
  return page.evaluate((dbName) => new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) { db.close(); resolve({ stores: [] }); return; }
      const tx = db.transaction('kv', 'readonly');
      const keys = tx.objectStore('kv').getAllKeys();
      const values = tx.objectStore('kv').getAll();
      tx.oncomplete = () => {
        db.close();
        resolve({ stores: [...db.objectStoreNames], keys: keys.result, values: JSON.stringify(values.result) });
      };
    };
  }), name);
}

test('the whole demo: vote, count, declare, then the cheat is caught', async ({ page }) => {
  await startDemo(page);
  await expect(tid(page, 'demo-exit')).toBeVisible();
  await wholeDemo(page);
  await tid(page, 'demo-guide').click();
  await expect(page.getByRole('heading', { name: 'How to Run the Real Election' })).toBeVisible();
  await expect(tid(page, 'demo-banner')).toBeVisible();
  await tid(page, 'demo-again').click();
  await expect(tid(page, 'demo-narration')).toContainText('writes this session code on the session sheet.');
  await expect(tid(page, 'ballots-cast')).toHaveText('0');
  await tid(page, 'demo-exit').click();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
});

test('a full demo leaves the real election untouched', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  const before = await dumpDb(page, 'evm');
  await tid(page, 'welcome-demo').click();
  await wholeDemo(page);
  await tid(page, 'demo-exit').click();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  const after = await dumpDb(page, 'evm');
  expect(after).toEqual(before);
  expect(after.keys ?? []).not.toContain('role');
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(names).not.toContain('evm-demo');
});

test('exit mid-ballot leaves nothing running', async ({ page }) => {
  await startDemo(page);
  await tid(page, 'officer-unlock').click();
  await tid(page, 'pin-ok').click();
  await expect(tid(page, 'candidate-p1c1')).toBeVisible();
  await tid(page, 'demo-exit').click();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await page.clock.runFor(120_000);
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await expect(page.locator('[data-testid^="candidate-"]')).toHaveCount(0);
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(names).not.toContain('evm-demo');
});

test('exit while the officer PIN pad is up leaves nothing running', async ({ page }) => {
  await startDemo(page);
  await tid(page, 'officer-menu').click();
  await expect(tid(page, 'pin-ok')).toBeVisible();
  await tid(page, 'demo-exit').click();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await page.clock.runFor(120_000);
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await expect(tid(page, 'pin-ok')).toHaveCount(0);
});

test('reload mid-demo returns to welcome', async ({ page }) => {
  await startDemo(page);
  await voteOnce(page);
  await page.reload();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await tid(page, 'welcome-demo').click();
  await expect(tid(page, 'ballots-cast')).toHaveText('0');
});

test('double-tapping demo buttons acts once', async ({ page }) => {
  await startDemo(page);
  await voteOnce(page);
  await expect(tid(page, 'demo-more-voters')).toBeVisible();
  await tid(page, 'demo-more-voters').dblclick();
  await expect(tid(page, 'ballots-cast')).toHaveText('21');
  await tid(page, 'demo-close-booth').dblclick();
  await expect(tid(page, 'result-qr')).toBeVisible();
  await expect(tid(page, 'ballots-cast')).toHaveText('21');
  await tid(page, 'demo-to-counting').dblclick();
  await expect(tid(page, 'demo-handover')).toBeVisible();
  await tid(page, 'demo-handover').dblclick();
  await expect(tid(page, 'snack')).toContainText('Added booth 1 unit 1');
  const rows = tid(page, 'booth-list').locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ has: page.locator('td:first-child', { hasText: /^1$/ }) })).toHaveCount(1);
});

test('the demo works offline', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await tid(page, 'welcome-demo').click();
  await expect(tid(page, 'demo-banner')).toBeVisible();
  await voteOnce(page);
  await expect(tid(page, 'demo-more-voters')).toBeVisible();
});

async function inViewport(page, locator) {
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  return !!box && box.y >= 0 && box.y + box.height <= vp.height;
}

test('after the handover and the cheat the narration is in view', async ({ page }) => {
  await startDemo(page);
  await voteOnce(page);
  await tid(page, 'demo-close-booth').click();
  await tid(page, 'demo-to-counting').click();
  await tid(page, 'demo-handover').click();
  await expect(tid(page, 'snack')).toContainText('Added booth 1 unit 1');
  await expect(tid(page, 'demo-narration')).toContainText('Scroll down and tap Declare Final Result.');
  await expect.poll(() => inViewport(page, tid(page, 'demo-narration').locator('p.demo-text'))).toBe(true);
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
  await expect(tid(page, 'demo-cheat')).toBeVisible();
  await tid(page, 'demo-cheat').click();
  await expect(tid(page, 'flag-card')).toBeVisible();
  await expect.poll(() => inViewport(page, tid(page, 'demo-guide'))).toBe(true);
  await expect(tid(page, 'demo-narration')).toContainText('Reject it if no one can explain the new code.');
});

test('a demo printout is marked as a demo', async ({ page }) => {
  await startDemo(page);
  await voteOnce(page);
  await tid(page, 'demo-close-booth').click();
  await tid(page, 'demo-to-counting').click();
  const mark = tid(page, 'print-demo-mark');
  await expect(mark).toHaveText('DEMO – not a real vote');
  await expect(mark).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(mark).toBeVisible();
});

test('the demo Officer Menu has its close PIN filled in and can close the poll', async ({ page }) => {
  await startDemo(page);
  await tid(page, 'officer-menu').click();
  await expect(tid(page, 'pin-dots')).toHaveText('●●●●');
  await expect(page.getByText("Demo: the officer's close PIN is filled in. Tap OK.")).toBeVisible();
  await tid(page, 'pin-ok').click();
  await expect(page.getByRole('heading', { name: 'Officer Menu' })).toBeVisible();
  // Changing the unlock PIN would break the demo's filled-in PIN, so the demo leaves it out.
  await expect(tid(page, 'change-pin')).toHaveCount(0);
  await tid(page, 'close-poll').click();
  await tid(page, 'confirm-close').click();
  await expect(tid(page, 'result-qr')).toBeVisible();
  await expect(tid(page, 'demo-narration')).toContainText('At the counting table this QR code is scanned in seconds.');
});

// The demo's posts have 3, 3, 2 and 3 names, so X = 3. Back and Next sit just below row X + 1 on every post:
// in the same place each time, with one empty row's space under the longest list.
test('Back and Next stay in the same place on every post, one row below the longest list', async ({ page }) => {
  await startDemo(page);
  await tid(page, 'officer-unlock').click();
  await tid(page, 'pin-ok').click();
  const tops = [];
  for (const post of POSTS) {
    const names = page.locator('[role="radiogroup"] .candidate');
    const count = await names.count();
    const first = await names.first().boundingBox();
    const last = await names.last().boundingBox();
    const next = await tid(page, 'next').boundingBox();
    tops.push(Math.round(next.y));
    const row = first.height + 12;
    if (count === 3) expect(next.y - (last.y + last.height)).toBeGreaterThanOrEqual(row);
    await tid(page, `candidate-${post}c1`).click();
    await tid(page, 'next').click();
  }
  for (const t of tops) expect(Math.abs(t - tops[0])).toBeLessThanOrEqual(1);
});

test('Cast My Vote sits exactly where Next sits on the ballot', async ({ page }) => {
  await startDemo(page);
  await tid(page, 'officer-unlock').click();
  await tid(page, 'pin-ok').click();
  let next;
  for (const post of POSTS) {
    next = await tid(page, 'next').boundingBox();
    await tid(page, `candidate-${post}c1`).click();
    await tid(page, 'next').click();
  }
  await expect(page.getByRole('heading', { name: 'Check Your Choices' })).toBeVisible();
  const cast = await tid(page, 'cast').boundingBox();
  expect(Math.abs(cast.y - next.y)).toBeLessThanOrEqual(1);
  // and changing a choice from the review screen brings Next back to the same place
  await tid(page, 'review-p3').click();
  const again = await tid(page, 'next').boundingBox();
  expect(Math.abs(again.y - next.y)).toBeLessThanOrEqual(1);
});
