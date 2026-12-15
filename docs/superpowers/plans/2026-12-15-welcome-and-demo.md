# Welcome Page and "See How It Works" Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A first-timer opening the link meets a welcome page with two doors, and the "I want to see how it works" door runs a 3-minute demo on the app's real screens: vote, close, count 4 booths, declare, then try to cheat and get caught.

**Architecture:** The welcome page replaces the role screen as the first screen when no role is stored; the demo never stores a role. A demo engine (`src/demo/engine.js`) drives the real `BoothService` and counting logic on a separate IndexedDB database `evm-demo`. A demo controller (`src/ui/demo.js`) shows a banner and narration card and mounts the real `mountBooth` / `mountCounting` into a child element, using small, opt-in hooks that do nothing when the demo is not running.

**Tech Stack:** Plain JS ES modules, `h()` / `setChildren` from `src/ui/dom.js`, IndexedDB via `src/store.js`, Vite single-file build, Vitest + fake-indexeddb, Playwright (desktop + phone-360 projects).

**Spec:** `docs/superpowers/specs/2026-12-15-welcome-and-demo-design.md`

## Global Constraints

- The demo uses database `evm-demo`; it must never read or write database `evm`, and starting or leaving the demo must not change any key in `evm` (no `role` is stored for the demo).
- Every demo screen shows the banner text **"DEMO – not a real vote"** and an **"Exit demo"** button.
- Welcome page copy: one line **"Voting for the student council, on phones, without internet."**; buttons **"I want to see how it works"** and **"I'm running the real election"**.
- A device with a stored role opens straight into that role, as today.
- Election-day behaviour is unchanged when the demo is not running: every new hook is an optional argument whose default reproduces today's behaviour.
- No network requests; the sample election ships in the bundle.
- Works at 360 px wide and on a laptop. Narration is one or two short sentences per step.
- Look ("civic and official", spec addendum): navy `#14213d`, ivory `#f6f1e7`, gold `#c9a227`; gold never for small text; green/amber/red keep their meanings; headings in the built-in serif stack `Georgia, "Iowan Old Style", serif`; no downloaded fonts; text contrast ≥ 4.5:1 (≥ 3:1 for large text); print stays black on white. New screens (welcome, demo) use the same look.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never publish to gh-pages as part of this plan.

## Review Focus

1. **Exit demo mid-step** (ballot open, PIN pad up, lock countdown running): the welcome page shows, `evm-demo` is deleted, and no booth officer timer or interval later redraws over the welcome page. → Task 3 test "exit mid-ballot leaves nothing running".
2. **Reload or closed tab mid-demo:** the next load shows the welcome page (no role stored) and the next demo start deletes the left-over `evm-demo` and starts fresh. → Task 2 test "start() wipes a left-over demo" and Task 3 test "reload mid-demo returns to welcome".
3. **Real data untouched:** a full demo run including the cheat leaves every key of `evm` exactly as before. → Task 2 test "never touches the real database" (with a real role stored) and Task 3 test "a full demo leaves the real election untouched" (in the browser).
4. **Double taps on demo action buttons** ("Add 20 demo voters", "Go to the counting table", "Hand Booth 1's QR…", the cheat button): each acts once; the button is disabled while its action runs. → Task 3 test "double-tapping demo buttons acts once".
5. **Officer timeout in the demo booth:** the booth's 60 s officer-menu timeout and idle behaviour still work and never strand the narration (the narration card stays in step with what the booth shows). → covered by the walkthrough test running on `page.clock`; Task 3 step adds a 61 s `clock.runFor` after voting.

---

### Task 0: The "civic and official" look

**Files:**
- Modify: `src/styles.css` (all colours through `:root` variables), and only where CSS alone cannot reach: the screen title markup so each screen's first heading renders as the navy header bar. No text or test id changes.
- Test: `e2e/look.spec.js`

