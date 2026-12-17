import { test, expect } from '@playwright/test';
import { makeResult, fixtureText, pickRole, addOutcome } from './helpers.js';

const tid = (page, id) => page.getByTestId(id);
const POSTS = ['pres', 'vp', 'gensec', 'treas'];

async function enterPin(page, pin) {
  for (const d of pin) await tid(page, `pin-${d}`).click();
  await tid(page, 'pin-ok').click();
}

// Booth with the fixture loaded, PINs set, recovery code acknowledged: lands on the mock poll.
async function setupBooth(page) {
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
}
async function finishSetup(page) {
  await tid(page, 'do-setup').click();
  await tid(page, 'recovery-ack').check();
  await tid(page, 'recovery-done').click();
}

async function sealBooth(page) {
  await tid(page, 'reset-mock').click();
  await enterPin(page, '9876');
  await expect(page.getByText('All counts are zero')).toBeVisible();
  await tid(page, 'seal').click();
  await tid(page, 'seal-booth').selectOption('1');
  await tid(page, 'seal-next').click();
  await enterPin(page, '9876');
  await expect(tid(page, 'session-code')).toBeVisible();
}

async function openCounting(page) {
  await page.goto('/');
  await pickRole(page, 'role-counting');
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await expect(tid(page, 'loaded-config-id')).toBeVisible();
}

async function addManual(page, result) {
  if (await tid(page, 'add-another').isVisible()) await tid(page, 'add-another').click();
  await tid(page, 'expected-session').fill(result.sessionCode);
  await tid(page, 'manual').click();
  await tid(page, 'add-booth').fill(String(result.booth));
  await tid(page, 'add-unit').fill(String(result.unit));
  for (const [post, cs] of Object.entries(result.counts)) {
    for (const [cand, n] of Object.entries(cs)) await tid(page, `count-${post}-${cand}`).fill(String(n));
  }
  await tid(page, 'manual-ballots').fill(String(result.ballotsCast));
  await tid(page, 'manual-session').fill(result.sessionCode);
  await tid(page, 'manual-checksum').fill(result.checksum.toLowerCase());
  await tid(page, 'manual-submit').click();
  await addOutcome(page); // wait for this submission's outcome
}

const css = (page, selector, prop) => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p], prop);

