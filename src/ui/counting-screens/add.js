import { h } from '../dom.js';
import { startScanner } from '../../qr.js';

// The "add a result" form. Calls ctx.submit(...) / ctx.submitScanned(text); never touches the tally itself.
export function addForm(config, configId, ctx) {
  const num = (testid, label, extra = {}) => h('input', { type: 'text', inputmode: 'numeric', testid, 'aria-label': label, autocomplete: 'off', ...extra });
  const booth = num('add-booth', 'Booth number');
  const unit = num('add-unit', 'Unit number');
  const expected = h('input', { type: 'text', testid: 'expected-session', 'aria-label': 'Session code the agents recorded', autocomplete: 'off', autocapitalize: 'characters' });
  const manualSession = h('input', { type: 'text', testid: 'manual-session', 'aria-label': 'Session code', autocomplete: 'off' });
  const ballots = num('manual-ballots', 'Ballots cast');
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

  const video = h('video', { class: 'qr', playsinline: true, muted: true, hidden: true, testid: 'scan-video' });
  const manualBox = h('div', { hidden: true, testid: 'manual-form' },
    h('p', {}, 'Type the numbers shown on the booth screen.'),
    h('p', {}, 'Config ID loaded on this laptop: ', h('strong', { testid: 'manual-config-id' }, configId),
      '. The booth screen must show the same Config ID.'),
    h('label', {}, 'Session', manualSession),
    h('label', {}, 'Ballots cast', ballots),
    countRows,
    h('label', {}, 'Checksum', checksum),
    h('button', { class: 'btn big', type: 'button', testid: 'manual-submit', onclick: submitManual }, 'Add this result'),
  );

  let stop = null;
  const header = () => ({ booth: booth.value, unit: unit.value, expected: expected.value });

  function stopScan() {
    if (stop) stop();
    stop = null;
    video.hidden = true;
  }

  async function startScan() {
    manualBox.hidden = true;
    video.hidden = false;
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
      video.hidden = true;
      ctx.say('The camera could not start. Use manual entry instead.');
    }
  }

  function showManual() {
    stopScan();
    manualBox.hidden = false;
  }

  function submitManual() {
    ctx.submitManual({
      ...header(),
      session: manualSession.value,
      ballots: ballots.value,
      checksum: checksum.value,
      counts: Object.fromEntries(Object.entries(counts).map(([k, el]) => [k, el.value])),
    });
  }

  function clearManual() {
    for (const el of [manualSession, ballots, checksum, ...Object.values(counts)]) el.value = '';
  }

  const root = h('section', { class: 'card' },
    h('h2', {}, 'Add a result'),
    h('label', {}, 'Booth', booth),
    h('label', {}, 'Unit', unit),
    h('label', {}, 'Session code the agents recorded for this unit', expected),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', testid: 'scan', onclick: startScan }, 'Scan QR'),
      h('button', { class: 'btn', type: 'button', testid: 'manual', onclick: showManual }, 'Type numbers'),
    ),
    video,
    manualBox,
  );
  return { root, clearManual, stopScan, header };
}
