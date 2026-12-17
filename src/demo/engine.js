// Demo engine: drives the real BoothService and counting logic on its own database, `evm-demo`.
// It never opens the real database `evm`. Only correct PINs are ever used, so the 5-wrong-PIN
// lock can not trigger.

import { openStore, deleteStore } from '../store.js';
import { BoothService } from '../booth-service.js';
import { buildResult } from '../result.js';
import { parseConfig, configId } from '../config.js';
import { newTally, addResult, normalizeSessionCode, expectedKey } from '../counting-logic.js';
import { SAMPLE_ELECTION_TEXT, DEMO_PINS, SHEET_CODES, PREFILLED } from './sample.js';

const DB = 'evm-demo';
const CHEAT_BALLOTS = 10;

export class DemoEngine {
  #service;

  constructor(store, service, config, id) {
    this.store = store;
    this.config = config;
    this.id = id;
    this.sheetCodes = { ...SHEET_CODES };
    this.#service = service;
  }

  static async start() {
    await deleteStore(DB); // wipe anything a closed tab or reload left behind
    const store = await openStore(DB, { yieldOnVersionChange: true });
    const config = parseConfig(SAMPLE_ELECTION_TEXT);
    const service = await BoothService.open(store);
    await service.setup(config, { unlockPin: DEMO_PINS.unlock, closePin: DEMO_PINS.close });
    const sessionCode = await service.seal(DEMO_PINS.close, { booth: 1, unit: 1 });
    const engine = new DemoEngine(store, service, config, await configId(config));
    engine.sheetCodes[1] = sessionCode;
    return engine;
  }

  async #castVoters(n) {
    const posts = this.config.posts;
    for (let i = 0; i < n; i++) {
      if (!(await this.#service.unlock(DEMO_PINS.unlock))) throw new Error('demo-unlock-failed');
      const selections = {};
      for (const p of posts) selections[p.id] = p.candidates[i % p.candidates.length].id;
      await this.#service.cast(selections);
    }
  }

  // The visitor's booth screen runs its own BoothService on the same store, so the engine's cached
  // state may be stale: every action re-reads the booth from the store first.
  async #reopen() {
    this.#service = await BoothService.open(this.store);
  }

  async addVoters(n) {
    await this.#reopen();
    return this.#castVoters(n);
  }

  async closeBooth() {
    await this.#reopen();
    if (!(await this.#service.close(DEMO_PINS.close))) throw new Error('demo-close-failed');
    return buildResult(this.#service.state);
  }

  // A real, checksummed BoothResult for a prefilled booth, built by buildResult from a closed state.
  prefilledResult(booth, { ballotsCast, counts } = PREFILLED[booth]) {
    return buildResult({
      phase: 'closed', configId: this.id, booth, unit: 1, sessionCode: SHEET_CODES[booth],
      ballotsCast, counts: structuredClone(counts),
    });
  }

  async prepareCounting({ fresh }) {
    const { store, config, id } = this;
    await store.put('counting-config', SAMPLE_ELECTION_TEXT);
    const existing = await store.get('tally');
    if (fresh || !existing || existing.configId !== id) {
      let tally = newTally(config, id);
      for (const booth of [2, 3, 4]) {
        const { ballotsCast, counts } = PREFILLED[booth];
        const result = await this.prefilledResult(booth, { ballotsCast, counts });
        tally = addResult(tally, config, result, { expectedSessionCode: SHEET_CODES[booth] }).tally;
      }
      await store.put('tally', tally);
    }
    const expected = {};
    for (const booth of [1, 2, 3, 4]) {
      const code = normalizeSessionCode(this.sheetCodes[booth]);
      expected[expectedKey(booth, 1, code)] = code;
    }
    await store.put('expected-sessions', expected);
  }

  // The cheat: wipe the closed booth and start it again as booth 1 unit 1 with a new session code.
  async cheat() {
    await this.#reopen();
    if (!(await this.#service.erase(DEMO_PINS.close))) throw new Error('demo-erase-failed');
    await this.#service.setup(this.config, { unlockPin: DEMO_PINS.unlock, closePin: DEMO_PINS.close });
    if (!(await this.#service.seal(DEMO_PINS.close, { booth: 1, unit: 1 }))) throw new Error('demo-seal-failed');
    await this.#castVoters(CHEAT_BALLOTS);
    return this.closeBooth();
  }

  async leave() {
    this.store.close();
    await deleteStore(DB);
  }
}
