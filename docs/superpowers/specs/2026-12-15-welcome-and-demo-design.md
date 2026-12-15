# Welcome page and "See how it works" demo: design

Date: 2026-12-15. Status: draft for approval.

## Why

The app will be handed to people who know nothing about it: the student council president first, then perhaps faculty and the candidates. They get a link and expect it to explain itself. Today the link opens on "What is this device?" and a first-timer must create an election file, download it, load it and set two PINs before casting a single vote: about 10 minutes of setup before they see anything. That is where confidence is lost.

The user's priorities, in order: **first impressions**, then election-day robustness. Within the first impression, **"voting is easy" comes first, then "it can't be tampered with"**.

## Goals

- A newcomer opening the link understands in one line what the app is, and can try it within seconds, with nothing to download or set up.
- In about 3 minutes they vote as a student, see results combined across 4 booths, and see a tampering attempt caught.
- The demo runs the app's **real** screens and the **real** safety checks, so what it proves is true of the real app.

## Non-goals

- Election-day improvements (easier file transfer to devices, showing when a device is ready offline, more agent support). They are the user's second priority and a separate round of work after this one.
- Changing how a real election is set up, polled or counted, beyond the new first screen.
- A video or slideshow version of the demo.

## Anti-goals (a failure even if it works)

- **Demo data ever touching real data.** A demo vote must never be counted, shown or stored in a real election, and starting the demo must never change a real device's state.
- **A demo that looks staged.** If the "try to cheat it" step only shows a canned warning, it proves nothing and undermines trust once someone notices.
- **Making officers' election-day path harder** than one extra tap.
- **Long or text-heavy narration.** Each demo step says one or two short sentences.

## Constraints

- The app stays fully offline after the first visit: the demo and its sample election ship inside the app; no network requests.
- Same stack as today: plain JS modules, the `h()` DOM helper, IndexedDB via `openStore`, Vite single-file build, Vitest and Playwright.
- Works on a 360 px wide phone and on a laptop.
- A device that already has a role stored (a booth mid-election, the counting laptop) keeps opening straight into that role, as today. The welcome page appears only when no role is stored.

## Approaches considered

1. **Real screens in a separate demo storage space (chosen).** The demo opens its own IndexedDB database (`openStore('evm-demo')`), loads a built-in sample election, and mounts the real booth and counting screens against it. A thin guide layer narrates each step and moves the user on. The "cheat" erases and re-seals the demo booth through the real booth service, so the counting screen's real session-code check flags it. *Trade-off:* the booth and counting screens need small hooks so the guide can drive them, which adds some coupling.
2. **A scripted copy of the screens.** Static look-alike screens with canned outcomes. Faster to build and fully controllable, but it proves nothing and drifts from the real app over time. Rejected: works against the reason for the demo.
3. **A video.** Already exists (`video/walkthrough.mp4`). Asks the viewer to trust, not try. Rejected as the first impression; it stays as a companion.

The user chose 1.

## What the user sees (decided with the user)

### First screen: a welcome page with two doors (option B)

When no role is stored, the app opens on:

- Title: the app's name, and one line: "Voting for the student council, on phones, without internet."
- **"I want to see how it works"** → starts the demo.
- **"I'm running the real election"** → today's role choice (Booth unit, Counting station, Create election file), unchanged, with a way back to the welcome page.

### The demo (about 3 minutes)

Every demo screen shows a banner: **"DEMO – not a real vote"**, plus a way to leave ("Exit demo") that returns to the welcome page.

| Step | What happens | Narration (short) |
|---|---|---|
| 1. You're at Booth 1 | The demo booth is already set up and sealed (mock poll done, zero check done). The real sealed screen shows Booth 1 and its large session code. | "The officer checks this booth starts at zero, in front of the candidates' agents. Agents write down this session code." |
| 2. Vote as a student | The real ballot: one name per post, review, cast. The officer's unlock PIN is filled in by the demo rather than typed. | "Pick one name for each post, check, and cast." After: "Vote again as another student" or "Add 20 demo voters". |
| 3. Close the booth | The real closed screen: Booth 1's totals and QR code. | "At the counting table this QR code is scanned in seconds." → "Go to the counting table". |
| 4. Counting table | The real counting screen. The agents' session codes are already typed in (visible on screen). One button, "Hand Booth 1's QR to the counting table", adds Booth 1 without the camera; Booths 2, 3 and 4 are already added with pre-filled results. With every booth in, the real declare card appears and the user taps it to declare the result **Final**, showing the winners per post. | "Every booth's result is combined in minutes, not hours." Before declaring: "The officer checks the agents' sheets for spare phones, then declares the result." |
| 5. Try to cheat it | "Now replay the day, but a volunteer secretly resets Booth 1 during polling and adds 10 votes." The demo really erases the demo booth, sets it up and seals it again (new random session code), casts 10 votes, closes it, then starts a fresh count with the same agents' codes and Booths 2–4, and hands over the cheated Booth 1 result. | Booth 1 arrives **flagged: possible reset** (the real amber message "Session code doesn't match what agents recorded" and flag card). The result stays Provisional. "The officer and agents check it together. It is not counted until they decide." |
| End | | "See how to run the real election" → the plain-language quick guide; "Try again"; "Exit demo". |

