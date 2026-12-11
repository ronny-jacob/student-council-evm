# Student Council Voting

An offline, EVM-style voting app for a student council election. Plain JavaScript (ES modules), built with Vite into a single `index.html`. It installs from a static https host and then runs with no network.

## Develop

```
npm i
npm test        # unit tests (vitest)
npm run e2e     # browser tests (Playwright)
npm run build   # writes dist/
npm run icon    # regenerates public/icon-512.png
```

## Deploy

The service worker needs https, so host `dist/` on a static https host.

- GitHub Pages: push the contents of `dist/` to a `gh-pages` branch and enable Pages for that branch.
- Or upload `dist/` to any static https host.

`dist/` contains `index.html`, `sw.js`, `manifest.webmanifest` and `icon-512.png`.

Install on every device the day before (see `docs/officer-guide.md`). Run `docs/dry-run-checklist.md` first.

## Updating the app

The service worker serves files from its cache first, so a redeploy does not reach devices by itself.

1. Change `evm-v1` to `evm-v2` (and so on) in `public/sw.js`.
2. Rebuild and redeploy.
3. On each device, while online, open the app twice.

Do this the day before at the latest. Do not update on polling day.

## Docs

- `docs/officer-guide.md`: one-page guide for volunteers
- `docs/dry-run-checklist.md`: full rehearsal before the day
