# Student Council Digital Voting Machine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An offline web app that turns any phone, tablet or laptop into an EVM-style booth unit for 4 posts, plus a counting-station mode that combines booth results from QR codes or typed numbers.

**Architecture:** Plain JavaScript ES modules. Pure logic modules (config, booth state machine, result encoding, counting) are unit-tested in Node. A small IndexedDB store holds each device's whole state as **one record**, updated in one readwrite transaction per action, which makes each cast atomic. A vanilla-DOM UI sits on top. Vite builds one self-contained `index.html` (all JS/CSS inlined), shipped with a service worker and a web manifest so it installs and runs offline.

**Tech Stack:** Node 22, Vite 6 + `vite-plugin-singlefile`, Vitest 3 + `fake-indexeddb`, Playwright (Chromium) for end-to-end tests, `qrcode` (encode), `jsqr` (decode), Web Crypto `crypto.subtle` for SHA-256.

**Spec:** `docs/2026-12-10-student-council-evm-design.md` (approved 2026-12-11). Read it before starting any task.

**Project root:** `/Users/ronnyjacob/Claude Code/student-council-evm` (all paths below are relative to it).

## Global Constraints

- No network requests at runtime other than loading the app itself. No analytics, no CDN fonts, no external assets.
- Store **only** running counters + ballots cast. **No individual ballot records, no timestamps, no order** anywhere in storage, results or logs.
- **No NOTA.** Not in the ballot, not a config option.
- **Exactly one candidate per post is mandatory.** "Next" disabled until a candidate is picked; "Cast vote" enabled only when every post has a selection.
- Unlock PIN and close PIN are 4–6 digits and must differ. Recovery code works wherever the close PIN does.
- Tallies are never visible on a booth before `closed`, except during the mock poll (before sealing).
- A closed poll can never be reopened.
- Results are tagged **booth + unit**. Booth numbers run 1..`config.booths` (4 for this election).
- Ties are flagged, never resolved.
- Targets: Safari on iPadOS/iOS 16+, Chrome on Android 110+, desktop Chrome/Edge/Firefox current. Usable at 360px width. Tap targets ≥ 48px, high contrast.
- Built output: `dist/index.html` (self-contained), `dist/sw.js`, `dist/manifest.webmanifest`, `dist/icon-512.png`. Relative paths (`base: './'`) so it works under a GitHub Pages sub-path.

## Review Focus

1. **Double tap on "Cast vote"** → exactly one ballot recorded. *(Test in Task 4: two concurrent `cast()` after one `unlock()`.)*
2. **Page reload or crash mid-ballot** (unlocked, some posts picked) → device comes back locked, nothing counted. *(Test in Task 4: new service instance after unlock → `ballotOpen === false`, `ballotsCast` unchanged.)*
3. **Voter guessing the PIN on the idle screen** → after 5 wrong PINs, all PIN entry is refused for 30 s. *(Test in Task 4.)*
4. **Officer closes the poll while a voter is mid-ballot** → the open ballot is discarded, not counted. *(Test in Task 4.)*
5. **A post with all-zero votes, or a tie, at counting** → shown as a tie with every tied candidate listed, no winner picked. *(Test in Task 6.)*

---

### Task 1: Project scaffold and crypto helpers

**Files:**
- Create: `package.json`, `vite.config.js`, `vitest.config.js`, `.gitignore`, `index.html`, `src/main.js` (placeholder `document.body.textContent = 'EVM'`)
- Create: `src/crypto.js`
- Test: `test/crypto.test.js`

**Interfaces:**
- Produces:
  - `CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'` (32 chars, no 0/O/1/I)
  - `sha256Hex(text: string): Promise<string>` (64 lowercase hex)
  - `randomCode(groups: number[]): string`: groups of `CODE_ALPHABET` chars joined by `-`, from `crypto.getRandomValues`
  - `randomSalt(): string` (32 lowercase hex)
  - `hashPin(pin: string, salt: string): Promise<string>` = `sha256Hex(salt + ':' + pin)`
  - `canonicalJson(value: unknown): string`: `JSON.stringify` with object keys sorted recursively, arrays kept in order

- [ ] **Step 1: Initialise the repo and tooling**

