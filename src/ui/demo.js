// "See how it works": a banner and a narration card above the REAL booth and counting screens, which run on the
// demo database `evm-demo` through DemoEngine. Nothing here stores a role or opens the real database `evm`.
// Only one screen is mounted at a time, and it is unmounted before any engine action, so only one BoothService
// touches the demo store at once.

import { h, setChildren, warnIcon } from './dom.js';
import { mountBooth } from './booth.js';
import { mountCounting } from './counting.js';
import { DemoEngine } from '../demo/engine.js';
import { DEMO_PINS } from '../demo/sample.js';
import { buildResult } from '../result.js';
import { readySound } from './beep.js';

const SAY = {
  start: 'The officer checks this booth starts at zero, then writes this session code on the session sheet.',
  vote: 'Pick one name for each post, check, and cast.',
  voted: 'Vote again as another student with "Officer: Start a Vote", or add 20 demo voters. Then close the booth.',
  closed: 'At the counting table this QR code is scanned in seconds.',
  counting: "Every booth's result is combined in minutes, not hours.",
  declare: "The officer checks the session sheet for spare phones, then declares the result. Scroll down and tap Declare Final Result.",
  cheat: 'Now replay the day, but a volunteer secretly resets Booth 1 during polling and adds 10 votes.',
  caught: 'It is not counted until the officer decides. Reject it if no one can explain the new code.',
  guide: 'That was the whole day. Here it is for a real election.',
  error: 'Something went wrong in the demo. Tap Try Again.',
};

const GUIDE_STEPS = [
  'A week before: the returning officer makes the election file and sends it to every booth phone and the counting laptop.',
  'The day before: open the app link on every device while online, then do a practice run.',
  'Polling morning: each booth loads the file, sets two PINs and casts a test vote. Then it is sealed and its session code goes on the returning officer\'s session sheet.',
  'Voting: the officer checks each student on the list and unlocks one ballot for them.',
  'Closing: the officer closes the poll. The booth shows its totals and a QR code.',
  'Counting: the laptop scans each booth\'s QR code, flags anything odd, and the officer declares the final result. Print it and sign it.',
];

