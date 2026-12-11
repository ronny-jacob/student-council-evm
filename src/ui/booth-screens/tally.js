import { h } from '../dom.js';

// Only used by the mock-poll tally view and the Closed screen.
export function tallyTable(config, counts) {
  return h('table', { class: 'tally', testid: 'tally' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Post'), h('th', {}, 'Candidate'), h('th', {}, 'Votes'))),
    h('tbody', {},
      config.posts.flatMap((post) =>
        post.candidates.map((c, i) =>
          h('tr', {},
            i === 0 ? h('th', { rowspan: post.candidates.length, scope: 'rowgroup' }, post.title) : null,
            h('td', {}, c.name),
            h('td', { class: 'num', testid: `tally-count-${c.id}` }, String(counts[post.id][c.id])),
          ),
        ),
      ),
    ),
  );
}
