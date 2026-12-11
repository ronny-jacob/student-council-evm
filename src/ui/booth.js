// Booth controller: owns the in-memory UI state and routes to screen renderers.
// Ballot selections live only in `ui.ballot` and are dropped after cast or cancel.

import { BoothService, PinLockedError } from '../booth-service.js';
import { buildResult } from '../result.js';
import { hashPin } from '../crypto.js';
import { setupScreen, recoveryScreen } from './booth-screens/setup.js';
import {
  promptScreen, mockScreen, tallyScreen, sealFormScreen, idleScreen, menuScreen, confirmCloseScreen,
} from './booth-screens/officer.js';
import { ballotScreen, reviewScreen, recordedScreen } from './booth-screens/ballot.js';
import { closedScreen, integrityScreen } from './booth-screens/closed.js';

const PIN_RE = /^\d{4,6}$/;
const WRONG = 'Wrong PIN. Try again.';

const lockMessage = (err) =>
  `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((err.retryAt - Date.now()) / 1000))} s.`;

export async function mountBooth(root, store) {
  const service = await BoothService.open(store);
  const ui = { view: null, prompt: null, ballot: null, officerPin: null, flash: null };
  let renderToken = 0;
  let tallyFails = 0;
  let tallyLockedUntil = 0;

  // Read-only close-PIN check, used only for the mock tally (the service has no side-effect-free check).
  async function verifyClosePin(pin) {
    if (Date.now() < tallyLockedUntil) throw new PinLockedError(tallyLockedUntil);
    const { salt, closeHash } = service.state.pins;
    const ok = (await hashPin(pin, salt)) === closeHash;
    tallyFails = ok ? 0 : tallyFails + 1;
    if (tallyFails >= 5) { tallyLockedUntil = Date.now() + 30_000; tallyFails = 0; }
    return ok;
  }

  function go(view) {
    ui.view = view;
    ui.prompt = null;
    return render();
  }

  // Shows the PIN pad. Modes: run (service call returning truthy on success), verifyOnly, gate (no check yet).
  function askPin({ title, label, run, verifyOnly, gate, newPin, onOk, onCancel }) {
    const back = ui.view;
    const prompt = {
      title, label, message: null,
      onCancel: onCancel ?? (() => go(back)),
      onSubmit: async (pin) => {
        try {
          if (newPin && (!PIN_RE.test(pin) || pin === ui.officerPin)) {
            prompt.message = PIN_RE.test(pin) ? 'The new PIN must differ from the close PIN.' : 'The PIN must be 4 to 6 digits.';
            return render();
          }
          let result = true;
          if (verifyOnly) result = await verifyClosePin(pin);
          else if (run) result = await run(pin);
          if (!result) { prompt.message = WRONG; return render(); }
          await onOk(gate ? pin : result);
        } catch (err) {
          if (err instanceof PinLockedError) { prompt.message = lockMessage(err); return render(); }
          if (err?.message === 'integrity') return render();
          ui.flash = 'Something went wrong. Call the returning officer.';
          ui.officerPin = null;
          return go(null);
        }
      },
    };
    ui.prompt = prompt;
    return render();
  }

  const ctx = {
    service, ui, go, askPin,
    unlockFlow: () => askPin({
      title: 'Officer', label: 'Unlock PIN', run: (pin) => service.unlock(pin),
      onOk: () => { ui.ballot = { step: 0, selections: {}, fromReview: false }; return go({ name: 'ballot' }); },
    }),
    cancelFlow: () => askPin({
      title: 'Cancel this ballot', label: 'Unlock PIN', run: (pin) => service.cancelBallot(pin),
      onOk: () => { ui.ballot = null; return go(null); },
    }),
    async castBallot() {
      const selections = { ...ui.ballot.selections };
      try {
        await service.cast(selections);
        ui.ballot = null;
        await go({ name: 'recorded' });
        setTimeout(() => { if (ui.view?.name === 'recorded') go(null); }, 3000);
      } catch {
        ui.ballot = null;
        ui.flash = 'Your vote could not be recorded. Call the officer.';
        await go(null);
      }
    },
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
    if (phase === 'sealed' && ui.officerPin) {
      if (v?.name === 'menu') return menuScreen(ctx);
      if (v?.name === 'confirm-close') return confirmCloseScreen(ctx);
    }
    return homeScreen();
  }

  async function render() {
    const token = ++renderToken;
    let el;
    if (service.integrityError) el = integrityScreen();
    else if (ui.prompt) el = promptScreen(ctx);
    else el = await viewScreen();
    if (token === renderToken) root.replaceChildren(el);
  }

  await render();
}
