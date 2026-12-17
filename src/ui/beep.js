// The "vote recorded" beep, like a real EVM's: one tone, the same for every vote, so it tells the officer a vote
// was saved and says nothing about who it was for. Made with Web Audio, so there is no sound file and it works offline.
//
// Phones only allow sound that starts from a tap, so readyBeep() is called during the Cast tap (before anything is
// awaited) and beep() plays once the vote is saved. Where sound is unavailable it does nothing.

const FREQUENCY = 1000; // Hz
const LENGTH = 1.2; // seconds
const VOLUME = 0.4;

let ctx = null;

export function readyBeep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ctx ??= new Ctx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {
    ctx = null;
  }
}

export function beep() {
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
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
