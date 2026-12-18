// Booth controller: owns the in-memory UI state and routes to screen renderers.
// Ballot selections live only in `ui.ballot` and are dropped after cast or cancel.

import { setChildren } from './dom.js';
import { showSnack, clearSnack } from './snackbar.js';
import { readySound, beep } from './beep.js';
import { BoothService, PinLockedError } from '../booth-service.js';
import { BallotError } from '../booth-logic.js';
import { buildResult } from '../result.js';
import { setupScreen, recoveryScreen } from './booth-screens/setup.js';
import {
  promptScreen, mockScreen, tallyScreen, sealFormScreen, idleScreen, menuScreen, confirmCloseScreen, eraseScreen,
} from './booth-screens/officer.js';
import { ballotScreen, reviewScreen, recordedScreen } from './booth-screens/ballot.js';
import { closedScreen, integrityScreen, storedNumbersScreen } from './booth-screens/closed.js';

const PIN_RE = /^\d{4,6}$/;
const WRONG = 'Wrong PIN. Try again.';
// Officer screens return to the home screen (and forget the close PIN) after this long without input.
export const OFFICER_TIMEOUT_MS = 60_000;
const OFFICER_VIEWS = new Set(['menu', 'confirm-close', 'seal-form', 'tally', 'erase', 'stored-numbers']);

const lockMessage = (err) =>
  `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((err.retryAt - Date.now()) / 1000))} s.`;