Run in the project root: `git init`, `npm init -y`, `npm i -D vite vite-plugin-singlefile vitest fake-indexeddb @playwright/test`, `npm i qrcode jsqr`, `npx playwright install chromium`.
Set `"type": "module"` and scripts: `"dev": "vite"`, `"build": "vite build"`, `"preview": "vite preview --port 4173 --strictPort"`, `"test": "vitest run"`, `"e2e": "playwright test"`.
`vite.config.js`: `base: './'`, `plugins: [viteSingleFile()]`. `vitest.config.js`: `test: { include: ['test/**/*.test.js'], environment: 'node' }`. `.gitignore`: `node_modules`, `dist`, `test-results`, `playwright-report`.

- [ ] **Step 2: Write the failing test** `test/crypto.test.js`

```js
import { describe, it, expect } from 'vitest';
import { sha256Hex, randomCode, randomSalt, hashPin, canonicalJson, CODE_ALPHABET } from '../src/crypto.js';

describe('crypto', () => {
  it('sha256Hex matches the known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('randomCode has the requested groups from the safe alphabet', () => {
    const code = randomCode([3, 3]);
    expect(code).toMatch(/^[23456789A-HJ-NP-Z]{3}-[23456789A-HJ-NP-Z]{3}$/);
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(new Set(Array.from({ length: 50 }, () => randomCode([3, 3]))).size).toBeGreaterThan(45);
  });
  it('randomSalt is 32 hex chars', () => expect(randomSalt()).toMatch(/^[0-9a-f]{32}$/));
  it('hashPin depends on salt and pin', async () => {
    expect(await hashPin('1234', 'a')).not.toBe(await hashPin('1234', 'b'));
    expect(await hashPin('1234', 'a')).toBe(await sha256Hex('a:1234'));
  });
  it('canonicalJson sorts keys recursively', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, 1], c: 0 } })).toBe('{"a":{"c":0,"d":[2,1]},"b":1}');
  });
});
```

- [ ] **Step 3: Run it and confirm it fails.** Run: `npx vitest run test/crypto.test.js`. Expected: FAIL, cannot resolve `../src/crypto.js`.
- [ ] **Step 4: Implement `src/crypto.js`** with the signatures above, using `globalThis.crypto` (works in browsers and Node 22).
- [ ] **Step 5: Run it and confirm it passes.** Run: `npx vitest run test/crypto.test.js`. Expected: 5 passed.
- [ ] **Step 6: Commit.** `git add -A && git commit -m "chore: scaffold project and crypto helpers"`

---

### Task 2: Election config parsing and config ID

**Files:**
- Create: `src/config.js`, `fixtures/sample-election.json`
- Test: `test/config.test.js`

**Interfaces:**
- Consumes: `sha256Hex`, `canonicalJson` (Task 1)
- Produces:
  - Config format (JSON file):
    ```json
    { "electionName": "Student Council Election 2026", "booths": 4,
      "posts": [ { "id": "pres", "title": "President",
                   "candidates": [ { "id": "p1", "name": "…", "photo": "data:image/png;base64,…" } ] } ] }
    ```
    `photo` is optional.
  - `class ConfigError extends Error`
  - `parseConfig(text: string): ElectionConfig`: returns the parsed object; throws `ConfigError` with a human-readable message when the input is invalid
  - `configId(config: ElectionConfig): Promise<string>` = first 6 chars of `sha256Hex(canonicalJson(config))`, uppercased

Validation rules: valid JSON; `electionName` is a non-empty string; `booths` is an integer 1–20; `posts` has length ≥ 1 with unique `id`s and non-empty `title`; each post has ≥ 1 candidate; candidate `id`s are unique within the post; `name` is non-empty; `photo`, if present, starts with `data:image/`. Unknown keys are rejected (this keeps "NOTA"-style extensions out).

`fixtures/sample-election.json` has 4 booths and the posts `pres` "President", `vp` "Vice President", `gensec` "General Secretary", `treas` "Treasurer". Each post has 3 candidates, with ids `<post>1..3` and names `"<Title> Candidate A/B/C"`, and no photos.

