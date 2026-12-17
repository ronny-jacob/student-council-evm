import { test, expect } from '@playwright/test';

const tid = (page, id) => page.getByTestId(id);

test('a fresh device opens on the welcome page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Voting for the student council, on phones, without internet.')).toBeVisible();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
  await expect(tid(page, 'welcome-real')).toBeVisible();
  await expect(tid(page, 'role-booth')).toHaveCount(0);
});

test('the real election door leads to the roles and back', async ({ page }) => {
  await page.goto('/');
  await tid(page, 'welcome-real').click();
  await expect(tid(page, 'role-booth')).toBeVisible();
  await tid(page, 'role-back').click();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
});

test('the demo door opens the demo and exit returns to the welcome page', async ({ page }) => {
  await page.goto('/');
  await tid(page, 'welcome-demo').click();
  await tid(page, 'demo-exit').click();
  await expect(tid(page, 'welcome-demo')).toBeVisible();
});

test('a device with a stored role skips the welcome page', async ({ page }) => {
  await page.goto('/');
  await tid(page, 'welcome-real').click();
  await tid(page, 'role-counting').click();
  await expect(page.getByRole('heading', { name: 'Counting Station' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Counting Station' })).toBeVisible();
  await expect(tid(page, 'welcome-demo')).toHaveCount(0);
});

// Every device shows which version it runs, so on the dry run all devices can be checked at a glance.
test('the version is shown on the welcome page, the officer menu and the counting screen', async ({ page }) => {
  const { VERSION } = await import('../src/version.js');
  const label = `Version ${VERSION}`;
  await page.goto('/');
  await expect(page.getByTestId('app-version')).toHaveText(label);

  await page.getByTestId('welcome-demo').click();
  await page.getByTestId('officer-menu').click();
  await page.getByTestId('pin-ok').click();
  await expect(page.getByRole('heading', { name: 'Officer Menu' })).toBeVisible();
  await expect(page.getByTestId('app-version')).toHaveText(label);
  await page.getByTestId('close-poll').click();
  await page.getByTestId('confirm-close').click();
  await page.getByTestId('demo-to-counting').click();
  await expect(page.getByTestId('app-version')).toHaveText(label);
});