Steps 1–4 come before step 5, matching "voting is easy first, then tamper-proof".

## How it works (decided)

- **Separate storage.** The demo uses its own database, `evm-demo`, never `evm`. Leaving the demo deletes the demo database. Starting the demo again starts fresh.
- **Real screens.** The demo mounts the real booth controller (`mountBooth`) and counting controller (`mountCounting`) on the demo store. The ballot, closed screen, counting results and flag card are the same code as on election day.
- **Real check in the cheat.** The reset in step 5 goes through `BoothService.erase`, `setup` and `seal`, so it gets a genuinely new random session code. The cheat is replayed on a **fresh count** (the real "Start a new count", keeping the agents' codes), so Booth 1 unit 1 has no earlier result: `addResult` then flags it as `session-mismatch` ("possible reset"), exactly as a phone reset during polling would be caught on the day. (Adding it on top of the step-4 tally would instead hit the `unit-clash` branch, "two devices sealed with the same unit", which tells the wrong story.)
- **Order and state.** The cheat is reachable only after step 4. "Try again" and "Exit demo" delete the `evm-demo` database. Every demo start begins fresh: a demo database left behind by a closed tab is deleted, never resumed. `erase` needs the booth closed, which it is by step 5.
- **Counting inputs.** The demo fills in the election file and the agents' expected session codes itself; they are visible on screen so the user sees what the officer would type. Results reach counting through a one-tap handover button instead of the camera.
- **Sample election.** A built-in election with fictional names: 4 posts (President, Vice President, General Secretary, Treasurer), 2–3 candidates each, no photos, 4 booths. Shipped in the app bundle.
- **Pre-filled booths.** Booths 2–4 are real `BoothResult` objects built with `buildResult` from fixed counts, with fixed session codes, so the totals add up and pass the checksum.

## Left to the builder

- How the guide layer drives the real screens: for example optional hooks on `mountBooth` / `mountCounting` (a `demo` option for an auto-filled PIN, and a way to hand a result to counting instead of the camera), or a small demo controller that calls the services directly and mounts screens per step. Whatever is chosen, election-day behaviour must not change when the demo is not running.
- Exactly where narration sits on each screen (a card above the real content is the expectation).
- The pre-filled counts for Booths 2–4 (believable, roughly 70–80 ballots each, winners not all from Booth 1's choices).
- Whether "Add 20 demo voters" picks randomly or uses a fixed spread.
- Test plumbing for the welcome page: existing Playwright specs start by clicking a role; update the shared helpers to click "I'm running the real election" first (preferred over a test-only URL flag).
- Whether `public/sw.js`'s asset list needs any change (the demo is in the single-file bundle, so likely not; check).
- Test coverage: at minimum one Playwright test walking the whole demo on the phone and desktop projects; a test that the real `evm` database is untouched after a full demo run (including the cheat); and a test that a device with a stored role still skips the welcome page.

## Calls made after the builder check (not discussed with the user)

- The cheat is replayed on a fresh count so it shows the real "possible reset" flag (see above).
- The user taps the real declare button in step 4, with one line explaining it, rather than the demo declaring for them.
- Agents' codes are filled in by the demo and shown; the QR handover is one tap, no camera.
- The demo always starts fresh.

## Open questions

None at the time of writing.

## Addendum (2026-12-15): the look of the app, "civic and official"

Chosen by the user from four directions (civic and official, campus fresh, clear and calm, voting-machine). The college has no colours or logo of its own. Reason: the people who must trust the app first (the president, faculty, candidates) expect an election to look serious.

- **Palette:** navy `#14213d` (headers, primary buttons, selected candidate), ivory `#f6f1e7` (page background), gold `#c9a227` (header underline, highlights, demo strip, winner rows). Gold is never used for small text.
- **Meaning colours stay:** green = done, amber = needs a decision, red = danger (Close poll, Erase).
- **Every screen** opens with a navy header bar (its title) with a thin gold line under it.
- **Type:** headings in the device's built-in serif (Georgia, Iowan Old Style, then any serif); body in the system sans-serif. No font is downloaded.
- **Demo:** the "DEMO – not a real vote" strip is gold with navy text; the mock-poll banner uses the same gold.
- **Printed result:** stays black on white for photocopying.
- **Unchanged:** large tap targets, every text and test id, every behaviour. Text must keep at least 4.5:1 contrast with its background (3:1 for large text).
- **Order:** the restyle is done first, so the welcome page and demo are built in the new look.