- [ ] **Step 1: Write the failing test** `test/config.test.js`, with these cases:
  - the fixture parses, `posts.map(p => p.id)` equals `['pres','vp','gensec','treas']`, and `booths === 4`;
  - `configId` returns `/^[0-9A-F]{6}$/`, is stable across two calls, and changes when one candidate name changes;
  - `parseConfig` throws `ConfigError` for: invalid JSON, `booths: 0`, duplicate post id, a post with `candidates: []`, duplicate candidate id within a post, `photo: "http://x"`, and an extra top-level key `nota: true`.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx vitest run test/config.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/config.js`** and write `fixtures/sample-election.json`.
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx vitest run test/config.test.js`. Expected: all pass.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: election config parsing and config ID"`

---

### Task 3: Booth state machine (pure)

**Files:**
- Create: `src/booth-logic.js`
- Test: `test/booth-logic.test.js`

**Interfaces:**
- Consumes: `ElectionConfig` (Task 2)
- Produces:
  - `BoothState = { phase: 'mock'|'sealed'|'closed', config, configId: string, booth: number|null, unit: number|null, sessionCode: string|null, counts: Counts, ballotsCast: number, pins: { salt, unlockHash, closeHash, recoveryHash } }`
  - `Counts = { [postId]: { [candidateId]: number } }`
  - `class BallotError extends Error` with `code`: `'wrong-phase'|'incomplete'|'unknown-candidate'|'bad-booth'`
  - `emptyCounts(config): Counts` (every candidate at 0)
  - `applyBallot(state, selections: Record<postId, candidateId>): BoothState`: returns a new state with each selected candidate +1 and `ballotsCast` +1. Throws `wrong-phase` unless the phase is `mock`/`sealed`, `incomplete` unless the selection keys exactly equal the post ids, and `unknown-candidate` if a candidate is not in its post.
  - `resetMock(state): BoothState`: only in `mock`. Sets counts to zero and `ballotsCast` to 0.
  - `seal(state, { booth, unit, sessionCode }): BoothState`: only in `mock`. `booth` must be an integer 1..`config.booths`, else `bad-booth`. `unit` must be an integer ≥ 1. Sets counts to zero and the phase to `sealed`.
  - `closePoll(state): BoothState`: only in `sealed`, moves to `closed`.
  - `isConsistent(state): boolean`: every count is a non-negative integer, every post's sum equals `ballotsCast`, and the counts' keys exactly match the config.

All functions are pure. They never mutate their input (use `structuredClone`).

- [ ] **Step 1: Write the failing test** `test/booth-logic.test.js`. Build a state from the fixture with `phase: 'mock'`. Cover these cases:
  - after `applyBallot` with `{pres:'pres1', vp:'vp2', gensec:'gensec3', treas:'treas1'}`: `counts.pres.pres1 === 1`, `counts.vp.vp2 === 1`, `ballotsCast === 1`, `isConsistent === true`, and the original state is unchanged;
  - `applyBallot` with `treas` missing throws code `incomplete`;
  - `applyBallot` with `pres:'vp1'` throws `unknown-candidate`;
  - `applyBallot` on a `closed` state throws `wrong-phase`;
  - `seal` after 2 mock ballots gives phase `sealed`, `ballotsCast 0`, all counts 0, and the given `sessionCode`, `booth`, `unit`;
  - `seal` with `booth: 5` throws `bad-booth`;
  - `resetMock` on a `sealed` state throws `wrong-phase`;
  - `closePoll` on `mock` throws `wrong-phase`;
  - `isConsistent` returns false after `counts.vp.vp1` is hand-edited +1.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx vitest run test/booth-logic.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/booth-logic.js`.**
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx vitest run test/booth-logic.test.js`. Expected: all pass.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: booth state machine"`

---

### Task 4: Persistent store and booth service (PINs, one ballot per unlock)

**Files:**
- Create: `src/store.js`, `src/booth-service.js`
- Test: `test/booth-service.test.js` (starts with `import 'fake-indexeddb/auto'`)

