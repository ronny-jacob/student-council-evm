import { h } from '../dom.js';

export function boothList(tally) {
  if (!tally.entries.length) return h('p', { testid: 'booth-list-empty' }, 'No results added yet.');
  return h('table', { class: 'tally', testid: 'booth-list' },
    h('thead', {}, h('tr', {}, ['Booth', 'Unit', 'Session', 'Ballots', 'Status'].map((t) => h('th', {}, t)))),
    h('tbody', {}, tally.entries.map((e) => h('tr', {},
      h('td', {}, String(e.booth)),
      h('td', {}, String(e.unit)),
      h('td', {}, e.sessionCode),
      h('td', { class: 'num' }, String(e.ballotsCast)),
      h('td', {}, e.status === 'flagged' ? 'flagged (not counted)' : 'counted'),
    ))),
  );
}

function lostList(res) {
  if (!res.lostUnits.length) return null;
  return h('p', { testid: 'lost-units' },
    'Units marked lost (not counted): ',
    res.lostUnits.map((l) => `Booth ${l.booth} unit ${l.unit}`).join(', '));
}

export function resultsView(res, anyCounted, onPrint = () => window.print(), onDeclare = () => {}) {
  const heading = h('h2', {}, res.final ? 'Final' : 'Provisional');
  if (!anyCounted) {
    return h('section', { testid: 'results' }, heading, h('p', {}, 'No booths counted yet'), lostList(res));
  }
  return h('section', { testid: 'results' },
    heading,
    h('p', {}, res.final ? `Ballots counted: ${res.ballotsTotal}` : `Ballots counted so far: ${res.ballotsTotal}`),
    lostList(res),
    res.complete && !res.final
      ? h('div', { class: 'card declare no-print', testid: 'declare-card' },
        h('p', {}, h('strong', {}, 'Every result that has arrived is counted.')),
        h('p', {}, 'Before declaring the result, check the agents\' sheets: has every device been added, including any spare device used at a booth?'),
        h('button', { class: 'btn big primary', type: 'button', testid: 'declare-final', onclick: onDeclare }, 'Yes, every device is added: declare the final result'))
      : null,
    res.posts.map((post) => {
      const names = post.rows.filter((r) => post.winners.includes(r.candidateId)).map((r) => r.name);
      return h('div', { class: 'card' },
        h('h3', {}, post.title),
        res.final && post.tie
          ? h('p', { class: 'tie', role: 'alert', testid: 'tie' }, `TIE: ${names.join(', ')}`)
          : null,
        h('table', { class: 'tally' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Candidate'), h('th', { class: 'num' }, 'Votes'), h('th', {}, ''))),
          h('tbody', {}, post.rows.map((r) => {
            const win = res.final && !post.tie && post.winners.includes(r.candidateId);
            return h('tr', { class: win ? 'winner' : null },
              h('td', {}, r.name),
              h('td', { class: 'num' }, String(r.votes)),
              h('td', {}, win ? h('span', { class: 'tag' }, 'Winner') : ''),
            );
          })),
        ),
      );
    }),
    res.final ? h('button', { class: 'btn big no-print', type: 'button', testid: 'print', onclick: onPrint }, 'Print results') : null,
  );
}
