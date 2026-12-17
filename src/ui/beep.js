// The "vote recorded" beep, like a real EVM's: one tone, the same for every vote, so it tells the officer a vote
// was saved and says nothing about who it was for. Made with Web Audio, so there is no sound file and it works offline.
//
// Phones only allow sound that starts from a tap, so readyBeep() is called during the Cast tap (before anything is
// awaited) and beep() plays once the vote is saved. Phones put the sound to sleep when the screen goes off or the app
// is left idle ("suspended", or "interrupted" on iPhones), so every Cast tap wakes it, and beep() waits until it is
// awake before playing. Where sound is unavailable it does nothing.

const FREQUENCY = 1000; // Hz
const LENGTH = 1.2; // seconds
const VOLUME = 0.4;
const LEAD_IN = 0.05; // seconds: start just ahead, so a sound system that has only just woken does not clip it
const WAKE_WAIT_MS = 1500; // give up waiting for the sound to wake after this long, and try to play anyway

let ctx = null;
let waking = Promise.resolve();

export function readyBeep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!ctx || ctx.state === 'closed') ctx = new Ctx();
    if (ctx.state !== 'running') {
      const timeout = new Promise((ok) => setTimeout(ok, WAKE_WAIT_MS));
      waking = Promise.race([Promise.resolve(ctx.resume()).catch(() => {}), timeout]);
    }
  } catch {
    ctx = null;
  }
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
