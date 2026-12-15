# NMIMS Portal Look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle every screen of the voting app in the NMIMS student-portal look (brick-red header, portal-navy actions, white pages, 4 px corners, device font, Title Case labels) without changing any behaviour.

**Architecture:** Task 1 rewrites `src/styles.css` around new CSS variables and rewrites the look tests to the new values. Task 2 adds the few markup pieces the look needs (radio circles, warning icons, code panels, header status tags) and moves buttons onto the right colour roles. Task 3 adds a slide-up message for short success confirmations. Task 4 applies Title Case to the app's own labels and carries the new wording into tests, guides, video and simulation.

**Tech Stack:** Plain JS ES modules, `h()` / `setChildren` (`src/ui/dom.js`; always `setChildren`, never `replaceChildren`), Vite + vite-plugin-singlefile, Vitest, Playwright (projects `desktop` and `phone-360`).

**Spec:** `docs/superpowers/specs/2026-12-15-portal-look-design.md` (read it whole, including "Calls made after the builder check"); mockup `docs/superpowers/specs/2026-12-15-portal-look-mockup.html`.

## Global Constraints

- Colours: brand `#9C231B` (header bar, white text); primary `#071E38` (main actions, chosen candidate, key figures); primary container `#E7ECF3`; page `#FFFFFF` on booth/welcome/role/demo screens, `#F5F6F8` with white cards on the counting station and Create Election screens; outlines `#CED4DA` (inputs, list items), `#D4D7DD` (cards), `#E4E3E6` (table row dividers); text `#1C1B1F`, muted `#56595F`; danger `#C62828`; done = existing `--ok` `#0a5c2e`; amber alert box unchanged.
- Gold `#c9a227`, navy `#14213d` and ivory `#f6f1e7` disappear entirely; no Georgia or any serif.
- Font: `-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif`; codes and pasted text in the device monospace (`ui-monospace, monospace`). Headings weight 500. Root size stays 18 px. No downloaded fonts, icon fonts or component libraries; the build stays one offline file.
- Corners 4 px on buttons, inputs, list items, cards, panels. 1 px outlines replace the 2–3 px black borders. No shadows; no ripples.
- Green only for Cast My Vote, Declare Final Result (and its confirm) and the Vote Recorded screen. Every other main action is navy.
- Red never a main action. Danger buttons = white, 2 px `#C62828` outline, red text, inline warning-triangle SVG (`aria-hidden="true"`). Solid `#C62828` only on the final confirming button of Close Poll, Erase This Device and Start a New Count; fatal screen, tie banner and INVALID banner solid `#C62828`.
- Mock Poll, Preview and Demo banners: navy `#071E38` strip, white bold text, text unchanged.
- Focus: two-layer `box-shadow` (2 px white, then 3 px `#071E38`) on every focusable element. Pressed: colour change only; transitions off under `prefers-reduced-motion`.
- Text contrast ≥ 4.5:1 (≥ 3:1 for large text). Tap targets ≥ 56 px tall; big main buttons ≥ 64 px; candidate rows ≥ 64 px.
- Print unchanged: black on white, header unfilled, plain tables.
- No change to voting, counting, PINs, storage, the QR path, timers or step order. No test id changes. No behaviour assertion dropped or loosened.
- Work on branch `portal-look`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push; never publish.
- Playwright reuses a preview server on port 4173: always `npm run build` before `npx playwright test`. Known flaky: `e2e/booth.spec.js` "full booth day" under full-suite load (rerun alone if it fails).

## Review Focus

1. A long candidate name (e.g. 40 characters) on a 360 px phone: the row wraps the name beside the radio circle; nothing overflows or truncates. (Task 2)
2. A slide-up message shown on an officer screen must not linger onto the voter's ballot or cover its bottom buttons: it disappears when the screen changes. (Task 3)
3. The keyboard focus ring is visible on the red header area, on navy banners and on navy buttons, not just on white. (Task 1)
4. The disabled Next button (no candidate chosen yet) must look clearly different from the enabled secondary Back button. (Task 1)
5. Muted text on the `#F5F6F8` laptop page keeps ≥ 4.5:1 contrast. (Task 1)