**Interfaces:**
- Produces: CSS variables `--navy: #14213d`, `--ivory: #f6f1e7`, `--gold: #c9a227` (plus the existing `--ok`, `--danger`, `--line`, `--muted`) and a header-bar style every later screen reuses (`.screen > h1:first-child` or a `.title-bar` class, implementer's choice, documented in a one-line comment). Tasks 1 and 3 use these for the welcome page and the demo strip.

- [ ] **Step 1: Write failing tests** in `e2e/look.spec.js` (both projects):
  - `test('screens use the civic look')`: on the first screen, `getComputedStyle(document.body).backgroundColor` is `rgb(246, 241, 231)`; the first `h1`'s background is `rgb(20, 33, 61)` and its font-family contains `Georgia`.
  - `test('the mock-poll banner is gold')`: set up a booth with the fixture (as `e2e/booth.spec.js` `setupBooth` does) → `.banner` background `rgb(201, 162, 39)`.
  - `test('a selected candidate is navy')`: unlock, tap a candidate → its background `rgb(20, 33, 61)`.
  - `test('the printout stays black on white')`: counting with one manual result, `page.emulateMedia({ media: 'print' })` → body background `rgb(255, 255, 255)`, `h1` colour `rgb(0, 0, 0)`.
  - `test('text keeps its contrast')`: for every visible element with text on the first screen, the booth setup screen, a ballot, the closed screen and the counting screen, compute the WCAG contrast of its colour against its nearest non-transparent background → ≥ 4.5 (≥ 3 where font-size ≥ 24px, or ≥ 18.66px bold). Implement the luminance helper inside the test file.
- [ ] **Step 2: Run** `npm run build && npx playwright test e2e/look.spec.js` → FAIL.
- [ ] **Step 3: Implement** the restyle. Keep sizes, spacing, tap targets and layout; change colours, the header bar, heading font and the gold accents. Danger buttons stay red, primary-done buttons stay green, alerts stay amber.
- [ ] **Step 4: Run** `npm run build && npx playwright test` and `npx vitest run` → all PASS (no existing test may change).
- [ ] **Step 5: Visual check:** screenshot at 360 px the first screen, booth setup, mock poll, sealed idle, ballot, review, recorded, closed, and the counting screen at 1280 px; save them under `.superpowers/sdd/2026-12-15-welcome-and-demo/look/` and list them in the report.
- [ ] **Step 6: Commit** `feat: civic and official look`.

### Task 1: Welcome page, routing and store helpers

**Files:**
- Modify: `src/ui/role.js`, `src/main.js`, `src/store.js`, `src/styles.css`
- Modify (test plumbing): `e2e/booth.spec.js`, `e2e/counting.spec.js`, `e2e/create.spec.js`, `scripts/simulate.mjs`, `scripts/make-video.mjs`
- Create: `e2e/welcome.spec.js`
- Test: `test/store.test.js` (create if absent)

**Interfaces:**
- Produces: `showWelcome(root): Promise<'demo' | 'real'>` in `src/ui/role.js`; `chooseRole(root): Promise<'booth' | 'counting' | 'create' | 'welcome'>` (new `'welcome'` = back to welcome).
- Produces: `openStore(dbName)` result gains `close(): void`; new `deleteStore(dbName: string): Promise<void>` in `src/store.js` (resolves when deleted; treats `onblocked` as resolve after the deletion completes).
- Produces: `boot()` in `src/main.js` calls `mountDemo(root, { onLeave })` (Task 3) when `showWelcome` resolves `'demo'`. Until Task 3 lands, import from `src/ui/demo.js` a stub `mountDemo` that shows "Demo coming soon" with an Exit button — Task 3 replaces it.
- Test ids: `welcome-demo`, `welcome-real`, `role-back` (on the role screen).

- [ ] **Step 1: Write failing tests**
  - `test/store.test.js` → `it('deleteStore removes a database so it opens empty')`: open `'t1'`, put `x`, `close()`, `await deleteStore('t1')`, reopen → `get('x')` is `undefined`.
  - `e2e/welcome.spec.js`:
    - `test('a fresh device opens on the welcome page')`: text "Voting for the student council, on phones, without internet." visible; `welcome-demo` and `welcome-real` visible; `role-booth` count 0.
    - `test('the real election door leads to the roles and back')`: click `welcome-real` → `role-booth` visible → click `role-back` → `welcome-demo` visible.
    - `test('a device with a stored role skips the welcome page')`: `welcome-real` → `role-counting` → reload → no `welcome-demo`, counting screen shown.
- [ ] **Step 2: Run** `npx vitest run test/store.test.js` and `npm run build && npx playwright test e2e/welcome.spec.js` → FAIL.
- [ ] **Step 3: Implement** `showWelcome`, the `role-back` button, `close` / `deleteStore`, and `boot()` routing (no role key is written for `'demo'`; `'welcome'` from `chooseRole` loops back to `showWelcome`).
- [ ] **Step 4: Update test plumbing:** every place that clicks `role-booth` / `role-counting` / `role-create` after `page.goto` (27 places across the three specs, `scripts/simulate.mjs`, `scripts/make-video.mjs`) clicks `welcome-real` first. Prefer one helper per file, e.g. `async function pickRole(page, id)`.
- [ ] **Step 5: Run** `npx vitest run`, `npm run build && npx playwright test` → all PASS. (Playwright reuses a running preview server: always `npm run build` first.)
- [ ] **Step 6: Commit** `feat: welcome page with two doors`.

### Task 2: Sample election and demo engine

**Files:**
- Create: `src/demo/sample.js`, `src/demo/engine.js`
- Test: `test/demo-engine.test.js`

**Interfaces:**
- Consumes: `BoothService` (`open`, `setup`, `seal`, `unlock`, `cast`, `close`, `erase`, `state`), `buildResult`, `parseConfig`, `configId`, `newTally`, `addResult` from `src/counting-logic.js`, `openStore` / `deleteStore`.
- Produces in `src/demo/sample.js`:
  - `SAMPLE_ELECTION_TEXT: string` — JSON election file: name "Demo College Student Council 2026", `booths: 4`, posts President (3 candidates), Vice President (3), General Secretary (2), Treasurer (3); fictional names; no photos; ids `p1`…, `p1c1`… as the Create form makes them.
  - `DEMO_PINS = { unlock: '1234', close: '9876' }`.
  - `AGENT_CODES = { 1: <filled at run time>, 2: 'K7P-3QX', 3: 'M4T-9RW', 4: 'H2D-8LV' }` — booth 1's code is the one the demo booth gets at sealing; 2–4 are fixed.
  - `PREFILLED = { 2: counts, 3: counts, 4: counts }` — per-post candidate counts, 70–80 ballots per booth, each post's per-booth counts summing to that booth's ballots; winners must not all match what a single demo voter would pick (spread the leaders).
- Produces in `src/demo/engine.js` (`DemoEngine`, all methods async, one instance per demo run):
  - `static async start(): Promise<DemoEngine>` — `deleteStore('evm-demo')` first, then opens it, sets up and seals booth 1 unit 1 with `DEMO_PINS`, records booth 1's session code in `agentCodes[1]`.
  - `store` (the `evm-demo` store), `config`, `id`, `agentCodes`.
  - `addVoters(n: number): Promise<void>` — casts `n` ballots through `BoothService` (unlock then cast), choosing candidates with a fixed spread (candidate index `i % candidates.length` for voter `i`).
  - `closeBooth(): Promise<BoothResult>` — closes booth 1 with the close PIN and returns `buildResult(state)`.
  - `prepareCounting({ fresh }: { fresh: boolean }): Promise<void>` — writes to the demo store: `role` untouched; `counting-config` = `SAMPLE_ELECTION_TEXT`; `tally` = `newTally` plus booths 2–4 added via `addResult` (each with its `AGENT_CODES` entry); `expected-sessions` with all four agents' codes keyed like `src/ui/counting.js` `key()` (`${booth}-${unit}-${normalizedCode}`). `fresh` only changes whether an existing tally is replaced (the cheat replays on a fresh count).
  - `cheat(): Promise<BoothResult>` — erase booth 1 with the close PIN, set it up and seal it again as booth 1 unit 1 (new random session code), cast 10 ballots, close, return the result. Must not change `agentCodes[1]`.
  - `leave(): Promise<void>` — closes the store and `deleteStore('evm-demo')`.

- [ ] **Step 1: Write failing tests** (fake-indexeddb, as the existing service tests do):
  - `it('the sample election parses and its prefilled booths add up')`.
  - `it('start() wipes a left-over demo')`: put a key in `evm-demo`, `DemoEngine.start()` → key gone; booth 1 is sealed with 0 ballots and `agentCodes[1]` equals its session code.
  - `it('voters, close and counting give final totals with booth 1 included')`: `addVoters(3)`, `closeBooth()`, `prepareCounting({ fresh: true })`, `addResult(tally, config, result, { expectedSessionCode: agentCodes[1] })` → outcome `'added'`; `finalResults(...).complete === true`; ballots total = 3 + sum of prefilled.
  - `it('the cheat gets a new session code and is flagged as a possible reset on a fresh count')`: after the flow above, `cheat()` → result `sessionCode !== agentCodes[1]`, `ballotsCast === 10`; `prepareCounting({ fresh: true })`; `addResult(..., { expectedSessionCode: agentCodes[1] })` → `outcome === 'flagged'` and `reason === 'session-mismatch'`.
  - `it('never touches the real database')`: open `evm`, put `role = 'booth'`, run start → addVoters → closeBooth → prepareCounting → cheat → leave; `evm` still has exactly `role = 'booth'`.
- [ ] **Step 2: Run** `npx vitest run test/demo-engine.test.js` → FAIL.
- [ ] **Step 3: Implement** `src/demo/sample.js` and `src/demo/engine.js`.
- [ ] **Step 4: Run** `npx vitest run` → all PASS.
- [ ] **Step 5: Commit** `feat: demo sample election and engine`.

### Task 3: Demo controller on the real screens

**Files:**
- Create: `src/ui/demo.js` (replaces the Task 1 stub)
- Modify: `src/ui/booth.js`, `src/ui/pin-pad.js`, `src/ui/booth-screens/officer.js`, `src/ui/counting.js`, `src/styles.css`
- Test: `e2e/demo.spec.js`

**Interfaces:**
- Consumes: `DemoEngine` (Task 2), `showWelcome` routing (Task 1).
- Produces (hooks, all optional, defaults = today's behaviour):
  - `pinPad({ label, onSubmit, allowRecovery, initial = '' })` — starts with `initial` digits entered.
  - `mountBooth(root, store, { onLeave, demo })` where `demo = { unlockPin: string, onChange?: (phase: string, ballotsCast: number) => void }`. With `demo`, the unlock-PIN prompt opens with `initial: demo.unlockPin` and a line "Demo: the officer's PIN is filled in. Tap OK."; `onChange` is called after every render with the booth phase and ballots cast so the narration can follow. `mountBooth` now **returns** `{ unmount(): void }` doing the same cleanup as `leave()` without calling `onLeave` (timers, listeners, countdown intervals).
  - `mountCounting(root, store, { onLeave })` now **returns** `{ unmount(): void, submitResult(result, expectedSessionCode): Promise<void> }`; `submitResult` runs the same path as a scan (`submit` with the given code), so the real messages and flag card appear.
  - `mountDemo(root, { onLeave }): Promise<void>` in `src/ui/demo.js`.
- Test ids: `demo-banner`, `demo-exit`, `demo-narration`, `demo-more-voters`, `demo-close-booth`, `demo-to-counting`, `demo-handover`, `demo-cheat`, `demo-again`, `demo-guide`, `demo-finish`.

**Step copy (from the spec, use verbatim):**

| Step | Narration | Demo buttons |
|---|---|---|
| 1 | "The officer checks this booth starts at zero, in front of the candidates' agents. Agents write down this session code." | (booth's own "Officer: start a vote") |
| 2 | "Pick one name for each post, check, and cast." After a vote: | "Vote again as another student" (booth's own button), `demo-more-voters` "Add 20 demo voters", `demo-close-booth` "Close the booth" |
| 3 | "At the counting table this QR code is scanned in seconds." | `demo-to-counting` "Go to the counting table" |
| 4 | "Every booth's result is combined in minutes, not hours." then, once all 4 are in: "The officer checks the agents' sheets for spare phones, then declares the result." | `demo-handover` "Hand Booth 1's QR to the counting table"; then the real declare button |
| 5 | "Now replay the day, but a volunteer secretly resets Booth 1 during polling and adds 10 votes." After: "The officer and agents check it together. It is not counted until they decide." | `demo-cheat` "Secretly reset Booth 1 and add 10 votes" |
| End | — | `demo-guide` "See how to run the real election" (shows the quick-guide steps as a simple page or link to the docs), `demo-again` "Try again", `demo-exit` "Exit demo" |

"Close the booth" in the demo closes through the engine with the demo close PIN (the officer-menu path is not required in the demo). The cheat is offered only after the result has been declared Final in step 4.

- [ ] **Step 1: Write failing tests** in `e2e/demo.spec.js` (both projects; `page.clock.install()` before `goto`):
  - `test('the whole demo: vote, count, declare, then the cheat is caught')`: `welcome-demo` → `demo-banner` has "DEMO – not a real vote" → `officer-unlock` → PIN pad shows 4 dots, click `pin-ok` → vote one name per post, `cast` → `page.clock.runFor(61_000)` and narration still matches the booth → `demo-more-voters` → `demo-close-booth` → closed screen shows `ballots-cast` "21" → `demo-to-counting` → `demo-handover` → `add-message` contains "Added booth 1 unit 1" → `declare-final`, `confirm-declare` → results heading "Final" → `demo-cheat` → `add-message` contains "Session code doesn't match what agents recorded", `flag-card` visible, results heading "Provisional".
  - `test('a full demo leaves the real election untouched')`: on a fresh device, read every key and value of `evm` via `page.evaluate` → run the whole demo including the cheat → `demo-exit` → `evm` keys and values are identical (and hold no `role`), and `indexedDB.databases()` does not list `evm-demo`. (A device with a stored role cannot reach the demo; the engine test in Task 2 covers `evm` holding a real role.)
  - `test('exit mid-ballot leaves nothing running')`: start demo, `officer-unlock`, OK, then `demo-exit` → `welcome-demo` visible → `clock.runFor(120_000)` → `welcome-demo` still visible, no `candidate-` buttons.
  - `test('reload mid-demo returns to welcome')`: start demo, reload → `welcome-demo` visible; start demo again → booth shows 0 ballots cast.
  - `test('double-tapping demo buttons acts once')`: after one vote, `demo-more-voters` `dblclick` → closed later shows 21 not 41; `demo-handover` `dblclick` → one Booth 1 row in `booth-list`.
- [ ] **Step 2: Run** `npm run build && npx playwright test e2e/demo.spec.js` → FAIL.
- [ ] **Step 3: Implement** the hooks (booth, pin pad, counting) — confirm `npx playwright test e2e/booth.spec.js e2e/counting.spec.js` still passes unchanged before going on.
- [ ] **Step 4: Implement** `src/ui/demo.js`: banner + narration card above a child element holding the mounted booth or counting screen; each demo button disabled while its action runs; switching screens always calls the previous mount's `unmount()` first; Exit / Try again call `engine.leave()` then `onLeave()` / restart.
- [ ] **Step 5: Check offline:** confirm `public/sw.js`'s asset list still covers the built app (the demo is inside the single-file bundle, so no change is expected); then with the preview server, load once, go offline in Playwright (`context.setOffline(true)`), reload, and start the demo → it works. Add this as `test('the demo works offline')` in `e2e/demo.spec.js` if `e2e/offline.spec.js`'s pattern allows.
- [ ] **Step 6: Run** `npm run build && npx playwright test` and `npx vitest run` → all PASS.
- [ ] **Step 7: Commit** `feat: 'see how it works' demo on the real screens`.

### Task 4: Docs, simulation, video

**Files:**
- Modify: `docs/quick-guide.md` (new first section "Try it first": open the link, tap "I want to see how it works"), `docs/returning-officer-guide.md`, `docs/officer-guide.md`, `docs/election-file-guide.md` (every "choose Booth unit / Counting station" becomes "tap I'm running the real election, then …"), `README.md` (one line on the demo), `scripts/make-video.mjs` (Part 0 opens with the welcome page and a frame "New here? Tap 'I want to see how it works' for a 3-minute demo.").

- [ ] **Step 1:** Update the docs and video script.
- [ ] **Step 2: Run** `npm run preview` in the background, then `node scripts/simulate.mjs` → "ALL CHECKS PASSED"; `node scripts/make-video.mjs` → writes `video/walkthrough.mp4`.
- [ ] **Step 3: Commit** `docs: welcome page and demo in the guides and video`.
