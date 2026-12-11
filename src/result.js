import { sha256Hex, canonicalJson } from './crypto.js';

const PREFIX = 'EVM1:';

export class ResultError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ResultError';
    this.code = code;
  }
}

export async function computeChecksum(resultWithoutChecksum) {
  return (await sha256Hex(canonicalJson(resultWithoutChecksum))).slice(0, 10).toUpperCase();
}

export async function buildResult(state) {
  if (state.phase !== 'closed') {
    throw new ResultError('not-closed', 'The poll must be closed before a result can be produced');
  }
  const body = {
    v: 1,
    configId: state.configId,
    booth: state.booth,
    unit: state.unit,
    sessionCode: state.sessionCode,
    ballotsCast: state.ballotsCast,
    counts: structuredClone(state.counts),
  };
  return { ...body, checksum: await computeChecksum(body) };
}

export function encodeResult(result) {
  return PREFIX + canonicalJson(result);
}

const isInt = (n, min) => Number.isInteger(n) && n >= min;
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

const FIELDS = ['v', 'configId', 'booth', 'unit', 'sessionCode', 'ballotsCast', 'counts', 'checksum'];
const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
const safeKeys = (o) => Object.keys(o).every((k) => !BAD_KEYS.includes(k));

function validShape(r) {
  if (!isObj(r) || r.v !== 1) return false;
  const keys = Object.keys(r);
  if (keys.length !== FIELDS.length || !FIELDS.every((k) => keys.includes(k))) return false;
  if (typeof r.configId !== 'string' || typeof r.sessionCode !== 'string' || typeof r.checksum !== 'string') return false;
  if (!isInt(r.booth, 1) || !isInt(r.unit, 1) || !isInt(r.ballotsCast, 0)) return false;
  if (!isObj(r.counts)) return false;
  if (!safeKeys(r.counts)) return false;
  return Object.values(r.counts).every((post) => isObj(post) && safeKeys(post) && Object.values(post).every((n) => isInt(n, 0)));
}

export async function verifyResult(result) {
  const { checksum, ...rest } = result;
  return checksum === (await computeChecksum(rest));
}

export async function decodeResult(text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) {
    throw new ResultError('format', 'Not an EVM result code');
  }
  let result;
  try {
    result = JSON.parse(text.slice(PREFIX.length));
  } catch {
    throw new ResultError('format', 'Result code is not valid');
  }
  if (!validShape(result)) throw new ResultError('format', 'Result code has missing or invalid fields');
  if (!(await verifyResult(result))) throw new ResultError('checksum', 'Result checksum does not match');
  return result;
}
