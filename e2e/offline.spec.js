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

// When a new version installs, it must fetch fresh copies from the server, not ones the browser kept in its own
// short-term web cache (GitHub Pages lets browsers keep pages for 10 minutes), or a device could get stuck on the
// old version. Fresh fetches carry "Cache-Control: no-cache".
test('installing the app fetches fresh copies, not cached ones', async ({ page, context }) => {
  const installFetches = [];
  const pending = [];
  context.on('request', (req) => {
    if (req.serviceWorker() && !req.url().endsWith('/sw.js')) {
      pending.push(req.allHeaders().then((hd) => installFetches.push([new URL(req.url()).pathname, hd['cache-control'] ?? ''])));
    }
  });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await Promise.all(pending);
  const pages = installFetches.filter(([path]) => path.endsWith('/') || path.endsWith('index.html'));
  expect(pages.length).toBeGreaterThan(0);
  for (const [, cc] of installFetches) expect(cc).toContain('no-cache');
});
