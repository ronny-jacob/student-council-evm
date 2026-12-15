import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pickRole } from './helpers.js';

const tid = (page, id) => page.getByTestId(id);
const PHOTO = fileURLToPath(new URL('../public/icon-512.png', import.meta.url));
const FIXTURE = fileURLToPath(new URL('../fixtures/sample-election.json', import.meta.url));

async function openCreate(page) {
  await page.goto('/');
  await pickRole(page, 'role-create');
  await expect(page.getByRole('heading', { name: 'Create election' })).toBeVisible();
}

async function addCandidate(page, post, name) {
  await tid(page, `add-candidate-${post}`).click();
  const inputs = page.locator(`[data-testid^="cand-name-${post}-"]`);
  const last = inputs.last();
  await expect(last).toBeFocused();
  await last.pressSequentially(name);
}

async function fillAll(page) {
  await tid(page, 'election-name-input').fill('Council Vote 2026');
  const names = [['Asha Rao', 'Vikram Shah'], ['Meera Iyer', 'Kabir Das'], ['Rohan Gupta', 'Sara Khan'], ['Dev Patel', 'Nina Joseph']];
  for (let i = 0; i < 4; i++) for (const n of names[i]) await addCandidate(page, i, n);
}

test('create an election with a photo, preview it, save it, and a booth loads it', async ({ page, browser }) => {
  await openCreate(page);
  await expect(tid(page, 'save')).toBeDisabled();
  await expect(tid(page, 'problems')).toContainText('Enter the election name.');
  await fillAll(page);
  await expect(tid(page, 'problems')).toContainText('Ready to save.');

  // photo, shrunk to a small embedded JPEG
  await tid(page, 'cand-photo-0-1').setInputFiles(PHOTO);
  await expect(page.locator('[data-testid="post-0"] img.thumb')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);

  // move Vikram (with photo) above Asha
  await tid(page, 'cand-up-0-1').click();
  await expect(tid(page, 'cand-name-0-0')).toHaveValue('Vikram Shah');

  // preview: real voter screens, nothing recorded
  await tid(page, 'preview').click();
  await expect(tid(page, 'preview-banner')).toHaveText('PREVIEW: nothing is recorded');
  await expect(page.getByRole('heading', { name: 'President' })).toBeVisible();
  await expect(tid(page, 'candidate-p1c1')).toContainText('Vikram Shah');
  for (let i = 1; i <= 4; i++) {
    await tid(page, `candidate-p${i}c1`).click();
    await tid(page, 'next').click();
  }
  await expect(page.getByRole('heading', { name: 'Check your choices' })).toBeVisible();
  await tid(page, 'cast').click();
  await expect(tid(page, 'create-message')).toHaveText('Preview finished. Nothing was recorded.');

  // save downloads the file and shows its Config ID
  const downloadP = page.waitForEvent('download');
  await tid(page, 'save').click();
  const download = await downloadP;
  expect(download.suggestedFilename()).toBe('council-vote-2026.json');
  const raw = readFileSync(await download.path(), 'utf8');
  const config = JSON.parse(raw);
  expect(config.booths).toBe(4);
  expect(config.posts.map((p) => p.title)).toEqual(['President', 'Vice President', 'General Secretary', 'Treasurer']);
  expect(config.posts[0].candidates.map((c) => c.id)).toEqual(['p1c1', 'p1c2']);
  expect(config.posts[0].candidates[0].photo).toMatch(/^data:image\/jpeg;base64,/);
  expect(raw.length).toBeLessThan(60_000);
  const savedId = (await tid(page, 'saved-config-id').innerText()).trim();
  expect(savedId).toMatch(/^[0-9A-F]{6}$/);

  // a fresh booth device loads the file and shows the same Config ID and the photo
  const boothCtx = await browser.newContext();
  const booth = await boothCtx.newPage();
  await booth.goto('/');
  await pickRole(booth, 'role-booth');
  await tid(booth, 'config-file').setInputFiles(await download.path());
  await tid(booth, 'load-config').click();
  await expect(tid(booth, 'config-id')).toHaveText(savedId);
  await expect(tid(booth, 'election-name')).toHaveText('Council Vote 2026');
  await boothCtx.close();
});

test('problems are listed and block saving until fixed', async ({ page }) => {
  await openCreate(page);
  await fillAll(page);
  await tid(page, 'cand-name-1-1').fill('meera  iyer');
  await expect(tid(page, 'problems')).toContainText('Vice President: "meera  iyer" is listed twice.');
  await expect(tid(page, 'save')).toBeDisabled();
  await expect(tid(page, 'preview')).toBeDisabled();
  await tid(page, 'cand-remove-1-1').click();
  await tid(page, 'confirm-yes').click();
  await tid(page, 'booths-input').fill('25');
  await expect(tid(page, 'problems')).toContainText('Number of booths must be a whole number from 1 to 20.');
  await tid(page, 'booths-input').fill('3');
  await tid(page, 'post-title-2').fill('');
  await expect(tid(page, 'problems')).toContainText('Post 3: enter a title.');
  await tid(page, 'post-title-2').fill('Gen Sec');
  await expect(tid(page, 'problems')).toContainText('Ready to save.');
  await expect(tid(page, 'save')).toBeEnabled();
});

