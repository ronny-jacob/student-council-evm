// Full election-day simulation through the real screens, one separate browser per device:
// the returning officer's phone, 4 booth phones plus a spare, and the counting laptop.
// 300 votes with realistic incidents; the counting laptop scans each booth's QR code through a
// simulated camera. The final result is checked against the script's own record of every vote.
//
// Usage: npm run build && npm run preview (another shell), then: node scripts/simulate.mjs
// Output: sim/report.md, sim/shots/*.png. Needs ffmpeg on PATH.
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BASE = process.env.EVM_URL ?? 'http://localhost:4173/';
const OUT = fileURLToPath(new URL('../sim/', import.meta.url));
const SHOTS = `${OUT}shots/`;
const PHOTO = fileURLToPath(new URL('../public/icon-512.png', import.meta.url));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

const log = [];
const problems = [];
const t0 = Date.now();
const note = (msg) => { const line = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`; log.push(line); console.log(line); };
const check = (ok, msg) => { if (!ok) { problems.push(msg); note(`PROBLEM: ${msg}`); } else note(`ok: ${msg}`); };

let shotN = 0;
async function shot(page, name, full = false) {
  shotN += 1;
  // Every screen is also checked for leaked programming words.
  const text = await page.evaluate(() => document.body.innerText);
  const leak = text.match(/\b(null|undefined|NaN|\[object Object\])\b/);
  if (leak) check(false, `screen "${name}" shows the stray text "${leak[0]}"`);
  await page.screenshot({ path: `${SHOTS}${String(shotN).padStart(2, '0')}-${name}.png`, fullPage: full });
}

// Deterministic randomness so every run is the same.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(2026);
const pick = (weights) => { let r = rand() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; } return weights.length - 1; };

const POSTS = [
  { title: 'President', names: ['Asha Rao', 'Kabir Das', 'Meera Iyer'], weights: [45, 35, 20] },
  { title: 'Vice President', names: ['Rohan Gupta', 'Sara Khan', 'Tara Bose'], weights: [30, 42, 28] },
  { title: 'General Secretary', names: ['Dev Patel', 'Nina Joseph'], weights: [55, 45] },
  { title: 'Treasurer', names: ['Isha Verma', 'Farhan Ali', 'Lina George', 'Arjun Menon'], weights: [22, 31, 26, 21] },
];
const truth = POSTS.map((p) => p.names.map(() => 0));

const browser = await chromium.launch({ channel: 'chromium' });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true };
const tid = (page, id) => page.getByTestId(id);
async function pickRole(page, id) {
  await tid(page, 'welcome-real').click();
  await tid(page, id).click();
}
const visible = (loc) => loc.first().waitFor({ timeout: 4000 }).then(() => true, () => false);
async function pin(page, digits) {
  for (const d of digits) await tid(page, `pin-${d}`).click();
  await tid(page, 'pin-ok').click();
}

// ---------------- 1. Returning officer creates the election ----------------
note('1. Returning officer creates the election file on a phone');
const makerCtx = await browser.newContext(phone);
const maker = await makerCtx.newPage();
await maker.goto(BASE);
await shot(maker, 'start-screen');
await pickRole(maker, 'role-create');
await shot(maker, 'create-empty', true);
await tid(maker, 'election-name-input').fill('Student Council Election 2026');
for (let i = 0; i < POSTS.length; i++) {
  for (const n of POSTS[i].names) {
    await tid(maker, `add-candidate-${i}`).click();
    await maker.locator(`[data-testid^="cand-name-${i}-"]`).last().fill(n);
  }
}
await tid(maker, 'cand-photo-0-0').setInputFiles(PHOTO);
await maker.locator('img.thumb').first().waitFor();
await shot(maker, 'create-filled', true);
check(await tid(maker, 'save').isEnabled(), 'form says ready to save once every post has candidates');
await tid(maker, 'preview').click();
await shot(maker, 'create-preview');
await tid(maker, 'cancel-ballot').click();
const dl = maker.waitForEvent('download');
await tid(maker, 'save').click();
const electionFile = `${OUT}${(await dl).suggestedFilename()}`;
await (await dl).saveAs(electionFile);
const savedId = (await tid(maker, 'saved-config-id').innerText()).trim();
await shot(maker, 'create-saved');
note(`election file saved, Config ID ${savedId}`);
await makerCtx.close();

// ---------------- 2. Counting laptop loads the file ----------------
const countDir = `${OUT}counting-profile`;
async function openLaptop(cameraFile) {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  if (cameraFile) args.push(`--use-file-for-fake-video-capture=${cameraFile}`);
  const ctx = await chromium.launchPersistentContext(countDir, { channel: 'chromium', args, viewport: { width: 1280, height: 800 }, permissions: ['camera'] });
  const page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(BASE);
  return { ctx, page };
}
note('2. Counting laptop loads the same file');
{
  const { ctx, page } = await openLaptop();
  await pickRole(page, 'role-counting');
  await tid(page, 'config-file').setInputFiles(electionFile); // loads at once, no second button
  check(await visible(tid(page, 'loaded-config-id')), 'counting laptop loads the file as soon as it is picked');
  check((await tid(page, 'loaded-config-id').innerText()).trim() === savedId, 'counting laptop shows the same Config ID');
  check(!(await tid(page, 'config-text').isVisible()), 'the file box folds away once the election is loaded');
  await shot(page, 'counting-loaded', true);
  await ctx.close();
}

// ---------------- 3. Booths: set up, mock poll, seal ----------------
const PINS = { 1: ['1357', '8642'], 2: ['2468', '9753'], 3: ['1122', '7788'], 4: ['4321', '5678'] };
const booths = {};
async function setUpBooth(n, unit, { shots = false } = {}) {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.clock.install();
  await page.goto(BASE);
  const [unlock, close] = PINS[n];
  await pickRole(page, 'role-booth');
  await tid(page, 'config-file').setInputFiles(electionFile);
  await visible(tid(page, 'config-id'));
  check((await tid(page, 'config-id').innerText()).trim() === savedId, `booth ${n} unit ${unit} shows the right Config ID`);
  await tid(page, 'unlock-pin').fill(unlock);
  await tid(page, 'close-pin').fill(close);
  if (shots) await shot(page, 'booth-setup', true);
  await tid(page, 'do-setup').click();
  const recovery = (await tid(page, 'recovery-code').innerText()).trim();
  if (shots) await shot(page, 'booth-recovery');
  await tid(page, 'recovery-ack').check();
  await tid(page, 'recovery-done').click();
  if (shots) await shot(page, 'booth-mock-idle');
  // mock poll: one test vote, check it, reset
  await tid(page, 'officer-unlock').click();
  await pin(page, unlock);
  for (let i = 0; i < POSTS.length; i++) { await tid(page, `candidate-p${i + 1}c1`).click(); await tid(page, 'next').click(); }
  await tid(page, 'cast').click();
  await page.clock.runFor(3100);
  await tid(page, 'show-mock-tally').click();
  await pin(page, close);
  check((await tid(page, 'tally-count-p1c1').innerText()).trim() === '1', `booth ${n}/${unit}: mock vote shows in the mock tally`);
  if (shots) await shot(page, 'booth-mock-tally', true);
  await tid(page, 'tally-back').click();
  await tid(page, 'reset-mock').click();
  await pin(page, close);
  check(await visible(page.getByText('All counts are zero')), `booth ${n}/${unit}: reset shows all counts are zero`);
  await tid(page, 'seal').click();
  await tid(page, 'seal-booth').selectOption(String(n));
  if (unit !== 1) await tid(page, 'seal-unit').fill(String(unit));
  if (shots) await shot(page, 'booth-seal', true);
  await tid(page, 'seal-next').click();
  await pin(page, close);
  const session = (await tid(page, 'session-code').innerText()).trim();
  if (shots) await shot(page, 'booth-sealed-idle');
  note(`booth ${n} unit ${unit} sealed, agents record session ${session}`);
  return { ctx, page, unlock, close, recovery, session, n, unit, cast: 0 };
}

async function vote(b, { changeOnReview = false, shots = false } = {}) {
  await tid(b.page, 'officer-unlock').click();
  if (shots) await shot(b.page, 'booth-pin-pad');
  await pin(b.page, b.unlock);
  const picks = POSTS.map((p) => pick(p.weights));
  for (let i = 0; i < POSTS.length; i++) {
    await tid(b.page, `candidate-p${i + 1}c${picks[i] + 1}`).click();
    if (shots && i === 0) await shot(b.page, 'booth-ballot');
    await tid(b.page, 'next').click();
  }
  if (changeOnReview) {
    // the voter changes their mind about Treasurer on the review screen
    if (shots) await shot(b.page, 'booth-review');
    await tid(b.page, 'review-p4').click();
    picks[3] = (picks[3] + 1) % POSTS[3].names.length;
    await tid(b.page, `candidate-p4c${picks[3] + 1}`).click();
    await tid(b.page, 'next').click();
  }
  await tid(b.page, 'cast').click();
  await tid(b.page, 'recorded').waitFor();
  if (shots) await shot(b.page, 'booth-recorded');
  await b.page.clock.runFor(3100);
  picks.forEach((c, i) => { truth[i][c] += 1; });
  b.cast += 1;
}

note('3. Setting up the 4 booths with mock polls in front of agents');
for (const n of [1, 2, 3, 4]) booths[n] = await setUpBooth(n, 1, { shots: n === 1 });

// ---------------- 4. Voting with incidents ----------------
note('4. Polling: 300 students across 4 booths, with incidents');
const plan = { 1: 80, 2: 70, 3: 75, 4: 40 }; // booth 4's phone dies after 40; the spare takes the other 35
await vote(booths[1], { shots: true, changeOnReview: true });
for (let k = 1; k < plan[1]; k++) await vote(booths[1]);
check((await tid(booths[1].page, 'ballots-cast').innerText()).trim() === '80', 'booth 1 shows 80 ballots cast');
await shot(booths[1].page, 'booth-idle-80');

// Booth 2: a voter walks away mid-ballot; the officer cancels it.
for (let k = 0; k < 30; k++) await vote(booths[2]);
{
  const p = booths[2].page;
  await tid(p, 'officer-unlock').click();
  await pin(p, booths[2].unlock);
  await tid(p, 'candidate-p1c2').click();
  await tid(p, 'cancel-ballot').click();
  await shot(p, 'booth-cancel-ballot');
  await pin(p, booths[2].unlock);
  check((await tid(p, 'ballots-cast').innerText()).trim() === '30', 'booth 2: a cancelled ballot is not counted');
}
for (let k = 30; k < plan[2]; k++) await vote(booths[2], { changeOnReview: k % 10 === 0 });

// Booth 3: officer mistypes the PIN 5 times, then waits out the lockout; a reload mid-ballot.
for (let k = 0; k < 20; k++) await vote(booths[3]);
{
  const p = booths[3].page;
  await tid(p, 'officer-unlock').click();
  for (let k = 0; k < 5; k++) {
    await pin(p, '0000');
    await visible(k < 4 ? p.getByText(/Wrong PIN/) : p.getByText(/Too many wrong PINs/));
    if (k === 3) check(await visible(p.getByText('Wrong PIN. 1 try left before a 30-second wait.')), 'booth 3: warns before the keypad locks');
    await p.waitForTimeout(300); // a person takes far longer than this between tries
  }
  await shot(p, 'booth-lockout');
  check(await visible(p.getByText(/Too many wrong PINs/)), 'booth 3: 5 wrong PINs lock the keypad');
  await p.clock.runFor(31_000);
  await pin(p, booths[3].unlock);
  check(await visible(tid(p, 'candidate-p1c1')), 'booth 3: the right PIN works after the 30 s wait');
  await tid(p, 'candidate-p1c1').click();
  await p.reload();
  await tid(p, 'ballots-cast').waitFor();
  check((await tid(p, 'ballots-cast').innerText()).trim() === '20', 'booth 3: an unfinished ballot is not counted after a reload');
}
for (let k = 20; k < plan[3]; k++) await vote(booths[3]);

// Booth 4: phone dies after 40 votes; the spare is set up as unit 2 in front of agents.
for (let k = 0; k < plan[4]; k++) await vote(booths[4]);
note('booth 4 unit 1 battery dies; spare set up as booth 4 unit 2');
const spare = await setUpBooth(4, 2);
for (let k = 0; k < 35; k++) await vote(spare);
const total = Object.values(booths).reduce((a, b) => a + b.cast, 0) + spare.cast;
check(total === 300, `300 ballots cast in total (got ${total})`);

// ---------------- 5. Closing ----------------
note('5. Closing every booth');
const results = [];
async function closeBooth(b, { useRecovery = false, shots = false } = {}) {
  const p = b.page;
  await tid(p, 'officer-menu').click();
  if (useRecovery) {
    await tid(p, 'use-recovery').click();
    await tid(p, 'recovery-input').fill(b.recovery);
    await tid(p, 'recovery-submit').click();
  } else {
    await pin(p, b.close);
  }
  if (shots) await shot(p, 'booth-officer-menu');
  await tid(p, 'close-poll').click();
  await tid(p, 'confirm-close').click();
  await tid(p, 'result-qr').waitFor();
  if (shots) await shot(p, 'booth-closed', true);
  const session = (await tid(p, 'session-code').innerText()).trim();
  check(session === b.session, `booth ${b.n}/${b.unit}: session code at close matches the agents' sheet`);
  check((await tid(p, 'ballots-cast').innerText()).trim() === String(b.cast), `booth ${b.n}/${b.unit}: ${b.cast} ballots cast`);
  const qrPng = `${OUT}qr-${b.n}-${b.unit}.png`;
  await tid(p, 'result-qr').screenshot({ path: qrPng });
  const y4m = `${OUT}qr-${b.n}-${b.unit}.y4m`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', qrPng, '-vf',
    'scale=-2:420,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p', '-t', '2', '-r', '10', y4m]);
  const manual = await tid(p, 'manual-numbers').innerText();
  results.push({ ...b, y4m, manual });
}
// Booth 1's officer forgot the close PIN: the recovery envelope is opened in front of agents.
await closeBooth(booths[1], { useRecovery: true, shots: true });
await closeBooth(booths[2]);
await closeBooth(booths[3]);
await closeBooth(booths[4]); // recharged at the counting table
await closeBooth(spare);

