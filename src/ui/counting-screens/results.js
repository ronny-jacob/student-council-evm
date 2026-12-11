import { h } from '../dom.js';

export function boothList(tally) {
  if (!tally.entries.length) return h('p', { testid: 'booth-list-empty' }, 'No results added yet.');
  return h('table', { class: 'tally', testid: 'booth-list' },
    h('thead', {}, h('tr', {}, ['Booth', 'Unit', 'Ballots', 'Status'].map((t) => h('th', {}, t)))),
    h('tbody', {}, tally.entries.map((e) => h('tr', {},
      h('td', {}, String(e.booth)),
      h('td', {}, String(e.unit)),
      h('td', { class: 'num' }, String(e.ballotsCast)),
      h('td', {}, e.status === 'flagged' ? 'flagged (not counted)' : 'counted'),
    ))),
  );
}

export function resultsView(res, anyCounted) {
  const heading = h('h2', {}, res.complete ? 'Final' : 'Provisional');
  if (!anyCounted) {
    return h('section', { testid: 'results' }, heading, h('p', {}, 'No booths counted yet'));
  }
  return h('section', { testid: 'results' },
    heading,
    h('p', {}, `Ballots counted so far: ${res.ballotsTotal}`),
    res.posts.map((post) => {
      const names = post.rows.filter((r) => post.winners.includes(r.candidateId)).map((r) => r.name);
      return h('div', { class: 'card' },
        h('h3', {}, post.title),
        res.complete && post.tie
          ? h('p', { class: 'tie', role: 'alert', testid: 'tie' }, `TIE: ${names.join(', ')}`)
          : null,
        h('table', { class: 'tally' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Candidate'), h('th', {}, 'Votes'), h('th', {}, ''))),
          h('tbody', {}, post.rows.map((r) => {
            const win = res.complete && !post.tie && post.winners.includes(r.candidateId);
            return h('tr', { class: win ? 'winner' : null },
              h('td', {}, r.name),
              h('td', { class: 'num' }, String(r.votes)),
              h('td', {}, win ? 'Winner' : ''),
            );
          })),
        ),
      );
    }),
    h('button', { class: 'btn no-print', type: 'button', testid: 'print', onclick: () => window.print() }, 'Print results'),
  );
}