**Interfaces:**
- Consumes: Tasks 1–3
- Produces:
  - `openStore(dbName = 'evm'): Promise<Store>`. `Store` provides `get(key): Promise<any>`, `put(key, value): Promise<void>`, and `update(key, fn: (old) => next): Promise<next>`. `update` runs the read and the write in **one** readwrite transaction, and `fn` must be synchronous: awaiting inside it would auto-commit the transaction. Also call `navigator.storage?.persist?.()` once on open, if it exists.
  - `class PinLockedError extends Error { retryAt: number }`
  - `class BoothService` (state record key `'booth'`):
    - `static open(store, { now = () => Date.now() } = {}): Promise<BoothService>`
    - `state: BoothState|null`, `ballotOpen: boolean` (memory only, starts `false`), `integrityError: boolean` (= `state && !isConsistent(state)`, checked on open and before close)
    - `setup(config, { unlockPin, closePin }): Promise<{ recoveryCode: string }>`. Only allowed when `state === null`. PINs must match `/^\d{4,6}$/` and differ, else it throws `Error('bad-pins')`. Creates a `mock` state with `booth: null, unit: null`, and generates `recoveryCode = randomCode([4,4])`. Only the hash of the recovery code is stored.
    - `unlock(pin): Promise<boolean>`: phase `mock`/`sealed`. On a correct unlock PIN it sets `ballotOpen = true`.
    - `cast(selections): Promise<void>`: throws `Error('no-ballot')` unless `ballotOpen`. It sets `ballotOpen = false` **synchronously before any await**, then `store.update('booth', s => applyBallot(s, selections))`. If that throws, `ballotOpen` stays false.
    - `cancelBallot(unlockPin): Promise<boolean>`
    - `resetMock(closePin): Promise<boolean>`
    - `seal(closePin, { booth, unit }): Promise<string|null>`: returns the new `sessionCode = randomCode([3,3])`, or null on a wrong PIN
    - `changeUnlockPin(closePin, newPin): Promise<boolean>`: `newPin` follows the same rules and must differ from the close PIN. Counts are untouched.
    - `close(closePinOrRecovery): Promise<boolean>`: accepts the close PIN **or** the recovery code. Discards any open ballot, then `closePoll`.
    - Lockout, shared by every PIN check: 5 consecutive wrong entries → every PIN method throws `PinLockedError` until `now() + 30_000`. A correct entry resets the counter.

- [ ] **Step 1: Write the failing test** `test/booth-service.test.js`. Use a fresh `openStore('t-' + Math.random())` per test and the fixture config, with `unlockPin '1234'`, `closePin '9876'`. Cover:
  - `setup` returns a recovery code matching `/^[A-Z2-9]{4}-[A-Z2-9]{4}$/`; the stored record (`store.get('booth')`) contains neither `'1234'`, `'9876'` nor the recovery code (check `JSON.stringify`);
  - `setup` with equal PINs, or `'12'`, rejects with `bad-pins`;
  - `cast` without `unlock` rejects with `no-ballot`;
  - **Review Focus 1:** after one `unlock('1234')`, `Promise.allSettled([cast(sel), cast(sel)])` gives exactly one fulfilled result and `state.ballotsCast === 1`;
  - **Review Focus 2:** after `unlock`, `BoothService.open(sameStore)` gives `ballotOpen === false` and `ballotsCast` unchanged;
  - persistence: after 3 casts and a seal, then 2 casts, a new `BoothService.open(sameStore)` has `ballotsCast === 2`, the same `sessionCode`, and phase `sealed`;
  - the stored record has no key other than the `BoothState` keys (guards against timestamps or ballot logs creeping in);
  - `seal` returns a `/^[A-Z2-9]{3}-[A-Z2-9]{3}$/` code, and `resetMock` after sealing returns false or throws, with counts unchanged;
  - **Review Focus 3:** 5 wrong `unlock('0000')` calls, then `unlock('1234')` throws `PinLockedError`; after advancing the injected `now` by 30 001 ms, `unlock('1234')` returns true;
  - **Review Focus 4:** `unlock` then `close('9876')` gives phase `closed`, `ballotOpen === false`, `ballotsCast` unchanged, and a later `cast` rejects;
  - `close(recoveryCode)` works, and `close('0000')` returns false;
  - `changeUnlockPin('9876', '5555')` → `unlock('1234')` is false, `unlock('5555')` is true, and counts are unchanged; `changeUnlockPin('9876', '9876')` returns false;
  - `integrityError` is true after reopening a store whose record had `counts.pres.pres1` bumped by hand via `store.put`.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx vitest run test/booth-service.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/store.js` and `src/booth-service.js`.**
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx vitest run`. Expected: all suites pass.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: persistent booth service with PIN control"`

---

### Task 5: Result encoding, checksum and QR helpers

**Files:**
- Create: `src/result.js`, `src/qr.js`
- Test: `test/result.test.js`, `test/qr.test.js`

