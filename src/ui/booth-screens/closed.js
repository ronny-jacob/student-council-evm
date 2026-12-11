import { h } from '../dom.js';
import { tallyTable } from './tally.js';
import { renderQr } from '../../qr.js';
import { encodeResult } from '../../result.js';

export function closedScreen(ctx, result) {
  const { config } = ctx.service.state;
  const canvas = h('canvas', { class: 'qr', testid: 'result-qr', 'aria-label': 'Result QR code' });
  renderQr(encodeResult(result), canvas).catch(() => {});
  const lines = [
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
    h('h1', {}, 'Poll closed'),
    h('p', {}, 'Session code: ', h('strong', { testid: 'session-code' }, result.sessionCode)),
    h('p', {}, 'Ballots cast: ', h('strong', { testid: 'ballots-cast' }, String(result.ballotsCast))),
    h('p', { class: 'notice' }, 'Poll closed. This cannot be reopened.'),
    tallyTable(config, result.counts),
    canvas,
    h('pre', { class: 'manual', testid: 'manual-numbers' }, lines.join('\n')),
  );
}

export function integrityScreen() {
  return h('main', { class: 'screen fatal', role: 'alert', testid: 'integrity-error' },
    h('h1', {}, 'Stored counts are inconsistent. Do not continue. Call the returning officer.'),
  );
}
