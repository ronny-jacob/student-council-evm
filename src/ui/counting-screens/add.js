import { h } from '../dom.js';
import { startScanner } from '../../qr.js';
import { readySound } from '../beep.js';

// The "add a result" form. Calls ctx.submit(...) / ctx.submitScanned(text); never touches the tally itself.
// With camera: false (the demo) the Scan QR button is left out.
export function addForm(config, configId, ctx, { camera = true } = {}) {
  const num = (testid, label, extra = {}) => h('input', { type: 'text', inputmode: 'numeric', testid, 'aria-label': label, autocomplete: 'off', ...extra });
  const booth = num('add-booth', 'Booth Number');
  const unit = num('add-unit', 'Unit Number');
  const expected = h('input', { type: 'text', id: 'expected-session', testid: 'expected-session', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'like K7P-42Q' });
  const manualSession = h('input', { type: 'text', testid: 'manual-session', 'aria-label': 'Session code', autocomplete: 'off' });
  const ballots = num('manual-ballots', 'Ballots Cast');
  const checksum = h('input', { type: 'text', testid: 'manual-checksum', 'aria-label': 'Checksum', autocomplete: 'off' });
  const counts = {};
  const countRows = config.posts.flatMap((post) => [
    h('h3', {}, post.title),
    ...post.candidates.map((c) => {
      const input = num(`count-${post.id}-${c.id}`, `${post.title}: ${c.name}`);
      counts[`${post.id}\u0000${c.id}`] = input;
      return h('label', { class: 'count-row' }, c.name, input);
    }),
  ]);

  const video = h('video', { class: 'qr', playsinline: true, muted: true, testid: 'scan-video' });
  const stopBtn = h('button', { class: 'btn small', type: 'button', testid: 'stop-scan', onclick: () => stopScan() }, 'Stop Camera');
  const scanBox = h('div', { class: 'scan-box', hidden: true },
    h('p', { class: 'help' }, 'Hold the booth phone\'s QR code up to this laptop\'s camera.'), video, stopBtn);
  const manualBox = h('div', { hidden: true, testid: 'manual-form', class: 'manual-form' },
    h('p', {}, 'Type the numbers exactly as the booth screen shows them.'),
    h('label', {}, 'Booth', booth),
    h('label', {}, 'Unit', unit),
    h('p', {}, 'Config ID loaded on this laptop: ', h('strong', { testid: 'manual-config-id' }, configId),
      '. The booth screen must show the same Config ID.'),
    h('label', {}, 'Session', manualSession),
    h('label', {}, 'Ballots Cast', ballots),
    countRows,
    h('label', {}, 'Checksum', checksum),
    h('button', { class: 'btn big', type: 'button', testid: 'manual-submit', onclick: submitManual }, 'Add This Result'),
  );

  let stop = null;
  const header = () => ({ booth: booth.value, unit: unit.value, expected: expected.value });

  function stopScan() {
    if (stop) stop();
    stop = null;
    scanBox.hidden = true;
  }

  async function startScan() {
    readySound(); // during the tap, so the ding can play once the code is read
    if (!ctx.checkCode(expected.value)) return;
    manualBox.hidden = true;
    scanBox.hidden = false;
    let done = false;
    try {
      const abort = new AbortController();
      const stopper = await startScanner(video, (text) => {
        if (done) return;
        done = true;
        stopScan();
        ctx.submitScanned(text, header());
      }, { signal: abort.signal });
      stop = () => { abort.abort(); stopper(); };
      if (done) stopScan();
    } catch {
      scanBox.hidden = true;
      ctx.warn('The camera could not start. Tap "Type Numbers Instead".');
    }
  }

  function showManual() {
    stopScan();
    manualBox.hidden = false;
  }

  function submitManual() {
    readySound();
    ctx.submitManual({
      ...header(),
      session: manualSession.value,
      ballots: ballots.value,
      checksum: checksum.value,
      counts: Object.fromEntries(Object.entries(counts).map(([k, el]) => [k, el.value])),
    });
  }

  // After a result is added, every field is cleared so nothing carries over to the next booth.
  function clearManual() {
    for (const el of [expected, booth, unit, manualSession, ballots, checksum, ...Object.values(counts)]) el.value = '';
    manualBox.hidden = true;
  }

  const root = h('section', { class: 'card add-result' },
    h('h2', {}, 'Add a Booth Result'),
    h('ol', { class: 'steps' },
      h('li', {}, 'On the booth phone, read its booth and unit number.'),
      h('li', {}, 'Find that row on the session sheet and type its session code below.'),
      camera ? h('li', {}, 'Tap Scan QR and hold the booth phone up to the camera.') : null),
    h('label', { for: 'expected-session' }, 'Session Code From the Session Sheet'),
    expected,
    h('div', { class: 'row' },
      camera ? h('button', { class: 'btn big', type: 'button', testid: 'scan', onclick: startScan }, 'Scan QR') : null,
      h('button', { class: 'btn', type: 'button', testid: 'manual', onclick: showManual }, 'Type Numbers Instead'),
    ),
    scanBox,
    manualBox,
  );
  return { root, clearManual, stopScan, header };
}