**Interfaces:**
- Consumes: `BoothState`, `canonicalJson`, `sha256Hex`
- Produces:
  - `BoothResult = { v: 1, configId, booth, unit, sessionCode, ballotsCast, counts, checksum }`
  - `class ResultError extends Error` with `code: 'format'|'checksum'|'not-closed'`
  - `computeChecksum(resultWithoutChecksum): Promise<string>` = first 10 chars of `sha256Hex(canonicalJson(x))`, uppercased
  - `buildResult(state): Promise<BoothResult>`: throws `not-closed` unless the phase is `closed`
  - `encodeResult(result): string` = `'EVM1:' + canonicalJson(result)`
  - `decodeResult(text): Promise<BoothResult>`: throws `format` on a missing prefix, bad JSON or wrong field types, and `checksum` on a mismatch
  - `verifyResult(result): Promise<boolean>` (used by manual entry)
  - `qr.js`: `renderQr(text, canvas): Promise<void>` (`qrcode.toCanvas`, `errorCorrectionLevel: 'M'`, `margin: 4`, `scale: 6`); `decodeQr(imageData: {data: Uint8ClampedArray, width, height}): string|null` (jsQR); `startScanner(videoEl, onText: (text) => void): Promise<() => void>` (`getUserMedia({video:{facingMode:'environment'}})`, decodes a frame every 200 ms through an offscreen canvas, and the returned function stops the tracks)

- [ ] **Step 1: Write the failing tests**
  - `test/result.test.js`: from a closed state (booth 2, unit 1, 3 ballots), `decodeResult(encodeResult(await buildResult(s)))` deep-equals the built result. Changing one count in the encoded string rejects with `checksum`. `'hello'` rejects with `format`. `buildResult` on a sealed state rejects with `not-closed`.
  - `test/qr.test.js`: build a QR matrix with `QRCode.create(text, {errorCorrectionLevel:'M'})` and render it to RGBA `ImageData`-shaped data by hand: 4 px per module, a 4-module white quiet zone, dark = 0, light = 255, alpha 255. `decodeQr` returns the original `encodeResult` text for a full 4-post, 3-candidate result.
- [ ] **Step 2: Run them and confirm they fail.** Run: `npx vitest run test/result.test.js test/qr.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `src/result.js` and `src/qr.js`.**
- [ ] **Step 4: Run them and confirm they pass.** Same command. Expected: all pass.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: booth result encoding and QR helpers"`

---

### Task 6: Counting logic (pure)

**Files:**
- Create: `src/counting-logic.js`
- Test: `test/counting-logic.test.js`

**Interfaces:**
- Consumes: `BoothResult`, `ElectionConfig`, `isConsistent`-style check
- Produces:
  - `Tally = { configId, booths: number, entries: Entry[] }`, where `Entry = { booth, unit, sessionCode, ballotsCast, counts, status: 'counted'|'flagged' }`
  - `class CountError extends Error` with `code: 'wrong-election'|'duplicate'|'bad-counts'`
  - `newTally(config, configId): Tally`
  - `addResult(tally, config, result, { expectedSessionCode: string, confirmExtraUnit = false }): { tally, outcome: 'added'|'flagged'|'needs-confirmation' }`. Rule order:
    1. a `configId` mismatch → throws `wrong-election`;
    2. the same booth + unit already present → throws `duplicate`;
    3. counts keys ≠ the config's posts and candidates, or a post sum ≠ `ballotsCast`, or `booth` outside 1..`booths` → throws `bad-counts`;
    4. if the booth already has an entry and `!confirmExtraUnit` → `needs-confirmation`, tally unchanged;
    5. if the session code ≠ expected (compare uppercase with `-` stripped) → add with `flagged`, outcome `flagged`;
    6. otherwise → `counted`, outcome `added`.
  - `resolveFlag(tally, booth, unit, accept: boolean): Tally`: accepting sets `counted`; rejecting removes the entry
  - `finalResults(tally, config): { complete: boolean, ballotsTotal: number, posts: Array<{ postId, title, rows: Array<{candidateId, name, votes}>, winners: string[], tie: boolean }> }`. Only `counted` entries are summed. `rows` are sorted by votes descending, then by config order. `winners` are all candidate ids with the max votes, and `tie = winners.length > 1`. `complete` = every booth 1..`booths` has ≥ 1 counted entry **and** no entries are flagged.

