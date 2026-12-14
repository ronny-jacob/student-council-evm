// Booth service: persistence, PIN control, one ballot per unlock.
// The PIN lockout is persisted as { fails, locked } under 'pin-guard' so a reload cannot
// clear it. No time is ever stored: a lock found on open is re-armed for 30 s from load.

import { hashPin, randomCode, randomSalt } from './crypto.js';
import { configId } from './config.js';
import {
  BallotError,
  applyBallot,
  closePoll,
  emptyCounts,
  isConsistent,
  resetMock,
  seal,
} from './booth-logic.js';

const KEY = 'booth';
const GUARD = 'pin-guard';
const ROLE = 'role';
const PIN_RE = /^\d{4,6}$/;
const MAX_FAILS = 5;
const LOCK_MS = 30_000;

export class PinLockedError extends Error {
  constructor(retryAt) {
    super('Too many wrong PIN entries. Try again later.');
    this.name = 'PinLockedError';
    this.retryAt = retryAt;
  }
}

function normalizeRecovery(input) {
  const s = String(input ?? '').toUpperCase().trim();
  if (/^[A-Z0-9]{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4)}`;
  return s;
}

export class BoothService {
  #store;
  #now;
  #fails = 0;
  #lockedUntil = 0;
  #chain = Promise.resolve();

  // For messages only: how many wrong PINs are left before the 30 s lock, and when a lock ends.
  get triesLeft() {
    return MAX_FAILS - this.#fails;
  }

  get lockedUntil() {
    return this.#lockedUntil > this.#now() ? this.#lockedUntil : 0;
  }

  constructor(store, now) {
    this.#store = store;
    this.#now = now;
    this.state = null;
    this.ballotOpen = false;
    this.integrityError = false;
  }

  static async open(store, { now = () => Date.now() } = {}) {
    const svc = new BoothService(store, now);
    svc.state = (await store.get(KEY)) ?? null;
    const guard = await store.get(GUARD);
    if (guard?.locked || (guard?.fails ?? 0) >= MAX_FAILS) {
      svc.#lockedUntil = now() + LOCK_MS;
    } else if (Number.isInteger(guard?.fails) && guard.fails > 0) {
      svc.#fails = guard.fails;
    }
    svc.#refreshIntegrity();
    return svc;
  }

  #saveGuard() {
    return this.#store.put(GUARD, { fails: this.#fails, locked: this.#lockedUntil > 0 });
  }

  #refreshIntegrity() {
    this.integrityError = this.state ? !isConsistent(this.state) : false;
  }

  async #checkLock() {
    if (this.#lockedUntil) {
      const t = this.#now();
      if (t < this.#lockedUntil) throw new PinLockedError(this.#lockedUntil);
      this.#lockedUntil = 0;
      this.#fails = 0;
      await this.#saveGuard();
    }
  }

  async #recordResult(ok) {
    if (ok) {
      this.#fails = 0;
      await this.#saveGuard();
      return;
    }
    // The attempt was already saved as a failure before hashing; only the lock is new.
    if (this.#fails >= MAX_FAILS) {
      this.#lockedUntil = this.#now() + LOCK_MS;
      this.#fails = 0;
      await this.#saveGuard();
    }
  }

  // All PIN-taking methods run one at a time so the lock check, hash, compare and
  // counter update are atomic with respect to each other.
  #serial(fn) {
    const run = this.#chain.then(fn, fn);
    this.#chain = run.catch(() => {});
    return run;
  }

  async #check(pin, which) {
    await this.#checkLock();
    // Count the attempt as a failure before checking, so a reload mid-check cannot skip it.
    this.#fails += 1;
    await this.#saveGuard();
    const { salt, unlockHash, closeHash, recoveryHash } = this.state.pins;
    const raw = String(pin ?? '');
    let ok;
    if (which === 'unlock') {
      ok = (await hashPin(raw, salt)) === unlockHash;
    } else {
      const [hp, hr] = await Promise.all([hashPin(raw, salt), hashPin(normalizeRecovery(raw), salt)]);
      ok = hp === closeHash || hr === recoveryHash;
    }
    await this.#recordResult(ok);
    return ok;
  }

  async setup(config, { unlockPin, closePin }) {
    if (this.state !== null) throw new Error('already-set-up');
    if (!PIN_RE.test(unlockPin ?? '') || !PIN_RE.test(closePin ?? '') || unlockPin === closePin) {
      throw new Error('bad-pins');
    }
    const salt = randomSalt();
    const recoveryCode = randomCode([4, 4]);
    const [id, unlockHash, closeHash, recoveryHash] = await Promise.all([
      configId(config),
      hashPin(unlockPin, salt),
      hashPin(closePin, salt),
      hashPin(recoveryCode, salt),
    ]);
    const fresh = {
      phase: 'mock',
      config,
      configId: id,
      booth: null,
      unit: null,
      sessionCode: null,
      counts: emptyCounts(config),
      ballotsCast: 0,
      pins: { salt, unlockHash, closeHash, recoveryHash },
    };
    this.state = await this.#store.update(KEY, (old) => {
      if (old) throw new Error('already-set-up');
      return fresh;
    });
    this.#refreshIntegrity();
    return { recoveryCode };
  }

  unlock(pin) {
    return this.#serial(async () => {
    if (!this.state || this.state.phase === 'closed') return false;
    const ok = await this.#check(pin, 'unlock');
    if (ok) this.ballotOpen = true;
    return ok;
    });
  }

  async cast(selections) {
    if (!this.ballotOpen) throw new Error('no-ballot');
    this.ballotOpen = false; // synchronous, before any await: one ballot per unlock
    this.state = await this.#store.update(KEY, (s) => applyBallot(s, selections));
  }

  cancelBallot(unlockPin) {
    return this.#serial(async () => {
    if (!this.state) return false;
    const ok = await this.#check(unlockPin, 'unlock');
    if (ok) this.ballotOpen = false;
    return ok;
    });
  }

  resetMock(closePin) {
    return this.#serial(async () => {
    if (!this.state) return false;
    if (!(await this.#check(closePin, 'close'))) return false;
    this.state = await this.#store.update(KEY, (s) => resetMock(s));
    this.#refreshIntegrity();
    return true;
    });
  }

  seal(closePin, { booth, unit }) {
    return this.#serial(async () => {
    if (!this.state) return null;
    if (!(await this.#check(closePin, 'close'))) return null;
    const sessionCode = randomCode([3, 3]);
    this.state = await this.#store.update(KEY, (s) => seal(s, { booth, unit, sessionCode }));
    this.#refreshIntegrity();
    return sessionCode;
    });
  }

  // Side-effect-free close PIN / recovery code check; shares the mutex and lockout.
  verifyClose(closePinOrRecovery) {
    return this.#serial(async () => {
      if (!this.state) return false;
      return this.#check(closePinOrRecovery, 'close');
    });
  }

  changeUnlockPin(closePin, newPin) {
    return this.#serial(async () => {
    if (!this.state) return false;
    if (!(await this.#check(closePin, 'close'))) return false;
    if (!PIN_RE.test(newPin ?? '')) return false;
    const { salt, closeHash } = this.state.pins;
    const newHash = await hashPin(newPin, salt);
    if (newHash === closeHash) return false;
    this.state = await this.#store.update(KEY, (s) => ({
      ...s,
      pins: { ...s.pins, unlockHash: newHash },
    }));
    return true;
    });
  }

  // Returns the device to a fresh state. Allowed only before sealing (mock) or after close,
  // never while sealed. Clears the booth record, the role and the PIN guard in one transaction.
  erase(closePinOrRecovery) {
    return this.#serial(async () => {
      if (!this.state) return false;
      if (this.state.phase === 'sealed') {
        throw new BallotError('wrong-phase', 'Cannot erase the device while the booth is in "sealed" phase');
      }
      if (!(await this.#check(closePinOrRecovery, 'close'))) return false;
      const stored = await this.#store.get(KEY);
      if (stored?.phase === 'sealed') {
        throw new BallotError('wrong-phase', 'Cannot erase the device while the booth is in "sealed" phase');
      }
      await this.#store.delete(KEY, ROLE, GUARD, 'draft'); // 'draft': any Create election form left on this device
      this.state = null;
      this.ballotOpen = false;
      this.integrityError = false;
      this.#fails = 0;
      this.#lockedUntil = 0;
      return true;
    });
  }

  close(closePinOrRecovery) {
    return this.#serial(async () => {
    if (!this.state) return false;
    const ok = await this.#check(closePinOrRecovery, 'close');
    if (!ok) return false;
    this.ballotOpen = false;
    const stored = await this.#store.get(KEY);
    if (!stored || !isConsistent(stored)) {
      this.state = stored ?? this.state;
      this.integrityError = true;
      throw new Error('integrity');
    }
    this.state = await this.#store.update(KEY, (s) => {
      if (!isConsistent(s)) throw new Error('integrity');
      return closePoll(s);
    });
    this.#refreshIntegrity();
    return true;
    });
  }
}
