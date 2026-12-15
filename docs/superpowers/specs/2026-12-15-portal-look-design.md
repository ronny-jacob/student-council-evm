# The NMIMS portal look: design

Date: 2026-12-15. Status: draft for approval.
Replaces the look in the addendum of `2026-12-15-welcome-and-demo-design.md` ("civic and official": navy, ivory, gold, Georgia). Everything else in that design still stands.
Mockup: `2026-12-15-portal-look-mockup.html` (open it in a browser: ballot, booth waiting, officer menu, counting laptop final result).

## Why

The user's verdict on the current look: "it looks like it's made in 1998". The causes, found in `src/styles.css`: 2–3 px near-black borders on almost every button, box and table; flat white boxes on a beige page; Georgia serif headings; spreadsheet-style black table grids; dashed borders around codes.

The user wants it modern but **serious and formal**, with the **generous spacing and type sizes** shown in the Material-style mockups, in **NMIMS colours** taken from the student portal students use every day (portal.svkm.ac.in), using the **device's own font**, and with **capitals wherever necessary** (Title Case on titles and buttons).

## Goals

- Every screen (welcome, role, create election, booth, demo, counting laptop) looks like a current, formal institutional app that belongs next to the NMIMS student portal.
- Nothing reads as dated: no heavy black outlines, no serif, no dashed boxes, no black table grids.
- Colour meaning stays unambiguous: a red button only ever means "careful".

## Non-goals

- Any change to voting, counting, PINs, storage, the QR path, timers, or the order of steps. Every existing behaviour test keeps passing.
- The NMIMS crest or logo (colours only: no question of an unofficial page using the official mark).
- New features or new copy beyond capitalisation and the small additions listed below.

## Anti-goals

- **Red as a main action colour.** It would blur the danger signal on Close Poll, Erase and Reject.
- **Playful or consumer-app feel:** pill-shaped buttons, big rounded corners, bouncy motion, ripples.
- **A heavier app:** no downloaded fonts, icon fonts or component libraries; the app stays a single offline file.
- **Print changing.** Signed result sheets stay plain black on white.

## Approaches considered

1. **Swap the stylesheet only.** Cheapest; but cannot add the radio circles, warning icons or slide-up messages, which need small markup additions.
2. **New stylesheet plus small screen touches.** Full look, no behaviour change. **Chosen by the user.**
3. **Google's Material component library.** Real Material components; adds a large library to a single offline file and means rebuilding every screen around the components, risking behaviour that 150 tests cover. Rejected.

## The look (decided)

### Colours (from portal.svkm.ac.in)

| Role | Value | Used for |
|---|---|---|
| Brand | `#9C231B` (portal Login button) | The header bar on every screen. White text on it. |
| Primary | `#071E38` (portal Submit / Send OTP) | Main actions (Next, Officer: Start a Vote, Continue, Scan QR), the chosen candidate's border and radio, key figures (ballots cast, session code). |
| Primary container | `#E7ECF3` | Chosen candidate fill, winner rows, tinted panels. |
| Page | `#FFFFFF` on phones; `#F5F6F8` behind white cards on the counting laptop | |
| Outline | `#CED4DA` (inputs, list items), `#D4D7DD` (cards), `#E4E3E6` (table row dividers) | Thin 1 px lines replace the black borders. |
| Text | `#1C1B1F`; muted `#56595F` | |
| Danger | `#C62828` | Outlined + warning icon on danger buttons; solid only on the final "yes, do it" step of an irreversible action. |
| Done | the current green (`--ok`, `#0a5c2e`) | Vote recorded tick, "done" notices, Cast My Vote. |
| Needs a decision | the current amber alert box | Flags and questions, unchanged in meaning. |

Gold, navy `#14213d` and ivory go entirely. Text contrast stays ≥ 4.5:1 (≥ 3:1 for large text); white on `#9C231B` and on `#071E38` both pass.

### Type