- [ ] **Step 1: Write the failing test** `test/counting-logic.test.js`. Cover:
  - 4 booth results with matching sessions → `complete === true`, `ballotsTotal` equals the sum, and the winner is correct;
  - a wrong `configId` throws `wrong-election`; the same booth/unit twice throws `duplicate`;
  - a result with an altered count sum throws `bad-counts`;
  - booth 2 unit 2 after booth 2 unit 1 → `needs-confirmation`; with `confirmExtraUnit: true` → `added`, and both units are summed;
  - a session mismatch (`'K7P-42Q'` expected, `'ABC-DEF'` received) → `flagged`, `complete === false`, and its votes aren't included; `resolveFlag(..., true)` includes them; `resolveFlag(..., false)` removes the entry;
  - session comparison ignores case and dashes (`'k7p42q'` matches `'K7P-42Q'`);
  - **Review Focus 5:** a post where two candidates both have 40 → `tie === true`, and `winners` has both ids; a post where every candidate has 0 → `tie === true`, and `winners` has all 3.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx vitest run test/counting-logic.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `src/counting-logic.js`.**
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: counting station logic"`

---

### Task 7: Booth UI

**Files:**
- Create: `src/ui/dom.js` (`h(tag, attrs, ...children)` helper), `src/ui/pin-pad.js`, `src/ui/booth.js`, `src/ui/role.js`, `src/styles.css`
- Modify: `src/main.js`, `index.html`
- Test: `e2e/booth.spec.js`, `playwright.config.js`

**Interfaces:**
- Consumes: `openStore`, `BoothService`, `parseConfig`, `configId`, `buildResult`, `encodeResult`, `renderQr`
- Produces:
  - `main.js`: opens the store. If `store.get('role')` is absent, it shows the role screen (`Booth unit` / `Counting station`) and saves the choice with `store.put('role', …)`. Then it calls `mountBooth(root, store)` or `mountCounting(root, store)` (the latter is a placeholder until Task 8).
  - `pinPad({ label, onSubmit: (pin) => void }): HTMLElement`: a 3×4 digit keypad, masked dots, ⌫, OK. Every button ≥ 56 px.
  - `mountBooth(root, store): Promise<void>` renders a screen from `service.state.phase` plus the in-memory UI state.

Screens and required `data-testid`s (the e2e test relies on these):
- **Setup** (`state === null`): config file input `config-file` plus a paste textarea `config-text`, and button `load-config`. It shows the election name and config ID, the PIN fields `unlock-pin` and `close-pin`, and button `do-setup`. Next comes the recovery screen: the code in `recovery-code`, the text "Write this on a slip and seal it in an envelope for the returning officer. It will not be shown again.", and button `recovery-done`.
- **Mock poll** (`mock`): a banner "MOCK POLL: test votes only". Button `officer-unlock` opens the pin pad. Button `show-mock-tally` (close PIN) shows the tally table `tally`. Button `reset-mock` (close PIN) zeroes everything and shows "All counts are zero". Button `seal` asks for the close PIN, booth number `seal-booth` (1..booths) and unit `seal-unit` (default 1).
- **Idle** (`sealed`, ballot closed): heading `Booth N · Unit U`, session code `session-code`, `ballots-cast` count, and the text "Please wait for the officer." **No tallies anywhere in the DOM.** The pin pad is reached through `officer-unlock`. A discreet `officer-menu` button (close PIN) offers `change-pin` and `close-poll`. If the service throws `PinLockedError`, show "Too many wrong PINs. Try again in N s."
- **Ballot**: one screen per post, in config order, titled with the post title. Each candidate is a `role="radio"` card `candidate-<id>` (min 64 px tall) with the name and optional photo. Button `next` is disabled until a selection is made, and `back` returns to the previous post. The officer can cancel the ballot with `cancel-ballot` and the unlock PIN.
- **Review**: lists `post title → chosen name`, with each row tappable to jump back. Button `cast` is enabled only when all posts are selected and **disables itself on the first tap**. Then the screen "Your vote has been recorded" (`recorded`) shows for 3 s and returns to Idle.
- **Closed**: `session-code`, `ballots-cast`, the tally table `tally`, QR `<canvas data-testid="result-qr">`, a plain-number block `manual-numbers` (booth, unit, session, ballots cast, each count, checksum), and the note "Poll closed. This cannot be reopened."
- **Integrity error** (`service.integrityError`): a full-screen red "Stored counts are inconsistent. Do not continue. Call the returning officer." No actions.

