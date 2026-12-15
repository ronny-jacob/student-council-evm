// Records a captioned walkthrough of the whole election day from the real app.
// Usage: npm run build && npm run preview  (in another shell), then: node scripts/make-video.mjs
// Output: video/walkthrough.mp4 (frames in video/frames). Needs ffmpeg on PATH.
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildResult, encodeResult } from '../src/result.js';
import { parseConfig, configId } from '../src/config.js';

const BASE = process.env.EVM_URL ?? 'http://localhost:4173/';
const OUT = fileURLToPath(new URL('../video/', import.meta.url));
const FRAMES = OUT + 'frames/';
// Set in Part 0 from the file the "Create election" form saves.
let fixture;
let config;
let POSTS;
const UNLOCK = '1234';
const CLOSE = '9876';

rmSync(OUT, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium' });
const comp = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
const frames = [];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const secsFor = (text) => Math.max(3.5, Math.min(9, text.split(/\s+/).length / 2.6 + 1.5));

const CSS = `
  *{box-sizing:border-box} body{margin:0;width:1920px;height:1080px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  background:#0b3d91;color:#fff;display:flex;overflow:hidden}
  .shot{flex:0 0 1180px;height:1080px;display:flex;align-items:center;justify-content:center;padding:40px;background:#e9edf5}
  .shot img{max-width:1100px;max-height:1000px;border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.35);border:10px solid #1b1b1b;background:#fff}
  .side{flex:1;padding:80px 64px;display:flex;flex-direction:column;justify-content:center;gap:28px}
  .part{font-size:30px;font-weight:700;letter-spacing:.04em;color:#ffd400;text-transform:uppercase}
  .cap{font-size:50px;line-height:1.25;font-weight:650}
  .who{font-size:28px;opacity:.85}
  .card{flex:1;padding:120px 160px;display:flex;flex-direction:column;justify-content:center;gap:36px}
  .card h1{font-size:96px;margin:0;line-height:1.05} .card p{font-size:44px;margin:0;line-height:1.35;opacity:.95}
  .card ol{font-size:42px;line-height:1.5;margin:0;padding-left:1.2em} .card .part{font-size:36px}
`;

async function render(html, text, i) {
  await comp.setContent(`<!doctype html><style>${CSS}</style><body>${html}</body>`);
  await comp.waitForLoadState('load');
  const file = `${FRAMES}${String(i).padStart(3, '0')}.png`;
  await comp.screenshot({ path: file });
  return file;
}

async function card(html, secs) {
  const i = frames.length;
  frames.push({ file: await render(`<div class="card">${html}</div>`, '', i), secs });
}

let part = '';
// Screenshot `page`, ring `highlight` (a locator) if given, and pair it with a caption.
async function shot(page, caption, { highlight, secs, who } = {}) {
  let ringed = false;
  if (highlight) {
    await highlight.first().scrollIntoViewIfNeeded();
    const box = await highlight.first().boundingBox();
    if (box) {
      await page.evaluate((b) => {
        const r = document.createElement('div');
        r.id = '__ring';
        Object.assign(r.style, {
          position: 'fixed', left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px`, boxSizing: 'border-box',
          border: '5px solid #ff7a00', borderRadius: '10px', pointerEvents: 'none', zIndex: 99999,
        });
        document.documentElement.appendChild(r);
      }, box);
      ringed = true;
    }
  }
  const png = await page.screenshot();
  if (ringed) await page.evaluate(() => document.getElementById('__ring')?.remove());
  const i = frames.length;
  const html = `<div class="shot"><img src="data:image/png;base64,${png.toString('base64')}"></div>
    <div class="side"><div class="part">${esc(part)}</div><div class="cap">${esc(caption)}</div>${who ? `<div class="who">${esc(who)}</div>` : ''}</div>`;
  frames.push({ file: await render(html, caption, i), secs: secs ?? secsFor(caption) });
}

const tid = (page, id) => page.getByTestId(id);
async function pickRole(page, id) {
  await tid(page, 'welcome-real').click();
  await tid(page, id).click();
}
async function pin(page, digits) {
  for (const d of digits) await tid(page, `pin-${d}`).click();
  await tid(page, 'pin-ok').click();
}

// ---------- Intro ----------
await card(`<div class="part">Student Council Election</div><h1>How our digital vote works</h1>
  <p>From creating the ballot to the signed result, in about five minutes.</p>`, 5);
await card(`<div class="part">The big picture</div>
  <ol><li>Each of the 4 booths is a phone, tablet or laptop running the app, with no internet needed.</li>
  <li>Voters pick exactly one candidate for each post. There is no NOTA.</li>
  <li>At closing, each booth shows its totals as a QR code.</li>
  <li>The counting laptop scans the 4 codes and adds them up in seconds.</li></ol>`, 13);
await card(`<div class="part">Who does what</div>
  <ol><li><b>Returning officer</b>: runs the election, holds the recovery codes, runs counting.</li>
  <li><b>Booth officers</b>: set up the booth and let each voter in.</li>
  <li><b>Candidates' agents</b>: watch every key step and write down the codes.</li>
  <li><b>Voters</b>: vote in private on the booth screen.</li></ol>`, 12);

// ---------- Part 0: create the election file ----------
const NAMES = [
  ['Asha Rao', 'Kabir Das', 'Meera Iyer'],
  ['Rohan Gupta', 'Sara Khan', 'Tara Bose'],
  ['Dev Patel', 'Nina Joseph', 'Arjun Menon'],
  ['Isha Verma', 'Farhan Ali', 'Lina George'],
];
const makerCtx = await browser.newContext({ viewport: { width: 560, height: 860 }, deviceScaleFactor: 2, acceptDownloads: true });
const maker = await makerCtx.newPage();
await maker.goto(BASE);
part = 'Part 0 · Creating the election file';
await shot(maker, "New here? Tap 'I want to see how it works' for a 3-minute demo.", { highlight: maker.getByTestId('welcome-demo'), secs: 6 });
await maker.getByTestId('welcome-real').click();
await shot(maker, 'For the real election, tap I\'m running the real election. After nominations close, the returning officer opens the app and chooses Create election file.', { highlight: maker.getByTestId('role-create'), who: 'Returning officer' });
await maker.getByTestId('role-create').click();
await maker.getByTestId('election-name-input').fill('Student Council Election 2026');
await shot(maker, 'Type the election name. The four posts are already filled in; they can be renamed, moved or removed.', { highlight: maker.getByTestId('election-name-input') });
for (let i = 0; i < 4; i++) {
  for (const n of NAMES[i]) {
    await maker.getByTestId(`add-candidate-${i}`).click();
    await maker.locator(`[data-testid^="cand-name-${i}-"]`).last().fill(n);
  }
  if (i === 0) await shot(maker, 'Add each candidate under their post. Tap + Photo to add a photo if you want one; the arrows set the ballot order.', { highlight: maker.getByTestId('post-0'), secs: 8 });
}
await shot(maker, 'This box lists anything still missing. When it says Ready to save, the form is complete.', { highlight: maker.getByTestId('problems') });
await maker.getByTestId('preview').click();
await shot(maker, 'Preview ballot shows exactly what voters will see. Nothing is recorded. Check every name.', { highlight: maker.getByTestId('preview-banner') });
await maker.getByTestId('cancel-ballot').click();
const dl = maker.waitForEvent('download');
await maker.getByTestId('save').click();
const fileOnDisk = `${OUT}student-council-election-2026.json`;
await (await dl).saveAs(fileOnDisk);
fixture = readFileSync(fileOnDisk, 'utf8');
config = parseConfig(fixture);
POSTS = config.posts.map((p) => p.id);
await shot(maker, 'Save. The file downloads. Write down its Config ID, then send the file to every booth and the counting laptop.', { highlight: maker.getByTestId('saved-config-id'), secs: 8 });
await makerCtx.close();

// ---------- Booth ----------
const boothCtx = await browser.newContext({ viewport: { width: 560, height: 860 }, deviceScaleFactor: 2 });
const booth = await boothCtx.newPage();
await booth.clock.install();
await booth.goto(BASE);

part = 'Part 1 · Setting up a booth';
await tid(booth, 'welcome-real').click();
await shot(booth, 'Open the app on the booth device and choose Booth.', { highlight: tid(booth, 'role-booth'), who: 'Booth officer' });
await tid(booth, 'role-booth').click();
await shot(booth, 'Choose the election file. It loads at once.', { highlight: tid(booth, 'config-file') });
await tid(booth, 'config-file').setInputFiles(fileOnDisk);
await shot(booth, 'Check that the Config ID matches the one written down when the file was saved.', { highlight: tid(booth, 'config-id') });
await tid(booth, 'unlock-pin').fill(UNLOCK);
await tid(booth, 'close-pin').fill(CLOSE);
await shot(booth, 'Set two PINs: an unlock PIN to let each voter in, and a different close PIN for officer actions.', { highlight: tid(booth, 'do-setup') });
await tid(booth, 'do-setup').click();
await shot(booth, 'Write down the recovery code. It goes in a sealed envelope that the returning officer keeps.', { highlight: tid(booth, 'recovery-code'), who: 'It is shown only once.' });
await tid(booth, 'recovery-ack').check();
await tid(booth, 'recovery-done').click();

part = 'Part 2 · Mock poll in front of agents';
await shot(booth, 'The booth starts in a MOCK POLL. Cast one test vote to check that it works.', { who: 'Agents watch.' });
await tid(booth, 'officer-unlock').click();
await pin(booth, UNLOCK);
for (const post of POSTS) { await tid(booth, `candidate-${post}c2`).click(); await tid(booth, 'next').click(); }
await tid(booth, 'cast').click();
await booth.clock.runFor(3100);
await tid(booth, 'show-mock-tally').click();
await pin(booth, CLOSE);
await shot(booth, 'Show the mock tally with the close PIN. The test vote appears where it should.', { highlight: tid(booth, 'tally-count-p1c2') });
await tid(booth, 'tally-back').click();
await tid(booth, 'reset-mock').click();
await pin(booth, CLOSE);
await shot(booth, 'Reset the mock votes. Agents check that every count is back to zero.', { highlight: booth.getByText('All counts are zero') });

part = 'Part 3 · Sealing the booth';
await tid(booth, 'seal').click();
await tid(booth, 'seal-booth').selectOption('1');
await shot(booth, 'Seal the booth: choose its booth number. Unit 1 is the main device; a spare would be unit 2.', { highlight: tid(booth, 'seal-booth') });
await tid(booth, 'seal-next').click();
await pin(booth, CLOSE);
const session1 = (await tid(booth, 'session-code').innerText()).trim();
await shot(booth, 'Sealed. Agents write this session code on their sheet. It proves later that the votes came from this device.', { highlight: tid(booth, 'session-code'), secs: 8, who: 'Agents: write it down.' });

part = 'Part 4 · Voting';
await shot(booth, 'For each voter, the officer checks their name on the roll and taps Unlock.', { highlight: tid(booth, 'officer-unlock'), who: 'Booth officer' });
await tid(booth, 'officer-unlock').click();
await shot(booth, 'The officer enters the unlock PIN. The voter then votes alone.', { highlight: tid(booth, 'pin-ok') });
await pin(booth, UNLOCK);
await shot(booth, 'One post per screen. Next stays off until the voter picks someone: a choice is required for every post.', { highlight: tid(booth, 'next'), who: 'Voter' });
await tid(booth, 'candidate-p1c1').click();
await shot(booth, 'Tap a candidate, then Next.', { highlight: tid(booth, 'candidate-p1c1'), who: 'Voter' });
await tid(booth, 'next').click();
for (const post of POSTS.slice(1)) { await tid(booth, `candidate-${post}c1`).click(); await tid(booth, 'next').click(); }
await shot(booth, 'The review screen shows all four choices. Tap a row to change it. Then tap Cast my vote.', { highlight: tid(booth, 'cast'), who: 'Voter' });
await tid(booth, 'cast').click();
await shot(booth, '"Your vote has been recorded." The voter leaves the booth.', { highlight: tid(booth, 'recorded'), who: 'Voter' });
await booth.clock.runFor(3100);
await shot(booth, 'Between voters the screen shows only how many ballots were cast, never who is ahead. Agents compare this number with the roll.', { highlight: tid(booth, 'ballots-cast'), secs: 8 });

// Cast more ballots off camera with a deterministic spread of choices.
const spread = [[1, 1, 2, 1, 3, 2, 1, 2], [2, 1, 2, 3, 2, 1, 2, 2], [1, 3, 3, 1, 3, 2, 3, 1], [2, 2, 1, 1, 2, 3, 2, 1]];
for (let n = 0; n < 63; n++) {
  await tid(booth, 'officer-unlock').click();
  await pin(booth, UNLOCK);
  for (let i = 0; i < POSTS.length; i++) { await tid(booth, `candidate-${POSTS[i]}c${spread[i][n % 8]}`).click(); await tid(booth, 'next').click(); }
  await tid(booth, 'cast').click();
  await tid(booth, 'recorded').waitFor();
  await booth.clock.runFor(3100);
}
await shot(booth, 'Polling continues the same way until closing time.', { highlight: tid(booth, 'ballots-cast') });

part = 'Part 5 · Closing the booth';
await tid(booth, 'officer-menu').click();
await pin(booth, CLOSE);
await shot(booth, 'At closing time the officer opens the Officer menu with the close PIN and taps Close poll.', { highlight: tid(booth, 'close-poll'), who: 'Booth officer' });
await tid(booth, 'close-poll').click();
await shot(booth, 'Confirm. A closed poll can never be reopened.', { highlight: tid(booth, 'confirm-close') });
await tid(booth, 'confirm-close').click();
await shot(booth, 'The booth shows its final totals. Agents check the session code matches their sheet and photograph the screen.', { highlight: tid(booth, 'session-code'), secs: 8, who: 'Agents: photograph it.' });
await shot(booth, 'This QR code carries the totals to the counting laptop.', { highlight: tid(booth, 'result-qr') });
await shot(booth, 'If the camera fails, these numbers can be typed in by hand. The checksum catches typing mistakes.', { highlight: tid(booth, 'manual-numbers') });

// Rebuild booth 1's result exactly as the booth encoded it (same inputs give the same checksum).
const counts = {};
for (const post of config.posts) {
  counts[post.id] = {};
  for (const c of post.candidates) counts[post.id][c.id] = Number((await tid(booth, `tally-count-${c.id}`).innerText()).trim());
}
const cid = await configId(config);
const r1 = await buildResult({ phase: 'closed', configId: cid, booth: 1, unit: 1, sessionCode: session1, ballotsCast: 64, counts });

// ---------- Counting ----------
const countCtx = await browser.newContext({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 2 });
const lap = await countCtx.newPage();
await lap.goto(BASE);
part = 'Part 6 · Counting';
await pickRole(lap, 'role-counting');
await shot(lap, 'On the counting laptop, choose Counting and choose the same election file.', { highlight: tid(lap, 'config-file'), who: 'Returning officer, with agents watching' });
await tid(lap, 'config-file').setInputFiles(fileOnDisk);
await shot(lap, 'Once loaded, the file box folds into one line. Check the Config ID.', { highlight: tid(lap, 'loaded-config-id') });

async function enter(booth, unit, session) {
  await tid(lap, 'expected-session').fill(session);
}
await enter(1, 1, session1);
await shot(lap, "For each booth phone, type the session code from the agents' sheet for that booth and unit.", { highlight: tid(lap, 'expected-session') });
await lap.evaluate((t) => window.__evmTestScan(t), encodeResult(r1));
await shot(lap, 'Then tap Scan QR and hold the booth phone up to the camera. The booth and unit come from the QR code; the app checks the election and session.', { highlight: tid(lap, 'add-message') });
await shot(lap, 'Until every booth is in, the results say Provisional.', { highlight: tid(lap, 'results').getByRole('heading', { name: 'Provisional' }) });

const mk = async (booth, sessionCode, v) => {
  const c = {};
  for (const post of config.posts) c[post.id] = Object.fromEntries(post.candidates.map((x, i) => [x.id, v[i]]));
  return buildResult({ phase: 'closed', configId: cid, booth, unit: 1, sessionCode, ballotsCast: v[0] + v[1] + v[2], counts: c });
};
const r2 = await mk(2, 'K7P-3QX', [38, 22, 15]);
const r3 = await mk(3, 'M4T-9RW', [30, 28, 17]);
const r4 = await mk(4, 'H2D-8LV', [33, 24, 18]);
await enter(2, 1, r2.sessionCode);
await lap.evaluate((t) => window.__evmTestScan(t), encodeResult(r2));
// Booth 3: the agent's sheet has a typo, so the app flags it.
await enter(3, 1, 'M4T-9RV');
await lap.evaluate((t) => window.__evmTestScan(t), encodeResult(r3));
await shot(lap, "If a session code doesn't match the agents' sheet, the app flags it instead of counting it.", { highlight: tid(lap, 'flag-expected').or(tid(lap, 'add-message')) });
await shot(lap, 'Officer and agents check the device and the sheets together, then choose Accept or Reject.', { highlight: tid(lap, 'accept-flag'), secs: 7 });
await tid(lap, 'accept-flag').click();
await enter(4, 1, r4.sessionCode);
await lap.evaluate((t) => window.__evmTestScan(t), encodeResult(r4));
await shot(lap, "With every booth in, the officer checks the agents' sheets for any spare device, then declares the result final in front of agents.", { highlight: tid(lap, 'declare-final'), secs: 7 });
await tid(lap, 'declare-final').click();
await tid(lap, 'confirm-declare').click();
await shot(lap, 'Now the results say Final and show the winner for each post.', { highlight: tid(lap, 'results').getByRole('heading', { name: 'Final' }), secs: 8 });
await tid(lap, 'results').getByRole('table').first().scrollIntoViewIfNeeded();
await shot(lap, 'A tie is never broken by the app. It is flagged for the council to decide under its own rules.', { secs: 6 });

await lap.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
await lap.emulateMedia({ media: 'print' });
await lap.evaluate(() => window.scrollTo(0, 0));
await shot(lap, 'Print the record. The returning officer and agents sign it. That is the official result.', { highlight: tid(lap, 'print-header'), secs: 7 });
await lap.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await shot(lap, 'Signature lines are at the bottom of the printed page.', { highlight: tid(lap, 'signatures') });

// ---------- Outro ----------
await card(`<div class="part">Recap</div>
  <ol><li>Set up each booth, then run a mock poll and reset it to zero in front of agents.</li>
  <li>Seal the booth. Agents write down the session code.</li>
  <li>Unlock once per voter. One choice per post, then Cast my vote.</li>
  <li>Close the poll. Agents check the code and photograph the totals.</li>
  <li>Scan every booth on the counting laptop. Print, sign, done.</li></ol>`, 14);
await card(`<div class="part">Before polling day</div><h1>Rehearse it once</h1>
  <p>Run the full dry run the day before, then erase every device. Details are in the returning-officer guide, the officer guide, the agents' briefing and the voter card.</p>`, 9);

await browser.close();

// ---------- Encode ----------
const list = frames.map((f) => `file '${f.file}'\nduration ${f.secs.toFixed(2)}`).join('\n') + `\nfile '${frames.at(-1).file}'\n`;
writeFileSync(OUT + 'frames.txt', list);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', OUT + 'frames.txt',
  '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', OUT + 'walkthrough.mp4']);
const total = frames.reduce((a, f) => a + f.secs, 0);
console.log(`${frames.length} frames, ${Math.round(total)} s -> ${OUT}walkthrough.mp4`);