- The device's own font everywhere (the portal's stack: `-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif`). Session codes, config IDs and pasted election text in the device's monospace font.
- Weights 400 / 500 / 600 / 700; headings 500 (not bold-black). Body size stays 18 px root.
- **Capitals:** Title Case for screen titles, section headings and button labels (e.g. "Officer: Start a Vote", "Close Poll", "Declare Final Result", "I Want to See How It Works", "Add Another Booth Result"); small words (a, an, the, and, or, of, to, in, on, for, at, by, then) stay lower case unless first. Sentences — instructions, messages, errors, narration, help text — stay in sentence case. Session codes stay in capitals as now. Short status tags in the header ("Polling Open", "Final · Declared") are Title Case too.

### Shape, spacing, depth

- Corners 4 px on buttons, inputs, list items, cards and panels.
- Spacing and sizes as in the mockup, scaled to the real 360 px phone: 16 px screen padding, 10–12 px between items, list items ~15 px vertical padding, header ~18 px padding with a 23–24 px title, buttons ≥ 56 px tall (the big main buttons ≥ 64 px), candidate rows ≥ 64 px tall.
- No shadows on phones; on the counting laptop, white cards on the `#F5F6F8` page with a 1 px outline (no shadow needed).
- Pressed state: buttons darken slightly while pressed (no ripple, no animation beyond ~100 ms colour change). Keyboard focus: a 3 px `#071E38` ring with a 2 px white gap, visible on every surface.

### Components