- [ ] **Step 1: Write `playwright.config.js` and the failing e2e test** `e2e/booth.spec.js`
  - Config: `webServer: { command: 'npm run build && npm run preview', port: 4173 }`, `use: { baseURL: 'http://localhost:4173' }`, Chromium only, plus one project with viewport 360×740.
  - Test "full booth day": choose Booth unit → paste the fixture into `config-text` → set PINs 1234/9876 → note `recovery-code` → mock: unlock, vote, `show-mock-tally` shows 1 vote for the chosen President → `reset-mock` → `seal` booth 1 unit 1 → `session-code` matches `/^[A-Z2-9]{3}-[A-Z2-9]{3}$/` and `ballots-cast` reads 0 → cast 3 ballots. On the first, assert `next` is disabled before picking and `cast` is disabled until all 4 are picked. → `page.content()` contains no candidate vote numbers while idle (assert `tally` has count 0) → reload the page mid-ballot after unlocking: the idle screen shows and `ballots-cast` is still 3 → close with 9876 → the `tally` shows the expected counts, and `result-qr` and `manual-numbers` are visible.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx playwright test e2e/booth.spec.js`. Expected: FAIL (`data-testid` not found).
- [ ] **Step 3: Implement the UI files and styles.** Use high contrast, a system font, 18 px minimum body text, and no animation except the 3 s "recorded" screen.
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx playwright test e2e/booth.spec.js && npx vitest run`. Expected: all pass, at both viewports.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: booth unit UI"`

---

### Task 8: Counting station UI

**Files:**
- Create: `src/ui/counting.js`
- Modify: `src/main.js` (wire `mountCounting`)
- Test: `e2e/counting.spec.js`, `e2e/helpers.js`

**Interfaces:**
- Consumes: `newTally`, `addResult`, `resolveFlag`, `finalResults`, `decodeResult`, `verifyResult`, `computeChecksum`, `startScanner`, `parseConfig`, `configId`, `openStore`
- Produces: `mountCounting(root, store): Promise<void>`. The tally is persisted under the store key `'tally'` after every change. The expected session codes are persisted under `'expected-sessions'` as `{ "1-1": "K7P-42Q", … }`.

Screens and `data-testid`s:
- **Load config:** the same `config-text`/`config-file`/`load-config` as the booth. Show `config-id`.
- **Add a result:** first, the officer enters booth `add-booth`, unit `add-unit` and the agents' recorded session code `expected-session`. Then either `scan` (camera via `startScanner`, which stops on the first decode) or `manual` mode. Manual mode has an input per count `count-<postId>-<candidateId>`, plus `manual-ballots`, `manual-session` and `manual-checksum`; on submit it builds a `BoothResult` and rejects with "Numbers don't match the checksum. Re-check what you typed." unless `verifyResult` is true.
- **Outcome messages** (`add-message`): added; flagged ("Session code doesn't match what agents recorded: possible reset. Resolve in front of agents."), with `accept-flag`/`reject-flag`; needs-confirmation ("Booth N already has a unit. Add this as an extra unit?") with `confirm-extra`; and errors for wrong-election, duplicate, bad-counts, checksum.
- **Booth list** `booth-list`: one row per entry (booth, unit, ballots, status).
- **Results** `results`: shown live. The heading "Provisional" turns into "Final" when `complete` is true. For each post there's a table of candidates with votes, the winner row marked "Winner", or a red `tie` banner listing the tied names. Button `print` calls `window.print()`, and a `@media print` stylesheet hides the controls.