---

### Task 1: The stylesheet and the look tests

**Files:**
- Modify: `src/styles.css`
- Modify: `e2e/look.spec.js` (rewrite the expected values; keep every check)
- Modify: `e2e/design-audit.spec.js` (colour values only)

**Interfaces:**
- Produces CSS variables `--brand`, `--primary`, `--primary-container`, `--page`, `--card`, `--outline`, `--outline-card`, `--divider`, `--fg`, `--muted`, `--danger`, `--ok`, and the classes later tasks use: `.btn` (secondary: white, 1 px navy outline), `.btn.big` (navy filled), `.btn.primary` (green filled — only for "complete" actions), `.btn.danger` (solid red, final confirm only), `.btn.danger-text` (outlined red, holds an icon), `.banner` (navy strip), `.code-panel` with `.code-panel-label` and `.code-panel-code`, `.status-tag`, `.radio`, `.snack` (Task 3 uses it), page modifier `.screen.surface` (grey page + white cards).

- [ ] **Step 1: Rewrite the look tests to the new values (they fail)**

In `e2e/look.spec.js` rename and re-point the existing tests; keep their flows:
- `'screens use the portal look'`: body background `rgb(255, 255, 255)`; welcome `h1` background `rgb(156, 35, 27)`, colour `rgb(255, 255, 255)`; `h1` font-family does not contain `Georgia` and contains `system-ui`.
- `'the mock-poll banner is a navy strip'`: banner background `rgb(7, 30, 56)`, colour `rgb(255, 255, 255)`.
- keep `'the title bar is full width and first, even under a banner'` unchanged.
- `'a winner row is tinted and tagged'`: winner `td` background `rgb(231, 236, 243)`; a `Winner` tag is visible in the row.
- `'a selected candidate is outlined in navy'`: selected candidate background `rgb(231, 236, 243)`, border colour `rgb(7, 30, 56)`.
- keep `'the printout stays black on white'` unchanged.
- keep `'text keeps its contrast'`; add the counting station screen at 1280 px to its walk so muted text on `#F5F6F8` is checked.
- add `'the focus ring shows on navy and white'`: focus `officer-unlock` (navy) and `officer-menu` (white) with the keyboard; each has a computed `box-shadow` containing `rgb(7, 30, 56)` and `rgb(255, 255, 255)`.
- add `'disabled Next looks different from Back'`: on the ballot before choosing, `ballot-next` background is not equal to `ballot-back` background, and `ballot-back` has a `1px` border.