- **Header bar:** brand red, full width, first on every screen (as today's title bar), white title, optional short status tag under it. No gold underline.
- **Buttons:** primary = solid navy, white text. Secondary = white with a 1 px navy outline, navy text. Danger = white with a 2 px `#C62828` outline, red text, and a small inline warning-triangle icon (SVG, `aria-hidden`). Disabled = light grey fill, grey text (as today's disabled, retinted).
- **Candidate rows (ballot):** white rows with a 1 px outline and a radio circle on the left; the chosen row gets the primary container fill, a 2 px navy outline and a filled navy radio dot.
- **Session code panels:** white panel, 1 px outline, 4 px brand-red rule down the left edge, small muted label above, code large in monospace navy. Replaces the dashed boxes everywhere (booth idle, sealed, closed, demo, counting).
- **Tables:** no outer grid; 1 px row dividers; numbers right-aligned with tabular figures; header row in muted 500 weight. Winner rows: primary container fill, bold, and a small navy "Winner" tag.
- **Slide-up messages (snackbar):** a dark bar at the bottom of the screen for short success confirmations that need no action (e.g. "Added booth 1 unit 1.", "Recovery code copied"): `role="status"`, stays ~5 s, also stays readable inline for tests if the builder needs (see below). Errors, flags, questions and the "Final result declared" notice stay inline as today.
- **Banners:** "MOCK POLL: test votes only", "PREVIEW: nothing is recorded" and the demo strip "DEMO – not a real vote" become a navy (`#071E38`) strip with white bold text — distinct from the red header and from danger. Their text stays exactly as is (these are already capitals or fixed phrases).
- **Vote recorded:** the current big green tick screen, restyled into the new header and font.
- **Fatal screen:** stays solid red (it is a genuine alarm).
- **Print:** unchanged rules — black on white, no header fill, plain tables.

## What changes in the screens' structure

Small additions only:

- Radio circle element inside each candidate button.
- Warning icon inside danger buttons (Close Poll, Erase This Device, Reject, Start a New Count, Remove post/candidate where styled as danger).
- A snackbar element and a helper to show it, used for success confirmations that are currently inline green notices with no action attached.
- Header status tags where the mockup shows them (booth: "Polling Open" / "Mock Poll" / "Poll Closed"; counting: "Final · Declared" once declared).
- Title Case on titles and button labels throughout `src/ui/`.

## Consistency outside the app

The new capitalisation must match everywhere a button is named: the guides in `docs/` and `README.md`, the walkthrough video captions (`scripts/make-video.mjs`), the simulation (`scripts/simulate.mjs`) and the tests. Tests change only the expected text casing; no assertion is weakened, no test id changes.

## Left to the builder

- Exact CSS structure and variable names; whether the snackbar also leaves an inline copy for screen readers.
- Exact pressed-state shade and icon drawing.
- Which success notices qualify for the snackbar (only ones with no follow-up action; when unsure, leave inline).
- Laptop layout details for results (one or two cards per row) within the mockup's spirit.

## Calls made after the builder check (author's calls, for the user to check)

1. **Tests.** `e2e/look.spec.js` becomes the spec of the new look: its colour, font and banner expectations are rewritten to the new values (it stays a full guard: same checks, new values, plus contrast). `e2e/design-audit.spec.js` colour expectations update the same way. Every other test changes only expected text casing. No behaviour assertion is dropped or loosened; no test id changes.
2. **Which buttons are green.** Green (`--ok`) only where something is completed for the record: **Cast My Vote** and **Declare Final Result** (and the Vote Recorded screen). Every other main action is navy — Next, Officer: Start a Vote, Continue, Seal Booth and Start Real Poll, Scan QR, Load Election, Save, Set Up This Booth, the PIN pad's OK key. The green `.declare` panel becomes a white card with a green left rule.
3. **Red.** Danger buttons (Close Poll, Erase This Device, Reject, Start a New Count, Remove Post, Remove candidate) are the outlined red with the warning icon, including the small Create Election tools (outline + icon at their smaller size). Solid `#C62828` only on the final confirming button of Close Poll, Erase This Device and Start a New Count. Declaring is not a danger: its confirm stays green. The fatal screen, the tie banner and the INVALID banner stay solid red, retinted to `#C62828`. Error text and the error box use `#C62828`. Accept and Reject on a flag stay equal weight: both secondary (navy outline); Reject's red outline and icon are allowed only if Accept gets the same outline weight in navy.
4. **Snackbar.** Used only for short success confirmations with no follow-up action (e.g. "Added booth 1 unit 1.", "Recovery code copied", "Copied"). The snackbar element carries the existing test id and `role="status"`, slides up, and hides after 5 s; tests that read it do so before it hides. "Final result declared…" stays inline (the mockup's dark bar there is superseded). The demo shows the same snackbar; the video and simulation capture it as it appears.
5. **Header.** The header is the `.screen > h1` bar as today, now brand red. A status tag, where shown, is a sibling element directly after the h1 inside the same red band (so the heading's accessible name is unchanged). Banners (Mock Poll, Preview, Demo) sit directly under the red header. The demo's sticky bar stays at the very top, above the header, as now (navy strip + Exit Demo).
6. **Laptop surfaces.** The counting station screen uses the `#F5F6F8` page with white cards at every width; the Create Election screen uses the same treatment. Booth, welcome, role and demo screens use a white page. 16 px padding everywhere.
7. **Title Case scope.** Apply mechanically to every button label, `h1`, `h2`, table caption, header status tag and banner-free fixed label in `src/ui/`. Not to: sentences (instructions, messages, errors, narration, help), field labels that are sentences, and anything from the election file (post and candidate names, election name). Booth titles stay "Booth 1 · Unit 1". Guides, README, video captions and simulation steps quote the new labels exactly; no other doc changes.
8. **Everything else** (demo narration card, PIN keys, check boxes, QR border, Create Election candidate rows and thumbnails): the same thin-outline, 4 px-corner system. The demo card loses the serif and gets a brand-red left rule. PIN digit keys stay white with an outline.
9. **Focus and pressed.** Focus ring as two-layer `box-shadow` (2 px white then 3 px navy) so it shows on red, navy and white. Pressed state is a colour change only, with `transition` disabled under `prefers-reduced-motion`.
10. **Print.** Unchanged; the existing print assertions in `look.spec.js` stay as they are.