// `demo` (optional, the demo only): { unlockPin, closePin, onChange(phase, ballotsCast) }. Unlock-PIN prompts and the
// Officer Menu's close-PIN prompt open with the PIN filled in, the menu leaves out Change Unlock PIN, and onChange follows every render. phase is 'voting' while a ballot is open, else the booth's phase
// ('setup' before set-up). Returns { unmount } which stops timers and listeners without calling onLeave.
export async function mountBooth(root, store, { onLeave = () => {}, demo = null } = {}) {
  const service = await BoothService.open(store);
  // Says at once when the keypad has just locked, and warns before it does.
  const wrongMessage = () => {
    if (service.lockedUntil) return lockMessage({ retryAt: service.lockedUntil });
    const left = service.triesLeft;
    return left <= 2 ? `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left before a 30-second wait.` : WRONG;
  };
  const ui = { view: null, prompt: null, ballot: null, officerPin: null, flash: null, snack: null };
  clearSnack();
  let renderToken = 0;
  let left = false;
  let recordedTimer = null;

  // --- officer inactivity timeout (I3) ---
  let officerTimer = null;
  const officerActive = () =>
    Boolean(ui.officerPin) || OFFICER_VIEWS.has(ui.view?.name) || (ui.prompt !== null && OFFICER_VIEWS.has(ui.prompt.backName));
  function expireOfficer() {
    clearTimeout(officerTimer);
    officerTimer = null;
    if (left || !officerActive()) return;
    ui.officerPin = null;
    ui.prompt = null;
    go(null);
  }
  function armOfficerTimer() {
    clearTimeout(officerTimer);
    officerTimer = officerActive() ? setTimeout(expireOfficer, OFFICER_TIMEOUT_MS) : null;
  }
  const onActivity = () => { if (officerTimer) armOfficerTimer(); };
  const onVisibility = () => { if (document.visibilityState === 'hidden') expireOfficer(); };
  for (const ev of ['pointerdown', 'keydown', 'input']) root.addEventListener(ev, onActivity, true);
  document.addEventListener('visibilitychange', onVisibility);

  function unmount() {
    left = true;
    clearSnack();
    clearTimeout(officerTimer);
    clearTimeout(recordedTimer);
    if (ui.prompt?.countdown) clearInterval(ui.prompt.countdown);
    for (const ev of ['pointerdown', 'keydown', 'input']) root.removeEventListener(ev, onActivity, true);
    document.removeEventListener('visibilitychange', onVisibility);
  }

  function leave() {
    unmount();
    onLeave();
  }

  function go(view) {
    ui.view = view;
    ui.prompt = null;
    return render();
  }

  // While the keypad is locked, the message counts down every second, then says it can be used again.
  function startLockCountdown(prompt) {
    if (prompt.countdown) return;
    prompt.countdown = setInterval(() => {
      if (left || ui.prompt !== prompt) { clearInterval(prompt.countdown); return; }
      const until = service.lockedUntil;
      prompt.message = until ? lockMessage({ retryAt: until }) : 'You can try again now.';
      if (!until) { clearInterval(prompt.countdown); prompt.countdown = null; }
      // Only the message changes: re-rendering would wipe digits being typed and reset the officer timer.
      const el = root.querySelector('[data-testid="pin-error"]');
      if (el) {
        el.textContent = prompt.message;
        el.classList.toggle('lock-msg', Boolean(until));
      }
      root.querySelector('.pin-pad')?.classList.toggle('locked', Boolean(until));
    }, 1000);
  }

  // Shows the PIN pad. Modes: run (service call returning truthy on success), verifyOnly (service.verifyClose), gate (no check yet).
  function askPin({ title, label, recovery, run, verifyOnly, gate, newPin, onOk, onCancel, onIntegrityScreen = false, initial, note }) {
    const back = ui.view;
    const prompt = {
      title, label, recovery, message: null, backName: back?.name ?? null, onIntegrityScreen, initial, note,
      onCancel: onCancel ?? (() => go(back)),
      onSubmit: async (pin) => {
        try {
          if (newPin && (!PIN_RE.test(pin) || pin === ui.officerPin)) {
            prompt.message = PIN_RE.test(pin) ? 'The new PIN must differ from the close PIN.' : 'The PIN must be 4 to 6 digits.';
            return render();
          }
          let result = true;
          if (verifyOnly) result = await service.verifyClose(pin);
          else if (run) result = await run(pin);
          if (!result) {
            prompt.message = wrongMessage();
            if (service.lockedUntil) startLockCountdown(prompt);
            return render();
          }
          await onOk(gate ? pin : result);
        } catch (err) {
          if (err instanceof PinLockedError) { prompt.message = lockMessage(err); startLockCountdown(prompt); return render(); }
          if (err?.message === 'integrity') { ui.prompt = null; return render(); }
          ui.flash = 'Something went wrong. Call the returning officer.';
          ui.officerPin = null;
          return go(null);
        }
      },
    };
    ui.prompt = prompt;
    return render();
  }

  // In the demo the officer's unlock PIN is filled in; the visitor only taps OK.
  const demoPin = demo ? { initial: demo.unlockPin, note: "Demo: the officer's PIN is filled in. Tap OK." } : {};
  const demoClosePin = demo ? { initial: demo.closePin, note: "Demo: the officer's close PIN is filled in. Tap OK." } : {};

  const ctx = {
    service, ui, go, askPin,
    demo: Boolean(demo),
    menuFlow: () => askPin({
      ...demoClosePin, title: 'Officer Menu', label: 'Close PIN', recovery: true, verifyOnly: true, gate: true,
      onOk: (pin) => { ui.officerPin = pin; return go({ name: 'menu' }); },
    }),
    unlockFlow: () => askPin({
      ...demoPin, title: 'Officer', label: 'Unlock PIN', run: (pin) => service.unlock(pin),
      onOk: () => { ui.ballot = { step: 0, selections: {}, fromReview: false }; return go({ name: 'ballot' }); },
    }),
    cancelFlow: () => askPin({
      ...demoPin, title: 'Cancel This Ballot', label: 'Unlock PIN', run: (pin) => service.cancelBallot(pin),
      onOk: () => { ui.ballot = null; return go(null); },
    }),
    async castBallot() {
      const selections = { ...ui.ballot.selections };
      readySound(); // still inside the Cast tap, which phones need before they allow sound
      try {
        await service.cast(selections);
        beep(); // only once the vote is saved
        ui.ballot = null;
        await go({ name: 'recorded' });
        clearTimeout(recordedTimer);
        recordedTimer = setTimeout(() => { if (ui.view?.name === 'recorded') go(null); }, 3000);
      } catch {
        ui.ballot = null;
        ui.flash = 'Your vote could not be recorded. Call the officer.';
        await go(null);
      }
    },
    eraseFlow: () => askPin({
      title: 'Erase This Device', label: 'Close PIN', recovery: true, verifyOnly: true, gate: true,
      onOk: (pin) => { ui.officerPin = pin; return go({ name: 'erase' }); },
    }),
    async doErase() {
      const pin = ui.officerPin;
      ui.officerPin = null;
      try {
        if (await service.erase(pin)) return leave();
        ui.flash = 'Wrong close PIN. Nothing was erased.';
      } catch (err) {
        if (err instanceof PinLockedError) ui.flash = lockMessage(err);
        else if (err instanceof BallotError) ui.flash = 'A sealed booth cannot be erased. Close the poll first.';
        else ui.flash = 'Something went wrong. Call the returning officer.';
      }
      return go(null);
    },
    async changeRole() {
      await store.delete('role');
      leave();
    },
    storedNumbersFlow: () => askPin({
      title: 'Show Stored Numbers', label: 'Close PIN', recovery: true, verifyOnly: true, onIntegrityScreen: true,
      onOk: () => go({ name: 'stored-numbers' }),
    }),
    async doClose() {
      const pin = ui.officerPin;
      ui.officerPin = null;
      try {
        if (!(await service.close(pin))) ui.flash = 'Wrong close PIN. The poll is still open.';
      } catch (err) {
        if (err instanceof PinLockedError) ui.flash = lockMessage(err);
        else if (err?.message !== 'integrity') ui.flash = 'Something went wrong. Call the returning officer.';
      }
      return go(null);
    },
  };

  async function homeScreen() {
    const state = service.state;
    if (!state) return setupScreen(ctx);
    if (state.phase === 'mock') return mockScreen(ctx);
    if (state.phase === 'sealed') return idleScreen(ctx);
    return closedScreen(ctx, await buildResult(state));
  }

  async function viewScreen() {
    const v = ui.view;
    if (v?.name === 'recovery') return recoveryScreen(ctx, v.code);
    if (v?.name === 'recorded') return recordedScreen();
    if (v?.name === 'ballot' && ui.ballot && service.ballotOpen) return ballotScreen(ctx);
    if (v?.name === 'review' && ui.ballot && service.ballotOpen) return reviewScreen(ctx);
    const phase = service.state?.phase;
    if (v?.name === 'tally' && phase === 'mock') return tallyScreen(ctx);
    if (v?.name === 'seal-form' && phase === 'mock') return sealFormScreen(ctx);
    if (v?.name === 'erase' && ui.officerPin && (phase === 'mock' || phase === 'closed')) return eraseScreen(ctx);
    if (phase === 'sealed' && ui.officerPin) {
      if (v?.name === 'menu') return menuScreen(ctx);
      if (v?.name === 'confirm-close') return confirmCloseScreen(ctx);
    }
    return homeScreen();
  }

  async function render() {
    if (left) return;
    const token = ++renderToken;
    let el;
    if (service.integrityError) {
      // Only the officer's "show stored numbers" PIN prompt may appear over the integrity screen.
      if (ui.prompt?.onIntegrityScreen) el = promptScreen(ctx);
      else if (ui.view?.name === 'stored-numbers') el = storedNumbersScreen(ctx);
      else el = integrityScreen(ctx);
    } else if (ui.prompt) el = promptScreen(ctx);
    else el = await viewScreen();
    if (token === renderToken && !left) {
      setChildren(root, el);
      clearSnack(); // a message belongs to the screen it was shown on
      if (ui.snack) { showSnack(ui.snack); ui.snack = null; }
      armOfficerTimer();
      demo?.onChange?.(service.ballotOpen ? 'voting' : service.state?.phase ?? 'setup', service.state?.ballotsCast ?? 0);
    }
  }

  await render();
  return { unmount };
}