test('posts can be added, moved and removed (with a confirm when it has candidates)', async ({ page }) => {
  await openCreate(page);
  await tid(page, 'add-post').click();
  await expect(tid(page, 'post-title-4')).toBeFocused();
  await tid(page, 'post-title-4').pressSequentially('Cultural Secretary');
  await tid(page, 'post-up-4').click();
  await expect(tid(page, 'post-title-3')).toHaveValue('Cultural Secretary');
  await addCandidate(page, 3, 'Tara Bose');
  await tid(page, 'post-remove-3').click();
  await expect(tid(page, 'create-confirm')).toContainText('Remove the post "Cultural Secretary" and its 1 candidate(s)?');
  // the form is hidden while the question is open, so nothing can move under it
  await expect(page.locator('[data-testid^="post-title-"]')).toHaveCount(0);
  await expect(tid(page, 'confirm-no')).toBeFocused();
  await tid(page, 'confirm-no').click();
  await expect(tid(page, 'post-title-3')).toHaveValue('Cultural Secretary');
  await tid(page, 'post-remove-3').click();
  await tid(page, 'confirm-yes').click();
  await expect(tid(page, 'post-title-3')).toHaveValue('Treasurer');
  await expect(page.locator('[data-testid^="post-title-"]')).toHaveCount(4);
});

test('the draft survives a reload, and Back to start keeps it', async ({ page }) => {
  await openCreate(page);
  await tid(page, 'election-name-input').pressSequentially('Draft Election');
  await addCandidate(page, 0, 'Asha Rao');
  await tid(page, 'cand-photo-0-0').setInputFiles(PHOTO);
  await expect(page.locator('img.thumb')).toHaveCount(1);
  await page.reload();
  await expect(tid(page, 'election-name-input')).toHaveValue('Draft Election');
  await expect(tid(page, 'cand-name-0-0')).toHaveValue('Asha Rao');
  await expect(page.locator('img.thumb')).toHaveCount(1);
  await tid(page, 'leave-create').click();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await pickRole(page, 'role-create');
  await expect(tid(page, 'election-name-input')).toHaveValue('Draft Election');
});

test('open a saved file into the form, and start over', async ({ page }) => {
  await openCreate(page);
  await tid(page, 'election-name-input').fill('Something else');
  await tid(page, 'open-file').setInputFiles(FIXTURE);
  await expect(tid(page, 'create-confirm')).toContainText('Replace everything in the form with this file?');
  await tid(page, 'confirm-yes').click();
  await expect(tid(page, 'election-name-input')).toHaveValue('Student Council Election 2026');
  await expect(tid(page, 'create-message')).toContainText('Saving it here will give it a new Config ID');
  await expect(tid(page, 'cand-name-0-2')).toHaveValue('President Candidate C');
  await expect(tid(page, 'problems')).toContainText('Ready to save.');

  await tid(page, 'open-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"electionName": "x",}') });
  await expect(tid(page, 'create-error')).toContainText('That file could not be opened: The election file is not valid JSON');
  await expect(tid(page, 'election-name-input')).toHaveValue('Student Council Election 2026');

  await tid(page, 'start-over').click();
  await tid(page, 'confirm-yes').click();
  await expect(tid(page, 'election-name-input')).toHaveValue('');
  await expect(tid(page, 'post-title-0')).toHaveValue('President');
  await expect(page.locator('[data-testid^="cand-name-"]')).toHaveCount(0);
});

test('a file that is not a photo shows a message', async ({ page }) => {
  await openCreate(page);
  await addCandidate(page, 0, 'Asha Rao');
  await tid(page, 'cand-photo-0-0').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(tid(page, 'create-error')).toHaveText('This photo could not be read. Try a JPEG or PNG photo.');
  await expect(page.locator('img.thumb')).toHaveCount(0);
});

test('saved screen offers copy and back to editing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openCreate(page);
  await fillAll(page);
  const downloadP = page.waitForEvent('download');
  await tid(page, 'save').click();
  await downloadP;
  await tid(page, 'copy-text').click();
  await expect(tid(page, 'saved-note')).toContainText('File text copied.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(copied).electionName).toBe('Council Vote 2026');
  await tid(page, 'back-to-edit').click();
  await expect(tid(page, 'election-name-input')).toHaveValue('Council Vote 2026');
});

test('removing a named candidate asks first, and a double tap removes only one', async ({ page }) => {
  await openCreate(page);
  await addCandidate(page, 0, 'Asha Rao');
  await addCandidate(page, 0, 'Kabir Das');
  await tid(page, 'cand-remove-0-0').click();
  await expect(tid(page, 'create-confirm')).toContainText('Remove Asha Rao from President?');
  await tid(page, 'confirm-no').click();
  await expect(page.locator('[data-testid^="cand-name-0-"]')).toHaveCount(2);

  // three blank rows: a double tap on the first Remove must not also remove the next row
  for (let k = 0; k < 3; k++) await tid(page, 'add-candidate-1').click();
  await tid(page, 'cand-remove-1-0').dblclick();
  await expect(page.locator('[data-testid^="cand-name-1-"]')).toHaveCount(2);
});

test('moving a candidate keeps the focus on it', async ({ page }) => {
  await openCreate(page);
  for (const n of ['A One', 'B Two', 'C Three']) await addCandidate(page, 0, n);
  await tid(page, 'cand-up-0-2').click();
  await expect(tid(page, 'cand-name-0-1')).toHaveValue('C Three');
  await expect(tid(page, 'cand-up-0-1')).toBeFocused();
});

test('Close preview works from the review screen', async ({ page }) => {
  await openCreate(page);
  await fillAll(page);
  await tid(page, 'preview').click();
  for (let i = 1; i <= 4; i++) {
    await tid(page, `candidate-p${i}c2`).click();
    await tid(page, 'next').click();
  }
  await expect(page.getByRole('heading', { name: 'Check your choices' })).toBeVisible();
  await expect(tid(page, 'preview-banner')).toBeVisible();
  await tid(page, 'cancel-ballot').click();
  await expect(tid(page, 'election-name-input')).toHaveValue('Council Vote 2026');
});