In `e2e/design-audit.spec.js` replace old colour literals: `rgb(20, 33, 61)` → `rgb(7, 30, 56)`; `rgb(164, 0, 0)` → `rgb(198, 40, 40)`.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run build && npx playwright test e2e/look.spec.js e2e/design-audit.spec.js`
Expected: FAIL on the colour, font and focus checks.

- [ ] **Step 3: Rewrite `src/styles.css`**

Replace the palette and the civic rules with the Global Constraints' values: variables above; device font; `.screen > h1` as the full-bleed `--brand` bar (keep `order:-1`, full-bleed margins and padding, drop the gold border); buttons, inputs, cards, tables (row dividers only, right-aligned tabular numbers), banners, focus and pressed rules as specified; `.screen.surface` for the grey laptop page; keep every existing class name that markup uses today working (restyle, don't remove) so this task changes no markup. Keep the `@media print` block's effect identical.

- [ ] **Step 4: Run the look tests and the whole suite**

Run: `npm run build && npx playwright test && npx vitest run`
Expected: all pass (only the two look specs changed).

- [ ] **Step 5: Commit**

```bash
git add src/styles.css e2e/look.spec.js e2e/design-audit.spec.js
git commit -m "feat: NMIMS portal look stylesheet"
```

### Task 2: Markup touches and colour roles

**Files:**
- Modify: `src/ui/dom.js`, `src/ui/booth-screens/ballot.js`, `src/ui/booth-screens/officer.js`, `src/ui/booth-screens/closed.js`, `src/ui/booth-screens/setup.js`, `src/ui/counting.js`, `src/ui/counting-screens/results.js`, `src/ui/counting-screens/add.js`, `src/ui/create.js`, `src/ui/demo.js`, `src/styles.css`
- Test: `e2e/look.spec.js`

**Interfaces:**
- Consumes: Task 1's classes.
- Produces in `src/ui/dom.js`: `warnIcon(): SVGElement` (inline triangle, `aria-hidden="true"`, `currentColor`); `codePanel({ label: string, code: string, testid?: string }): HTMLElement` (`.code-panel` with label and monospace code; the code element carries `testid`); `statusTag(text: string, testid?: string): HTMLElement` (`.status-tag`, placed as the h1's next sibling).

- [ ] **Step 1: Write the failing tests** (in `e2e/look.spec.js`)

- `'candidates show a radio circle'`: each `[data-testid^="candidate-"]` contains one `.radio`; after choosing, the chosen one's `.radio` has a filled dot (`::after` background `rgb(7, 30, 56)` or an inner element with that background).
- `'a long candidate name wraps beside its radio'` (phone-360 only): load a config whose first candidate is 40 characters; the candidate's `scrollWidth <= clientWidth` and its height grows above 64 px.
- `'danger buttons carry a warning icon and an outline'`: officer menu `close-poll` (or the menu's Close Poll test id) has a red `rgb(198, 40, 40)` text colour, white background and contains an `svg[aria-hidden="true"]`; its final confirm button has background `rgb(198, 40, 40)`.
- `'session codes sit in a code panel'`: on the sealed booth screen and the closed screen the session code is inside `.code-panel`, and no element has a `dashed` border style.
- `'green is only for completing'`: `ballot-cast` and `confirm-declare` backgrounds are `rgb(10, 92, 46)`; `officer-unlock`, `seal`, `pin-ok` (enabled) and the Create Election save button are `rgb(7, 30, 56)`.
- `'the booth header carries its status'`: sealed booth shows a `.status-tag` with text `Polling Open` directly after the h1; mock phase shows `Mock Poll`; closed shows `Poll Closed`; the h1's accessible name is unchanged.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run build && npx playwright test e2e/look.spec.js`
Expected: the six new tests FAIL.

- [ ] **Step 3: Implement**

- `ballot.js`: add a `.radio` span as the first child of each candidate button.
- Danger buttons (menu Close Poll, Erase This Device, flag Reject, Start a New Count, Remove post / Remove candidate tools): class `btn danger-text` (tools keep `tool danger-text`) plus `warnIcon()`. Final confirms of Close Poll, Erase This Device, Start a New Count: `btn danger`. Flag Accept: `btn` with a 2 px navy outline matching Reject's weight.
- Replace `.code`, `.code-box` / `.big-code` usages in `setup.js`, `officer.js`, `closed.js`, `create.js` with `codePanel()`, keeping every test id on the code text.
- Colour roles: `btn primary` only on Cast My Vote and Declare / confirm-declare; Create Election save and any other `btn big primary` become `btn big`; PIN OK key navy.
- `results.js`: `.declare` panel becomes a white card with a 4 px green left rule.
- Header tags: booth screens add `statusTag()` (`Mock Poll` / `Polling Open` / `Poll Closed`); counting adds `Final · Declared` once declared.
- Counting station and Create Election screens get `.surface`.
- `demo.js`: narration card loses the serif, gets a 4 px brand-red left rule.

- [ ] **Step 4: Run everything**