// ---------------- 6. Counting ----------------
note('6. Counting: scan each QR with the laptop camera; booth 3 typed by hand');
async function addResult(r, { expected = r.session, manual = false } = {}) {
  const { ctx, page } = await openLaptop(manual ? null : r.y4m);
  if (await tid(page, 'add-another').isVisible()) await tid(page, 'add-another').click();
  await tid(page, 'expected-session').fill(expected);
  if (manual) {
    await tid(page, 'manual').click();
    await tid(page, 'add-booth').fill(String(r.n));
    await tid(page, 'add-unit').fill(String(r.unit));
    const m = r.manual;
    const get = (re) => m.match(re)[1];
    await tid(page, 'manual-session').fill(get(/Session: (\S+)/));
    await tid(page, 'manual-ballots').fill(get(/Ballots Cast: (\d+)/));
    for (let i = 0; i < POSTS.length; i++) {
      for (let j = 0; j < POSTS[i].names.length; j++) {
        const count = get(new RegExp(`  ${POSTS[i].names[j]}: (\\d+)`));
        await tid(page, `count-p${i + 1}-p${i + 1}c${j + 1}`).fill(count);
      }
    }
    await tid(page, 'manual-checksum').fill(get(/Checksum: (\S+)/));
    await shot(page, 'counting-manual', true);
    await tid(page, 'manual-submit').click();
  } else {
    await tid(page, 'scan').click();
  }
  // A warning shows inline in add-message; a plain success slides up as the snack.
  const outcome = () => page.evaluate(() => {
    const m = document.querySelector('[data-testid="add-message"]')?.textContent.trim();
    const sn = document.querySelector('.snack');
    return m || (sn?.classList.contains('show') ? sn.textContent.trim() : '');
  });
  await page.waitForFunction(() => {
    const sn = document.querySelector('.snack');
    return Boolean(document.querySelector('[data-testid="add-message"]')?.textContent.trim()) || Boolean(sn?.classList.contains('show'));
  }, null, { timeout: 15_000 });
  let msg = await outcome();
  if (/Add this as an extra unit\?/.test(msg)) {
    note(`booth ${r.n} unit ${r.unit}: app asks "${msg.split('?')[0]}?" (spare device); confirmed in front of agents`);
    await shot(page, 'counting-extra-unit', true);
    await tid(page, 'confirm-extra').click();
    await page.waitForFunction(() => !/extra unit\?/.test(document.querySelector('[data-testid="add-message"]')?.textContent ?? ''), null, { timeout: 15_000 });
    await page.waitForFunction(() => {
      const sn = document.querySelector('.snack');
      const m = document.querySelector('[data-testid="add-message"]')?.textContent.trim() ?? '';
      return sn?.classList.contains('show') || (m && !/extra unit\?/.test(m));
    }, null, { timeout: 15_000 });
    msg = await outcome();
  }
  return { ctx, page, msg };
}
for (const r of results) {
  const isManual = r.n === 3;
  const typo = r.n === 4 && r.unit === 2; // agent wrote one letter wrong on the sheet
  const expected = typo ? r.session.slice(0, -1) + (r.session.endsWith('A') ? 'B' : 'A') : r.session;
  const { ctx, page, msg } = await addResult(r, { expected, manual: isManual });
  note(`booth ${r.n} unit ${r.unit}: "${msg}"`);
  if (typo) {
    check(/doesn't match/.test(msg), 'a wrong session code on the sheet is flagged, not counted');
    await shot(page, 'counting-flag', true);
    await tid(page, 'accept-flag').click();
    await tid(page, 'accept-flag').waitFor({ state: 'detached' });
    await page.waitForTimeout(500); // let the laptop finish saving before it is closed
  } else {
    check(/Added/.test(msg), `booth ${r.n} unit ${r.unit} added${isManual ? ' by hand' : ' by camera scan'}`);
  }
  await ctx.close();
}

// ---------------- 7. Result ----------------
note('7. Final result checked against every vote cast');
{
  const { ctx, page } = await openLaptop();
  const results = tid(page, 'results');
  check(await visible(results.getByRole('heading', { name: 'Provisional' })), 'with every device in, the result stays Provisional until declared');
  check(await visible(tid(page, 'declare-card')), 'the laptop asks the officer to confirm from the agents\' sheets that every device is added');
  check((await tid(page, 'print').count()) === 0, 'printing is offered only for a declared result');
  await shot(page, 'counting-declare', true);
  await tid(page, 'declare-final').click();
  await tid(page, 'confirm-declare').click();
  check(await visible(results.getByRole('heading', { name: 'Final' })), 'result is marked Final once declared');
  await shot(page, 'counting-final', true);
  for (let i = 0; i < POSTS.length; i++) {
    for (let j = 0; j < POSTS[i].names.length; j++) {
      const row = results.getByRole('row', { name: new RegExp(`^${POSTS[i].names[j]}\\b`) });
      const shown = Number((await row.locator('td').nth(1).innerText()).trim());
      check(shown === truth[i][j], `${POSTS[i].title}: ${POSTS[i].names[j]} has ${truth[i][j]} votes (app shows ${shown})`);
    }
    const best = Math.max(...truth[i]);
    const winner = POSTS[i].names[truth[i].indexOf(best)];
    const winRow = results.locator('tr.winner');
    check((await winRow.nth(i).innerText()).includes(winner), `${POSTS[i].title}: winner shown is ${winner}`);
  }
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: `${OUT}printed-result.pdf`, format: 'A4' });
  await ctx.close();
}

for (const b of [...Object.values(booths), spare]) await b.ctx.close();
await browser.close();

const secs = Math.round((Date.now() - t0) / 1000);
const truthTable = POSTS.map((p, i) => `- ${p.title}: ${p.names.map((n, j) => `${n} ${truth[i][j]}`).join(', ')}`).join('\n');
writeFileSync(`${OUT}report.md`, `# Simulation report\n\n${problems.length ? `**${problems.length} problem(s):**\n${problems.map((p) => `- ${p}`).join('\n')}` : '**All checks passed.**'}\n\nRan in ${secs} s.\n\n## Votes cast (script's own record)\n\n${truthTable}\n\n## Log\n\n${log.map((l) => `    ${l}`).join('\n')}\n`);
console.log(`\n${problems.length ? `${problems.length} PROBLEM(S)` : 'ALL CHECKS PASSED'} in ${secs} s. Report: ${OUT}report.md`);
process.exit(problems.length ? 1 : 0);
