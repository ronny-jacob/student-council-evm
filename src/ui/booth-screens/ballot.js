import { h } from '../dom.js';

// The officer's cancel sits at the top right, sharing a line with a short note, far from the voter's
// Back, Next and Cast My Vote at the bottom, so a voter's thumb doesn't land on it by mistake.
function topLine(ctx, note) {
  return h('div', { class: 'ballot-top' }, note,
    h('button', { class: 'btn small officer-cancel', type: 'button', testid: 'cancel-ballot', onclick: ctx.cancelFlow }, 'Officer: Cancel Ballot'));
}

// Both ballot screens reserve the same space for their list: X + 1 rows (X = the most names on any post), or one row
// per post if there are more posts than that, so the review list always fits. A photo anywhere makes every row the
// photo height. So Back and Next, and later Cast My Vote, sit in one place throughout.
function reserved(posts) {
  const rows = Math.max(Math.max(...posts.map((p) => p.candidates.length)) + 1, posts.length);
  const photos = posts.some((p) => p.candidates.some((c) => c.photo));
  return { class: photos ? 'reserve has-photos' : 'reserve', style: `--rows: ${rows}` };
}

function mockBanner(ctx) {
  return ctx.service.state.phase === 'mock' ? h('div', { class: 'banner', role: 'status' }, 'MOCK POLL: test votes only') : null;
}

export function ballotScreen(ctx) {
  const { service, ui, go } = ctx;
  const b = ui.ballot;
  const posts = service.state.config.posts;
  const post = posts[b.step];
  const chosen = b.selections[post.id];
  const last = b.step === posts.length - 1;
  const rerender = () => go({ name: 'ballot' });

  const cards = post.candidates.map((c) =>
    h('button', {
      class: 'candidate', type: 'button', role: 'radio', 'aria-checked': String(chosen === c.id), testid: `candidate-${c.id}`,
      onclick: () => { b.selections[post.id] = c.id; rerender(); },
    },
      h('span', { class: 'radio', 'aria-hidden': 'true' }),
      c.photo ? h('img', { src: c.photo, alt: '' }) : null,
      h('span', { class: 'cname' }, c.name),
    ));

  return h('main', { class: 'screen' },
    mockBanner(ctx),
    h('h1', {}, post.title),
    topLine(ctx, h('p', { class: 'progress' }, `Post ${b.step + 1} of ${posts.length}`)),
    h('p', { class: 'help', testid: 'ballot-hint' }, `Tap one name, then ${last || b.fromReview ? 'Review' : 'Next'}.`),
    h('div', { role: 'radiogroup', 'aria-label': post.title, ...reserved(posts), class: `cards ${reserved(posts).class}` }, cards),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', testid: 'back', disabled: b.step === 0, onclick: () => { b.step -= 1; rerender(); } }, 'Back'),
      h('button', { class: 'btn big', type: 'button', testid: 'next', disabled: !chosen, onclick: () => {
        if (b.fromReview || last) go({ name: 'review' });
        else { b.step += 1; rerender(); }
      } }, last || b.fromReview ? 'Review' : 'Next'),
    ),
  );
}

export function reviewScreen(ctx) {
  const { service, ui, go } = ctx;
  const b = ui.ballot;
  const posts = service.state.config.posts;
  const complete = posts.every((p) => b.selections[p.id]);
  const name = (p) => p.candidates.find((c) => c.id === b.selections[p.id])?.name ?? 'Not chosen';
  const cast = h('button', { class: 'btn big primary', type: 'button', testid: 'cast', disabled: !complete, onclick: () => {
    cast.disabled = true;
    ctx.castBallot();
  } }, 'Cast My Vote');
  return h('main', { class: 'screen' },
    mockBanner(ctx),
    h('h1', {}, 'Check Your Choices'),
    // Laid out line for line like a post's ballot, so Cast My Vote lands exactly where Next was.
    topLine(ctx, h('p', { class: 'progress' }, 'Last step')),
    h('p', { class: 'help' }, 'Tap a row to change it.'),
    h('ul', { ...reserved(posts), class: `review ${reserved(posts).class}` }, posts.map((p, i) =>
      // One row per post, the same height as a name card: the post small above, the chosen name below.
      h('li', {}, h('button', { class: 'btn review-row', type: 'button', testid: `review-${p.id}`, onclick: () => {
        b.step = i; b.fromReview = true; go({ name: 'ballot' });
      } }, h('span', { class: 'review-post' }, p.title), h('strong', { class: 'review-name' }, name(p)))))),
    cast,
  );
}

// A big green tick in a circle: readable from a few steps away. Decorative, the heading says it in words.
function tick() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'tick');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const circle = document.createElementNS(ns, 'circle');
  circle.setAttribute('cx', '50'); circle.setAttribute('cy', '50'); circle.setAttribute('r', '48');
  circle.setAttribute('fill', '#0a5c2e');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M27 52 L43 68 L74 34');
  path.setAttribute('fill', 'none'); path.setAttribute('stroke', '#fff'); path.setAttribute('stroke-width', '10');
  path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
  svg.append(circle, path);
  return svg;
}

export function recordedScreen() {
  return h('main', { class: 'screen recorded', testid: 'recorded' },
    h('h1', {}, 'Your Vote Has Been Recorded'),
    tick(),
    h('p', { class: 'thanks' }, 'Thank you. You may leave the booth.'),
  );
}
