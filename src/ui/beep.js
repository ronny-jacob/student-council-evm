// The app's two sounds, made with Web Audio, so there is no sound file and it works offline:
// - the booth's "vote recorded" beep, like a real EVM's: one tone, the same for every vote, so it tells the officer a
//   vote was saved and says nothing about who it was for;
// - the counting table's ding when a booth's result is added, a higher bell-like note that fades.
//
// Phones only allow sound that starts from a tap, so readySound() is called during the Cast tap (before anything is
// awaited) and beep() plays once the vote is saved. Every Cast tap opens the sound afresh and closes the last vote's:
// a phone's sound output can die while still reporting "running" (another app or the system took the sound, or it
// stalled after a long idle), and reusing it then stayed silent until the power button was pressed. A fresh one may
// still start asleep, so beep() waits until it is awake before playing. Where sound is unavailable it does nothing.

const FREQUENCY = 1000; // Hz
const LENGTH = 1.2; // seconds
const VOLUME = 0.4;
const LEAD_IN = 0.05; // seconds: start just ahead, so a sound system that has only just woken does not clip it
const WAKE_WAIT_MS = 1500; // give up waiting for the sound to wake after this long, and try to play anyway

let ctx = null;
let waking = Promise.resolve();

export function readySound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const last = ctx;
    ctx = new Ctx();
    closeLater(last);
    if (ctx.state !== 'running') {
      const timeout = new Promise((ok) => setTimeout(ok, WAKE_WAIT_MS));
      waking = Promise.race([Promise.resolve(ctx.resume()).catch(() => {}), timeout]);
    }
  } catch {
    ctx = null;
  }
}

// Close the last vote's sound once its beep has had time to finish (phones allow only a few open at once).
function closeLater(old) {
  if (!old) return;
  setTimeout(() => {
    try { Promise.resolve(old.close?.()).catch(() => {}); } catch { /* already gone */ }
  }, (LENGTH + LEAD_IN) * 1000 + 500);
}

export async function beep() {
  if (!ctx) return;
  await waking;
  try {
    const t = ctx.currentTime + LEAD_IN;
    const gain = ctx.createGain();
    // Short fades at each end stop the tone clicking.
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(VOLUME, t + 0.02);
    gain.gain.setValueAtTime(VOLUME, t + LENGTH - 0.05);
    gain.gain.linearRampToValueAtTime(0, t + LENGTH);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = FREQUENCY;
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + LENGTH);
  } catch {
    // No sound is better than a broken booth.
  }
}

const DING_FREQUENCY = 1568; // Hz, a high G: clearly not the booth's beep
const DING_LENGTH = 0.9; // seconds

// The counting table's ding. Readied by the Scan QR (or Add This Result) tap; on a laptop that has been tapped before,
// it can also open its own sound.
export async function ding() {
  if (!ctx) readySound();
  if (!ctx) return;
  await waking;
  try {
    const t = ctx.currentTime + LEAD_IN;
    const gain = ctx.createGain();
    // A bell: quick strike, then a fade.
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(VOLUME, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + DING_LENGTH);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = DING_FREQUENCY;
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + DING_LENGTH);
  } catch {
    // No sound is better than a broken count.
  }
}
