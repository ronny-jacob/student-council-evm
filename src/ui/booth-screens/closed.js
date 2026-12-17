import { h, codePanel, statusTag, warnIcon } from '../dom.js';
import { tallyTable } from './tally.js';
import { renderQr } from '../../qr.js';
import { encodeResult } from '../../result.js';

export function closedScreen(ctx, result) {
  const { config } = ctx.service.state;
  const canvas = h('canvas', { class: 'qr', testid: 'result-qr', 'aria-label': 'Result QR code' });
  const qrFailed = h('p', { class: 'error', role: 'alert', testid: 'qr-failed', hidden: true }, 'QR unavailable — use the numbers below');
  renderQr(encodeResult(result), canvas).catch(() => {
    canvas.hidden = true;
    qrFailed.hidden = false;
  });
  const lines = [
    `Config ID: ${result.configId}`,
    `Booth: ${result.booth}`,
    `Unit: ${result.unit}`,
    `Session: ${result.sessionCode}`,
    `Ballots cast: ${result.ballotsCast}`,
    ...config.posts.flatMap((p) => [
      p.title,
      ...p.candidates.map((c) => `  ${c.name}: ${result.counts[p.id][c.id]}`),
    ]),
    `Checksum: ${result.checksum}`,
  ];
  return h('main', { class: 'screen' },
    h('h1', {}, `Poll Closed · Booth ${result.booth} · Unit ${result.unit}`),
    statusTag('Poll Closed'),
    h('p', { class: 'notice' }, 'Poll closed. This cannot be reopened.'),
    codePanel({ label: 'Session Code (agents: check it matches your sheet)', code: result.sessionCode, testid: 'session-code' }),
    h('p', {}, 'Ballots cast: ', h('strong', { testid: 'ballots-cast' }, String(result.ballotsCast))),
    h('p', {}, 'Config ID: ', h('strong', { testid: 'closed-config-id' }, result.configId)),
    h('h2', {}, 'For the Counting Table: Scan This QR Code'),
    canvas,
    qrFailed,
    h('h2', {}, 'Totals (agents: photograph this)'),
    tallyTable(config, result.counts),
    h('h2', {}, 'If the QR Code Cannot Be Scanned, Type These Numbers'),
    h('pre', { class: 'manual', testid: 'manual-numbers' }, lines.join('\n')),
    h('button', { class: 'btn danger-text', type: 'button', testid: 'erase-device', onclick: ctx.eraseFlow }, warnIcon(), 'Erase This Device'),
  );
}

export function integrityScreen(ctx) {
  return h('main', { class: 'screen fatal', role: 'alert', testid: 'integrity-error' },
    h('h1', {}, 'Stored counts are inconsistent. Do not continue. Call the returning officer.'),
    h('button', { class: 'btn small', type: 'button', testid: 'show-stored-numbers', onclick: ctx.storedNumbersFlow },
      'Officer: Show Stored Numbers (INVALID)'),
  );
}

const show = (v) => (v === undefined ? 'missing' : typeof v === 'number' ? String(v) : JSON.stringify(v));

// Raw stored numbers for the returning officer after an integrity failure. Not a result: no QR, no checksum.
export function storedNumbersScreen(ctx) {
  const { service, go } = ctx;
  const s = service.state ?? {};
  const counts = s.counts && typeof s.counts === 'object' ? s.counts : {};
  const posts = Array.isArray(s.config?.posts) ? s.config.posts : [];
  const known = new Set(posts.map((p) => p.id));
  const lines = [
    `Config ID: ${show(s.configId)}`,
    `Phase: ${show(s.phase)}`,
    `Booth: ${show(s.booth)}`,
    `Unit: ${show(s.unit)}`,
    `Session: ${show(s.sessionCode)}`,
    `Ballots cast: ${show(s.ballotsCast)}`,
    ...posts.flatMap((p) => [
      p.title,
      ...(p.candidates ?? []).map((c) => `  ${c.name}: ${show(counts[p.id]?.[c.id])}`),
    ]),
    ...Object.keys(counts).filter((k) => !known.has(k)).map((k) => `Unexpected entry ${k}: ${show(counts[k])}`),
  ];
  return h('main', { class: 'screen' },
    h('div', { class: 'invalid', role: 'alert', testid: 'invalid-banner' }, 'INVALID'),
    h('p', { class: 'error' }, 'These stored numbers failed the integrity check. They are not a valid result. Record them for the returning officer only.'),
    h('pre', { class: 'manual', testid: 'stored-numbers' }, lines.join('\n')),
    h('button', { class: 'btn', type: 'button', testid: 'stored-numbers-back', onclick: () => go(null) }, 'Back'),
  );
}