Run: `npm run build && npx playwright test && npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/ui src/styles.css e2e/look.spec.js
git commit -m "feat: radio circles, warning icons, code panels, header tags and colour roles"
```

### Task 3: Slide-up messages for short successes

**Files:**
- Create: `src/ui/snackbar.js`
- Modify: `src/ui/booth.js` (or the screen that renders `flash`), `src/ui/create.js`, `src/styles.css`
- Test: `e2e/look.spec.js`

**Interfaces:**
- Consumes: Task 1's `.snack` class.
- Produces: `showSnack(text: string, { testid?: string, ms = 5000 } = {}): void` — one shared `.snack` element appended to `document.body` with `role="status"`; replaces any current snack; hides after `ms`. `clearSnack(): void` — hides it at once.

- [ ] **Step 1: Write the failing tests**

- `'a copy confirmation slides up and goes'`: on Create Election saved screen, tap Copy File Text; `.snack` is visible with the copied text; after `page.clock.runFor(5_100)` it is hidden.
- `'a slide-up message never follows onto the ballot'`: trigger a success `flash` on an officer screen (e.g. reset mock votes if it shows one; otherwise the copy flow), then tap `officer-unlock`, enter the PIN; on the ballot `.snack` is hidden.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run build && npx playwright test e2e/look.spec.js -g "slide"`
Expected: FAIL.

- [ ] **Step 3: Implement**

Use `showSnack` only for success confirmations with no follow-up action (spec call 4). Errors and warnings in `flash`, `add-message`, `create-message` stay inline. The existing test id of a converted message moves to the snack text. Call `clearSnack()` whenever the booth or counting view re-renders to a different screen.

- [ ] **Step 4: Run everything**

Run: `npm run build && npx playwright test && npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/ui src/styles.css e2e/look.spec.js
git commit -m "feat: slide-up messages for short success confirmations"
```

### Task 4: Title Case, and the same words everywhere

**Files:**
- Modify: labels in `src/ui/**/*.js`
- Modify: text expectations in `e2e/*.spec.js`; `scripts/simulate.mjs`; `scripts/make-video.mjs`
- Modify: `docs/quick-guide.md`, `docs/officer-guide.md`, `docs/returning-officer-guide.md`, `docs/election-file-guide.md`, `docs/dry-run-checklist.md`, `docs/agents-briefing.md`, `README.md` (quoted labels only)

**Interfaces:**
- Consumes: nothing new.

- [ ] **Step 1: Inventory**

List every button label, `h1`, `h2`, table caption and status tag string in `src/ui/` (not sentences, not values from the election file). Write the before → after list into the commit message body.

- [ ] **Step 2: Apply Title Case**

Rule (spec): capitalise major words; keep a, an, the, and, or, of, to, in, on, for, at, by, then lower case unless first; keep "Booth 1 · Unit 1"; keep banners' existing text; keep PIN / QR / ID capitals. Examples: "Officer: Start a Vote", "Close Poll", "Declare Final Result", "I Want to See How It Works", "I'm Running the Real Election", "Add Another Booth Result", "Type Numbers Instead".

- [ ] **Step 3: Carry the words**

Update tests' expected text (casing only), `simulate.mjs` and `make-video.mjs` captions/steps, and every quoted label in the guides and README so they match the app exactly.

- [ ] **Step 4: Run everything, the simulation and the video**

Run: `npx vitest run && npm run build && npx playwright test`
Expected: all pass.
Run: `npm run preview -- --port 4173 --strictPort &` then `node scripts/simulate.mjs`, then stop the preview server.
Expected: `ALL CHECKS PASSED`.
Run: `node scripts/make-video.mjs` (background; minutes).
Expected: `video/walkthrough.mp4` written.

- [ ] **Step 5: Commit**

```bash
git add src/ui e2e scripts docs README.md
git commit -m "feat: Title Case labels, matched in tests, guides, video and simulation"
```
