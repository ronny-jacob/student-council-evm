import { sha256Hex, canonicalJson } from './crypto.js';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';

function checkKeys(obj, allowed, where) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw new ConfigError(`${where}: unknown field "${key}" (allowed: ${allowed.join(', ')})`);
    }
  }
}

function parseCandidate(c, postId, index) {
  const where = `Post "${postId}", candidate #${index + 1}`;
  if (!isObject(c)) throw new ConfigError(`${where}: must be an object`);
  checkKeys(c, ['id', 'name', 'photo'], where);
  if (!isText(c.id)) throw new ConfigError(`${where}: "id" is required`);
  if (!isText(c.name)) throw new ConfigError(`${where}: "name" is required`);
  if (c.photo !== undefined && !(typeof c.photo === 'string' && c.photo.startsWith('data:image/'))) {
    throw new ConfigError(`${where}: "photo" must be an embedded image starting with "data:image/"`);
  }
}

function parsePost(p, index) {
  if (!isObject(p)) throw new ConfigError(`Post #${index + 1}: must be an object`);
  checkKeys(p, ['id', 'title', 'candidates'], `Post #${index + 1}`);
  if (!isText(p.id)) throw new ConfigError(`Post #${index + 1}: "id" is required`);
  const where = `Post "${p.id}"`;
  if (!isText(p.title)) throw new ConfigError(`${where}: "title" is required`);
  if (!Array.isArray(p.candidates) || p.candidates.length < 1) {
    throw new ConfigError(`${where}: needs at least one candidate`);
  }
  const seen = new Set();
  p.candidates.forEach((c, i) => {
    parseCandidate(c, p.id, i);
    if (seen.has(c.id)) throw new ConfigError(`${where}: candidate id "${c.id}" is used twice`);
    seen.add(c.id);
  });
}

export function parseConfig(text) {
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    throw new ConfigError('The election file is not valid JSON');
  }
  if (!isObject(config)) throw new ConfigError('The election file must contain a JSON object');
  checkKeys(config, ['electionName', 'booths', 'posts'], 'Election file');
  if (!isText(config.electionName)) throw new ConfigError('"electionName" is required');
  if (!Number.isInteger(config.booths) || config.booths < 1 || config.booths > 20) {
    throw new ConfigError('"booths" must be a whole number from 1 to 20');
  }
  if (!Array.isArray(config.posts) || config.posts.length < 1) {
    throw new ConfigError('"posts" must list at least one post');
  }
  const seen = new Set();
  config.posts.forEach((p, i) => {
    parsePost(p, i);
    if (seen.has(p.id)) throw new ConfigError(`Post id "${p.id}" is used twice`);
    seen.add(p.id);
  });
  return config;
}

export async function configId(config) {
  return (await sha256Hex(canonicalJson(config))).slice(0, 6).toUpperCase();
}