- [ ] **Step 1: Write the failing e2e test** `e2e/counting.spec.js`
  - `e2e/helpers.js` exports `makeResult({ booth, unit, sessionCode, votes })`. It builds a closed `BoothResult` for the fixture in Node by importing `src/result.js` and `src/config.js` (Node 22 has `crypto.subtle`).
  - Test "manual entry of 4 booths gives final results": choose Counting station → load fixture → for booths 1–4, type the expected session and all numbers from `makeResult` → `results` heading shows "Final" → President winner row matches → `booth-list` has 4 rows.
  - Test "wrong checksum is refused": one count typed off by one → `add-message` contains "don't match the checksum", and `booth-list` stays empty.
  - Test "session mismatch is flagged until accepted": expected `AAA-BBB`, result session `CCC-DDD` → the flagged message shows, the heading stays "Provisional", and after `accept-flag` that booth's votes are included.
  - Test "extra unit needs confirmation": booth 2 unit 1, then booth 2 unit 2 → the confirm message shows; after `confirm-extra`, both rows are listed and summed.
  - Test "reload keeps the tally": after 2 booths are added, reloading the page still shows 2 rows.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx playwright test e2e/counting.spec.js`. Expected: FAIL.
- [ ] **Step 3: Implement `src/ui/counting.js`.** Camera scanning is not covered by e2e tests (it's covered by the decode unit test in Task 5 and the dry run in Task 9).
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx playwright test && npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat: counting station UI"`

---

### Task 9: Offline install, officer guide and dry-run checklist

**Files:**
- Create: `public/sw.js`, `public/manifest.webmanifest`, `public/icon-512.png` (a plain high-contrast ballot-box glyph, generated with a small Node script `scripts/make-icon.js` using a canvas-free PNG writer, or drawn as SVG and converted; implementer's choice)
- Modify: `index.html` (manifest link, `theme-color`, `apple-mobile-web-app-capable`), `src/main.js` (register `./sw.js`)
- Create: `docs/officer-guide.md`, `docs/dry-run-checklist.md`, `README.md`
- Test: `e2e/offline.spec.js`

**Interfaces:**
- `sw.js`: on `install`, it caches `./`, `./index.html`, `./manifest.webmanifest` and `./icon-512.png` under the cache name `evm-v1`, then calls `skipWaiting()`. On `activate`, it deletes other caches and calls `clients.claim()`. On `fetch` (GET, same origin), it serves cache-first and falls back to the network.

- [ ] **Step 1: Write the failing test** `e2e/offline.spec.js`: load `/`, wait for `navigator.serviceWorker.ready`, then `context.setOffline(true)` and reload. The role screen still renders (`Booth unit` is visible), and the request log shows no request to any origin other than `localhost:4173`.
- [ ] **Step 2: Run it and confirm it fails.** Run: `npx playwright test e2e/offline.spec.js`. Expected: FAIL (offline reload shows a browser error page).
- [ ] **Step 3: Implement the service worker, manifest, icon and registration.**
- [ ] **Step 4: Run it and confirm it passes.** Run: `npx playwright test && npx vitest run`. Expected: all pass. Check `ls dist` shows exactly `index.html sw.js manifest.webmanifest icon-512.png` (plus nothing else).
- [ ] **Step 5: Write `docs/officer-guide.md`.** One page in plain language, following the spec's "Running the day" section. Cover:
  - **Install:** open the hosted URL the day before, then choose "Add to Home Screen" or "Install app".
  - **Lock the device:** iPad Guided Access (Settings → Accessibility → Guided Access, triple-click side button); Android App Pinning (Settings → Security → App pinning, then Overview → pin); laptop: Chrome `--kiosk <url>`.
  - **Before polling:** turn off Wi-Fi and data, charge, mock poll, zero check, note the session code, place the booth.
  - **Never leave a device unattended or unlocked.**
  - **PINs:** use the recovery-code envelope if the close PIN is lost; change the unlock PIN if it was seen.
  - **Spare device:** assign the booth, use the next unit number, run a zero check.
  - **At close:** agents photograph the screen, then everyone goes to the counting laptop.
- [ ] **Step 6: Write `docs/dry-run-checklist.md`.** Run it with 4 real devices plus the counting laptop. Scripted votes (for example 10 per booth, from a tally sheet written in advance), then camera QR scans of all 4 booths, then a check that the counting results match the sheet. Also cover: a spare-device swap, the recovery code, a reload mid-ballot, and airplane mode for the whole run.
- [ ] **Step 7: Write `README.md`.** Cover `npm i`, `npm test`, `npm run e2e`, `npm run build`, and deploying `dist/` to GitHub Pages: push `dist` to a `gh-pages` branch, or upload it to any static https host. Note that the service worker requires https.
- [ ] **Step 8: Commit.** `git add -A && git commit -m "feat: offline install, officer guide and dry-run checklist"`
