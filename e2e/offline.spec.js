import { test, expect } from '@playwright/test';

test('app loads and runs offline after first visit, with no external requests', async ({ page, context }) => {
  const hosts = new Set();
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol === 'http:' || u.protocol === 'https:') hosts.add(u.host);
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  await expect(page.getByTestId('welcome-real')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('welcome-real')).toBeVisible();

  expect([...hosts]).toEqual(['localhost:4173']);
});