export async function mountDemo(root, { onLeave }) {
  const state = { step: 'booth', phase: 'sealed', ballots: 0, booth1In: false, final: false, error: false };
  let engine = null;
  let current = null; // the mounted booth or counting screen: { unmount }
  let busy = false;
  let ended = false;

  const exitBtn = h('button', { class: 'btn small', type: 'button', testid: 'demo-exit', onclick: () => finish(onLeave) }, 'Exit Demo');
  const text = h('p', { class: 'demo-text', 'aria-live': 'polite' });
  const extra = h('div', { class: 'demo-extra' });
  const actions = h('div', { class: 'demo-actions' });
  const stage = h('div', { class: 'demo-stage' });
  const narrationCard = h('section', { class: 'card demo-card', testid: 'demo-narration', 'aria-label': 'Demo guide' }, text, extra, actions);
  setChildren(root, h('div', { class: 'demo' },
    h('div', { class: 'demo-bar' }, h('div', { class: 'banner demo-strip', role: 'status', testid: 'demo-banner' }, 'DEMO – not a real vote'), exitBtn),
    narrationCard,
    stage,
  ));

  const starting = DemoEngine.start();

  // Leaves the demo exactly once: unmounts the screen, deletes `evm-demo`, then goes on (welcome page or a new demo).
  async function finish(next) {
    if (ended) return;
    ended = true;
    exitBtn.disabled = true;
    renderCard();
    current?.unmount();
    current = null;
    try {
      await (await starting).leave();
    } catch {
      // the demo database could not be opened or deleted; the next demo start wipes it anyway
    }
    next();
  }
  const restart = () => finish(() => mountDemo(root, { onLeave }).catch(() => onLeave()));

  // Runs one demo action: its button and every other demo button stay disabled until it is done.
  async function act(fn) {
    if (busy || ended) return;
    busy = true;
    stage.inert = true;
    renderCard();
    try {
      await fn();
    } catch {
      if (!ended) state.error = true;
    } finally {
      if (!ended) {
        busy = false;
        stage.inert = false;
        renderCard();
        if (scrollToCard) {
          scrollToCard = false;
          narrationCard.scrollIntoView?.({ block: 'start' });
        }
      }
    }
  }

  function unmountCurrent() {
    current?.unmount();
    current = null;
  }

  // Mounts a screen into the stage; if the demo was left meanwhile, unmounts it again at once.
  async function show(mount) {
    const m = await mount();
    if (ended) { m.unmount(); return false; }
    current = m;
    return true;
  }

  const boothScreen = () => show(() => mountBooth(stage, engine.store, {
    onLeave: () => finish(onLeave),
    demo: {
      unlockPin: DEMO_PINS.unlock,
      closePin: DEMO_PINS.close,
      onChange: (phase, ballots) => { state.phase = phase; state.ballots = ballots; renderCard(); },
    },
  }));
  const countingScreen = () => show(() => mountCounting(stage, engine.store, {
    onLeave: () => finish(onLeave),
    demo: { onChange: ({ final, booths }) => { state.final = final; state.booth1In = booths.includes(1); renderCard(); } },
  }));

  const moreVoters = () => act(async () => {
    unmountCurrent();
    await engine.addVoters(20);
    if (!ended) await boothScreen();
  });
  const closeBooth = () => act(async () => {
    unmountCurrent();
    await engine.closeBooth();
    if (!ended) await boothScreen();
  });
  const toCounting = () => act(async () => {
    unmountCurrent();
    await engine.prepareCounting({ fresh: false });
    if (ended) return;
    state.step = 'counting';
    await countingScreen();
  });
  const handover = () => { readySound(); return act(async () => {
    const result = await buildResult(await engine.store.get('booth'));
    if (ended) return;
    await current.submitResult(result, engine.sheetCodes[1]);
    showMessage();
  }); };
  const cheat = () => act(async () => {
    unmountCurrent();
    const result = await engine.cheat();
    if (ended) return;
    await engine.prepareCounting({ fresh: true });
    if (ended) return;
    state.step = 'cheat';
    if (!(await countingScreen())) return;
    await current.submitResult(result, engine.sheetCodes[1]);
    showMessage();
  });
  const guide = () => act(async () => {
    unmountCurrent();
    state.step = 'guide';
    setChildren(stage, h('main', { class: 'screen' },
      h('h1', {}, 'How to Run the Real Election'),
      h('ol', { class: 'steps guide-steps' }, GUIDE_STEPS.map((s) => h('li', {}, s))),
      h('p', {}, 'To begin, go back to the start and tap "I\'m Running the Real Election". The returning officer has the full guide.'),
    ));
  });

  // The counting screen's own message (added, or flagged) sits below the add form: bring it into view.
  // After the message shows, the narration card (with the next-step button) is brought back into view once the
  // buttons are redrawn (see act). The sticky demo bar's height is allowed for by scroll-margin on the card.
  let scrollToCard = false;
  const showMessage = () => { scrollToCard = true; };

  const button = (testid, label, onclick, cls = '') =>
    h('button', { class: `btn ${cls}`.trim(), type: 'button', testid, disabled: busy || ended, onclick }, label);

  // The session sheet the officer types from at the counting table (filled in by the demo).
  function sessionSheet() {
    if (!engine) return null;
    return h('table', { class: 'tally session-sheet' },
      h('caption', {}, 'The Session Sheet: The Session Codes the Officer Checks Against'),
      h('tbody', {}, [1, 2, 3, 4].map((b) => h('tr', {}, h('td', {}, `Booth ${b} unit 1`), h('td', {}, engine.sheetCodes[b])))));
  }

  function narration() {
    if (state.error) return { say: SAY.error, buttons: [button('demo-again', 'Try Again', restart, 'big')] };
    if (state.step === 'booth') {
      if (state.phase === 'closed') return { say: SAY.closed, buttons: [button('demo-to-counting', 'Go to the Counting Table', toCounting, 'big')] };
      if (state.phase === 'voting') return { say: SAY.vote };
      if (state.ballots === 0) return { say: SAY.start };
      return {
        say: SAY.voted,
        buttons: [
          button('demo-more-voters', 'Add 20 Demo Voters', moreVoters),
          button('demo-close-booth', 'Close the Booth', closeBooth, 'big'),
        ],
      };
    }
    if (state.step === 'counting') {
      if (!state.booth1In) {
        return { say: SAY.counting, sheet: true, buttons: [button('demo-handover', "Hand Booth 1's QR to the Counting Table", handover, 'big')] };
      }
      if (!state.final) return { say: SAY.declare, sheet: true };
      return { say: SAY.cheat, buttons: [button('demo-cheat', [warnIcon(), 'Secretly Reset Booth 1 and Add 10 Votes'], cheat, 'big danger-text')] };
    }
    if (state.step === 'cheat') {
      if (busy) return { say: SAY.cheat };
      return {
        say: SAY.caught,
        buttons: [
          button('demo-guide', 'See How to Run the Real Election', guide, 'big'),
          button('demo-again', 'Try Again', restart),
        ],
      };
    }
    return {
      say: SAY.guide,
      buttons: [
        button('demo-again', 'Try Again', restart),
        button('demo-finish', 'Done: Back to the Start', () => finish(onLeave), 'big'),
      ],
    };
  }

  function renderCard() {
    const n = narration();
    if (text.textContent !== n.say) text.textContent = n.say;
    setChildren(extra, n.sheet ? sessionSheet() : null);
    setChildren(actions, ...(n.buttons ?? []));
  }

  renderCard();
  await act(async () => {
    engine = await starting;
    if (!ended) await boothScreen();
  });
}