// Returns the visible text elements whose contrast against their background is too low.
function lowContrast(page) {
  return page.evaluate(() => {
    const parse = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el) => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c.length === 3 || c[3] > 0) return c;
      }
      return [255, 255, 255];
    };
    const bad = [];
    for (const el of document.body.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') continue;
      const fg = parse(cs.color);
      const [l1, l2] = [lum(fg), lum(bgOf(el))].sort((a, b) => b - a);
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) bad.push(`${el.tagName}.${el.className} "${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
    }
    return bad;
  });
}

test('screens use the portal look', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1').first()).toBeVisible();
  expect(await css(page, 'body', 'backgroundColor')).toBe('rgb(255, 255, 255)');
  expect(await css(page, 'h1', 'backgroundColor')).toBe('rgb(156, 35, 27)');
  expect(await css(page, 'h1', 'color')).toBe('rgb(255, 255, 255)');
  const font = await css(page, 'h1', 'fontFamily');
  expect(font).not.toContain('Georgia');
  expect(font).toContain('system-ui');
});

test('the mock-poll banner is a navy strip', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  await expect(page.locator('.banner')).toBeVisible();
  expect(await css(page, '.banner', 'backgroundColor')).toBe('rgb(7, 30, 56)');
  expect(await css(page, '.banner', 'color')).toBe('rgb(255, 255, 255)');
});

// The title bar spans the full viewport width and sits flush at the top.
async function expectFullBleedBar(page) {
  const box = await page.locator('h1').first().boundingBox();
  const width = page.viewportSize().width;
  expect(Math.abs(box.y)).toBeLessThan(1);
  expect(Math.abs(box.x)).toBeLessThan(1);
  expect(Math.abs(box.width - width)).toBeLessThan(1);
}

test('the title bar is full width and first, even under a banner', async ({ page, browser }) => {
  await setupBooth(page);
  await finishSetup(page);
  await expect(page.locator('.banner')).toBeVisible();
  await expectFullBleedBar(page);
  const bar = await page.locator('h1').first().boundingBox();
  const banner = await page.locator('.banner').boundingBox();
  expect(banner.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const wide = await ctx.newPage();
  await openCounting(wide);
  await expectFullBleedBar(wide);
  await ctx.close();
});

test('a winner row is tinted and tagged', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
  await expect(page.locator('tr.winner td').first()).toBeVisible();
  expect(await css(page, 'tr.winner td', 'backgroundColor')).toBe('rgb(231, 236, 243)');
  await expect(page.locator('tr.winner').first().getByText('Winner')).toBeVisible();
  expect(await lowContrast(page)).toEqual([]);
  await ctx.close();
});

test('a selected candidate is outlined in navy', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await tid(page, 'candidate-pres1').click();
  await expect(tid(page, 'candidate-pres1')).toHaveAttribute('aria-checked', 'true');
  const chosen = tid(page, 'candidate-pres1');
  expect(await chosen.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(231, 236, 243)');
  expect(await chosen.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(7, 30, 56)');
});

test('the focus ring shows on navy and white', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  const ring = async (id) => {
    await tid(page, id).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(tid(page, id)).toBeFocused();
    const shadow = await tid(page, id).evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow, id).toContain('rgb(7, 30, 56)');
    expect(shadow, id).toContain('rgb(255, 255, 255)');
  };
  await ring('officer-unlock'); // navy button
  await sealBooth(page);
  await ring('officer-menu'); // white button
});

test('disabled Next looks different from Back', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await tid(page, 'candidate-pres1').click();
  await tid(page, 'next').click();
  // post 2, nothing chosen yet: Back is enabled, Next is disabled
  await expect(tid(page, 'next')).toBeDisabled();
  await expect(tid(page, 'back')).toBeEnabled();
  const bg = (id) => tid(page, id).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg('next')).not.toBe(await bg('back'));
  expect(await tid(page, 'back').evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
});

test('the demo is a white page, even on its counting step', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await tid(page, 'welcome-demo').click();
  await tid(page, 'officer-unlock').click();
  await tid(page, 'pin-ok').click();
  for (const p of ['p1', 'p2', 'p3', 'p4']) {
    await tid(page, `candidate-${p}c1`).click();
    await tid(page, 'next').click();
  }
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
  await page.clock.runFor(61_000);
  await tid(page, 'demo-more-voters').click();
  await tid(page, 'demo-close-booth').click();
  await tid(page, 'demo-to-counting').click();
  await expect(tid(page, 'booth-list')).toBeVisible();
  expect(await css(page, 'body', 'backgroundColor')).toBe('rgb(255, 255, 255)');
});

test('post titles on the results are lighter and smaller than the section heading', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await openCounting(page);
  await addManual(page, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  const h3 = tid(page, 'results').locator('h3').first();
  await expect(h3).toBeVisible();
  expect(await h3.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('500');
  const size = (l) => l.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size(h3)).toBeLessThan(await size(tid(page, 'results').locator('h2').first()));
  await ctx.close();
});

test('the printout stays black on white', async ({ page }) => {
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
  await expect(page.locator('.tag', { hasText: 'Winner' }).first()).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  expect(await css(page, 'body', 'backgroundColor')).toBe('rgb(255, 255, 255)');
  expect(await css(page, 'h1', 'color')).toBe('rgb(0, 0, 0)');
  expect(await css(page, '.tag', 'color')).toBe('rgb(0, 0, 0)');
  expect(['rgba(0, 0, 0, 0)', 'transparent']).toContain(await css(page, '.tag', 'backgroundColor'));
  expect(await css(page, '.tally td', 'borderBottomColor')).toBe('rgb(0, 0, 0)');
  expect(await css(page, '.tally td', 'color')).toBe('rgb(0, 0, 0)');
});

test('text keeps its contrast', async ({ page, browser }) => {
  let current = page;
  const check = async (name) => expect(await lowContrast(current), name).toEqual([]);

  await page.goto('/');
  await check('first screen');
  await setupBooth(page);
  await check('booth setup');
  await finishSetup(page);
  await check('mock poll');
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await check('ballot');
  await tid(page, 'candidate-pres1').click();
  await check('ballot with selection');
  // review screen
  await tid(page, 'next').click();
  for (const post of POSTS.slice(1)) { await tid(page, `candidate-${post}1`).click(); await tid(page, 'next').click(); }
  await check('review');
  await tid(page, 'cast').click();
  await expect(tid(page, 'recorded')).toBeVisible();
  await check('recorded');
  await expect(page.getByText('MOCK POLL: test votes only')).toBeVisible({ timeout: 10_000 });
  await sealBooth(page);
  await check('sealed idle');
  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  await tid(page, 'close-poll').click();
  await tid(page, 'confirm-close').click();
  await expect(tid(page, 'tally')).toBeVisible();
  await check('closed');

  // the counting laptop is a separate device: fresh storage
  const ctx = await browser.newContext({ viewport: page.viewportSize() });
  current = await ctx.newPage();
  await openCounting(current);
  await check('counting loaded');
  await addManual(current, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await check('counting with result');
  await ctx.close();

  // the counting station on a laptop: muted text on the grey page
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  current = await wide.newPage();
  await openCounting(current);
  await check('counting loaded at 1280');
  await addManual(current, await makeResult({ booth: 1, sessionCode: 'K7P-42Q' }));
  await check('counting with result at 1280');
  await wide.close();
});

// ---- Task 2: markup touches and colour roles ----

async function toBallot(page) {
  await setupBooth(page);
  await finishSetup(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  await expect(tid(page, 'candidate-pres1')).toBeVisible();
}

test('candidates show a radio circle', async ({ page }) => {
  await toBallot(page);
  const cards = page.locator('[data-testid^="candidate-"]');
  const n = await cards.count();
  expect(n).toBeGreaterThan(1);
  for (let i = 0; i < n; i++) await expect(cards.nth(i).locator('.radio')).toHaveCount(1);
  await tid(page, 'candidate-pres1').click();
  const dot = await tid(page, 'candidate-pres1').locator('.radio').evaluate((el) => getComputedStyle(el, '::after').backgroundColor);
  expect(dot).toBe('rgb(7, 30, 56)');
  const other = await tid(page, 'candidate-pres2').locator('.radio').evaluate((el) => getComputedStyle(el, '::after').backgroundColor);
  expect(other).not.toBe('rgb(7, 30, 56)');
});

test('a long candidate name wraps beside its radio', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-360', 'phone width only');
  const cfg = JSON.parse(fixtureText);
  cfg.posts[0].candidates[0].name = 'Aishwarya Venkataraman-Subramaniam Iyers';
  expect(cfg.posts[0].candidates[0].name).toHaveLength(40);
  await page.goto('/');
  await pickRole(page, 'role-booth');
  await tid(page, 'config-text').fill(JSON.stringify(cfg));
  await tid(page, 'load-config').click();
  await tid(page, 'unlock-pin').fill('1234');
  await tid(page, 'close-pin').fill('9876');
  await finishSetup(page);
  await tid(page, 'officer-unlock').click();
  await enterPin(page, '1234');
  const row = tid(page, 'candidate-pres1');
  await expect(row).toBeVisible();
  const m = await row.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, h: el.getBoundingClientRect().height }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  expect(m.h).toBeGreaterThan(64);
  await expect(row).toContainText('Aishwarya Venkataraman-Subramaniam Iyers');
});

test('danger buttons carry a warning icon and an outline', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  await sealBooth(page);
  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  const close = tid(page, 'close-poll');
  expect(await close.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(198, 40, 40)');
  expect(await close.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect(close.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  await close.click();
  expect(await tid(page, 'confirm-close').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(198, 40, 40)');
});

test('session codes sit in a code panel', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  await sealBooth(page);
  await expect(page.locator('.code-panel [data-testid="session-code"]')).toBeVisible();
  const dashed = () => page.evaluate(() => [...document.body.querySelectorAll('*')].filter((el) => {
    const cs = getComputedStyle(el);
    return ['Top', 'Right', 'Bottom', 'Left'].some((s) => cs[`border${s}Style`] === 'dashed');
  }).map((el) => el.className));
  expect(await dashed()).toEqual([]);
  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  await tid(page, 'close-poll').click();
  await tid(page, 'confirm-close').click();
  await expect(page.getByText('Poll closed. This cannot be reopened.')).toBeVisible();
  await expect(page.locator('.code-panel [data-testid="session-code"]')).toBeVisible();
  expect(await dashed()).toEqual([]);
});

test('green is only for completing', async ({ page, browser }) => {
  const bg = (p, id) => tid(p, id).evaluate((el) => getComputedStyle(el).backgroundColor);
  const NAVY = 'rgb(7, 30, 56)';
  const GREEN = 'rgb(10, 92, 46)';
  await setupBooth(page);
  await finishSetup(page);
  expect(await bg(page, 'officer-unlock')).toBe(NAVY);
  expect(await bg(page, 'seal')).toBe(NAVY);
  await tid(page, 'officer-unlock').click();
  for (const d of '1234') await tid(page, `pin-${d}`).click();
  expect(await bg(page, 'pin-ok')).toBe(NAVY);
  await tid(page, 'pin-ok').click();
  await tid(page, 'candidate-pres1').click();
  await tid(page, 'next').click();
  for (const post of POSTS.slice(1)) { await tid(page, `candidate-${post}1`).click(); await tid(page, 'next').click(); }
  expect(await bg(page, 'cast')).toBe(GREEN);

  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const w = await wide.newPage();
  await openCounting(w);
  for (let booth = 1; booth <= 4; booth++) await addManual(w, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
  await tid(w, 'declare-final').click();
  expect(await bg(w, 'confirm-declare')).toBe(GREEN);
  await wide.close();

  const c = await browser.newContext({ viewport: page.viewportSize() });
  const create = await c.newPage();
  await create.goto('/');
  await create.getByTestId('welcome-real').click();
  await tid(create, 'role-create').click();
  // fill a valid draft so Save is enabled (a disabled button is grey)
  await tid(create, 'election-name-input').fill('Council Vote 2026');
  for (let i = 0; i < 4; i++) {
    for (const name of [`Candidate ${i}A`, `Candidate ${i}B`]) {
      await tid(create, `add-candidate-${i}`).click();
      const last = create.locator(`[data-testid^="cand-name-${i}-"]`).last();
      await expect(last).toBeFocused();
      await last.pressSequentially(name);
    }
  }
  await expect(tid(create, 'save')).toBeEnabled();
  expect(await bg(create, 'save')).toBe(NAVY);
  await c.close();
});

test('the booth header carries its status', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  const tag = page.locator('.screen > h1 + .status-tag');
  await expect(tag).toHaveText('Mock Poll');
  await expect(page.locator('h1').first()).toHaveAccessibleName('Student Council Election 2026');
  await sealBooth(page);
  await expect(tag).toHaveText('Polling Open');
  await expect(page.locator('h1').first()).toHaveAccessibleName(/^Booth 1 · Unit 1$/);
  await tid(page, 'officer-menu').click();
  await enterPin(page, '9876');
  await tid(page, 'close-poll').click();
  await tid(page, 'confirm-close').click();
  await expect(tag).toHaveText('Poll Closed');
  await expect(page.locator('h1').first()).toHaveAccessibleName(/^Poll Closed · Booth 1 · Unit 1$/);
});

test('a pressed outlined danger button turns light red, not navy-tint', async ({ page }) => {
  await setupBooth(page);
  await finishSetup(page);
  const btn = tid(page, 'erase-device'); // non-big outlined danger button
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const bg = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(251, 233, 233)');
  expect(bg).not.toBe('rgb(231, 236, 243)');
  await page.mouse.move(0, 0);
  await page.mouse.up();
});

test('a copy confirmation slides up and goes', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.install();
  await page.goto('/');
  await pickRole(page, 'role-create');
  await tid(page, 'election-name-input').fill('Council Vote 2026');
  const names = [['Asha Rao', 'Vikram Shah'], ['Meera Iyer', 'Kabir Das'], ['Rohan Gupta', 'Sara Khan'], ['Dev Patel', 'Nina Joseph']];
  for (let i = 0; i < 4; i++) {
    for (const n of names[i]) {
      await tid(page, `add-candidate-${i}`).click();
      await page.locator(`[data-testid^="cand-name-${i}-"]`).last().pressSequentially(n);
    }
  }
  const downloadP = page.waitForEvent('download');
  await tid(page, 'save').click();
  await downloadP;
  await tid(page, 'copy-text').click();
  await expect(page.locator('.snack')).toBeVisible();
  await expect(page.locator('.snack')).toHaveText('File text copied.');
  await expect(tid(page, 'copy-help')).toContainText("paste it into the box on each device's setup screen.");
  await expect(page.locator('.snack')).toHaveAttribute('role', 'status');
  await page.clock.runFor(5_100);
  await expect(page.locator('.snack')).toBeHidden();
});

test('a slide-up message is cleared when you leave the screen', async ({ page }) => {
  await page.goto('/');
  await pickRole(page, 'role-counting');
  await tid(page, 'config-text').fill(fixtureText);
  await tid(page, 'load-config').click();
  await tid(page, 'expected-session').fill('K7P-42Q');
  await tid(page, 'manual').click();
  const r = await makeResult({ booth: 1, sessionCode: 'K7P-42Q' });
  await tid(page, 'add-booth').fill('1');
  await tid(page, 'add-unit').fill('1');
  for (const [post, cs] of Object.entries(r.counts)) {
    for (const [cand, n] of Object.entries(cs)) await tid(page, `count-${post}-${cand}`).fill(String(n));
  }
  await tid(page, 'manual-ballots').fill(String(r.ballotsCast));
  await tid(page, 'manual-session').fill(r.sessionCode);
  await tid(page, 'manual-checksum').fill(r.checksum.toLowerCase());
  await tid(page, 'manual-submit').click();
  await expect(page.locator('.snack')).toBeVisible();
  await expect(page.locator('.snack')).toContainText('Added booth 1 unit 1');
  // the snack never takes a tap meant for the button under it
  expect(await page.locator('.snack').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  await tid(page, 'new-count').click();
  await tid(page, 'confirm-new-count').click();
  await tid(page, 'change-role').click();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await expect(page.locator('.snack')).toBeHidden();
});

test('a slide-up message leaves the bottom buttons readable', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await pickRole(page, 'role-create');
  await tid(page, 'election-name-input').fill('Council Vote 2026');
  const names = [['Asha Rao', 'Vikram Shah'], ['Meera Iyer', 'Kabir Das'], ['Rohan Gupta', 'Sara Khan'], ['Dev Patel', 'Nina Joseph']];
  for (let i = 0; i < 4; i++) {
    for (const n of names[i]) {
      await tid(page, `add-candidate-${i}`).click();
      await page.locator(`[data-testid^="cand-name-${i}-"]`).last().pressSequentially(n);
    }
  }
  const downloadP = page.waitForEvent('download');
  await tid(page, 'save').click();
  await downloadP;
  await tid(page, 'copy-text').click();
  await expect(page.locator('.snack')).toBeVisible();
  await page.evaluate(() => { const e = document.scrollingElement; e.scrollTop = e.scrollHeight; });
  expect(await page.evaluate(() => { const e = document.scrollingElement; return e.scrollHeight - e.scrollTop - e.clientHeight; })).toBeLessThan(2);
  const snack = await page.locator('.snack').boundingBox();
  const last = await tid(page, 'back-to-edit').boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(snack.y);
});

test('the live region is always rendered, and fills on a success', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await pickRole(page, 'role-create');
  await tid(page, 'election-name-input').fill('Council Vote 2026');
  const names = [['Asha Rao', 'Vikram Shah'], ['Meera Iyer', 'Kabir Das'], ['Rohan Gupta', 'Sara Khan'], ['Dev Patel', 'Nina Joseph']];
  for (let i = 0; i < 4; i++) {
    for (const n of names[i]) {
      await tid(page, `add-candidate-${i}`).click();
      await page.locator(`[data-testid^="cand-name-${i}-"]`).last().pressSequentially(n);
    }
  }
  const downloadP = page.waitForEvent('download');
  await tid(page, 'save').click();
  await downloadP;
  // present before any snack shows (Create clears it on render, so it exists by now), never display:none
  const live = page.locator('[role="status"][data-testid="snack"]');
  await expect(live).toBeAttached();
  expect(await live.evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
  await expect(live).toHaveText('');
  await tid(page, 'copy-text').click();
  await expect(live).toHaveText('File text copied.');
});

test('a pressed Declare Final Result stays a darker green', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await openCounting(page);
  for (let booth = 1; booth <= 4; booth++) await addManual(page, await makeResult({ booth, sessionCode: `K7P-42${'QRST'[booth - 1]}` }));
  await tid(page, 'declare-final').click();
  const btn = tid(page, 'confirm-declare');
  const normal = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const bg = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe('rgb(231, 236, 243)');
  expect(bg).not.toBe(normal);
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(g).toBeGreaterThan(r);
  expect(g).toBeGreaterThan(b);
  await page.mouse.up();
  await ctx.close();
});

// No zoom at all: a voter tapping a name twice, or pinching by accident, must not find the ballot suddenly enlarged.
test('the page cannot be zoomed by double tap or pinch', async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe('pan-x pan-y');
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).toContain('maximum-scale=1.0');
  expect(viewport).toContain('user-scalable=no');
});
