# Student Council Voting

An offline, EVM-style voting app for a student council election. Plain JavaScript (ES modules), built with Vite into a single `index.html`. It installs from a static https host and then runs with no network.

The first screen has a welcome page. **I Want to See How It Works** runs a 3-minute hands-on demo on the real screens (own database `evm-demo`; it never touches a real election). **I'm Running the Real Election** goes on to the role screen.

## Develop

```
npm i
npm test        # unit tests (vitest)
npm run e2e     # browser tests (Playwright)
npm run build   # writes dist/
npm run icon    # regenerates public/icon-512.png
npm run simulate  # whole election day, 300 voters, checked against every vote (needs `npm run preview` running and ffmpeg); writes sim/report.md
```

## Election file

Most people should create the file in the app ("Create Election File" on the first screen); see `docs/election-file-guide.md`. The format below is for technical readers.

Every device loads the same election file (JSON). Its Config ID (a hash of the file) is shown on every device and must match. See `fixtures/sample-election.json`.

```json
{
  "electionName": "Student Council Election 2026",
  "booths": 4,
  "posts": [
    { "id": "pres", "title": "President", "candidates": [
      { "id": "pres1", "name": "Candidate A" },
      { "id": "pres2", "name": "Candidate B", "photo": "data:image/png;base64,..." }
    ] }
  ]
}
```

- Only these fields are allowed; any other field is an error.
- `electionName`: required text.
- `booths`: whole number from 1 to 20.
- `posts`: at least one post. Each post has a unique `id`, a `title` and at least one candidate. Voters must choose exactly one candidate per post.
- Candidates: a unique `id` within the post, a `name`, and an optional `photo`, which must be an embedded image starting with `data:image/` (no links: the app makes no network requests).
- Keep ids short (like `pres1`): every post and candidate id goes into each booth's result QR code, so long ids make the code denser and harder to scan.
- There is no NOTA ("None of the above") option, and none can be added.

## Deploy

The service worker needs https, so host `dist/` on a static https host.

Live app: **https://ronny-jacob.github.io/student-council-evm/** (served from the `gh-pages` branch).

To publish a new version to GitHub Pages (never on polling day):

```bash
npm test && npx playwright test && npm run build
cd dist && touch .nojekyll && git init -q -b gh-pages && git add -A && git commit -q -m "Publish app" \
  && git push -f https://github.com/ronny-jacob/student-council-evm.git gh-pages && rm -rf .git
```

Pushing to `main` does not change the live app; only this step does. After publishing, open the app once on every device while online so it picks up the new version.

Other hosts:
- Or upload `dist/` to any static https host.

`dist/` contains `index.html`, `sw.js`, `manifest.webmanifest` and `icon-512.png`.

Install on every device the day before (see `docs/officer-guide.md`). Run `docs/dry-run-checklist.md` first.

## Updating the app

The service worker serves files from its cache first, so a redeploy does not reach devices by itself.

1. Bump the version: the number in `src/version.js` and the cache name in `public/sw.js` together (currently `13` and `evm-v13`; next `14` and `evm-v14`). A test fails if they differ. Every device shows "Version N" on its welcome page, mock poll screen, officer menu and counting screen.
2. Rebuild and redeploy.
3. On each device, while online, open the app twice.

Do this the day before at the latest. Do not update on polling day.

## Documents

- `docs/quick-guide.md`: **start here**, the whole process on one page, for everyone
- `docs/returning-officer-guide.md`: the whole day for the returning officer
- `docs/election-file-guide.md`: how to create, check and load the election file
- `docs/officer-guide.md`: one-page guide for booth volunteers
- `docs/session-sheet.md`: printable sheet for the returning officer to record session codes and totals
- `docs/voter-card.md`: instruction card for each booth
- `docs/dry-run-checklist.md`: full rehearsal before the day
