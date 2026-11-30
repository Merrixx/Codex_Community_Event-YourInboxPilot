import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function keyFor(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function writeJson(path, value) {
  const temp = `${path}.tmp`;
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
  renameSync(temp, path);
}

export function openStorage(directory, capUsd) {
  mkdirSync(directory, { recursive: true });
  const ledger = join(directory, 'usage.json');
  const pending = new Map();
  let state = readJson(ledger) ?? { microUsd: 0, paidCalls: 0 };
  if (!Number.isSafeInteger(state.microUsd) || state.microUsd < 0
    || !Number.isSafeInteger(state.paidCalls) || state.paidCalls < 0) {
    throw Error('The local spend ledger is invalid.');
  }
  const cap = Math.floor(capUsd * 1_000_000);

  function commit(next) {
    writeJson(ledger, next);
    state = next;
  }

  return {
    usage: () => ({ estimatedUsd: state.microUsd / 1_000_000, paidCalls: state.paidCalls, capUsd }),
    audioLocation: (input) => `${join(directory, `${keyFor(input)}.json`)}#pcm`,
    readCached: (input) => readJson(join(directory, `${keyFor(input)}.json`)),
    writeCached: (input, value) => writeJson(join(directory, `${keyFor(input)}.json`), value),
    reserve(microUsd) {
      const reserved = Math.ceil(microUsd);
      if (state.microUsd + reserved > cap) {
        throw new RequestError(429, 'Local OpenAI budget reached. Cached results remain available.');
      }
      commit({ microUsd: state.microUsd + reserved, paidCalls: state.paidCalls + 1 });
      return (actual) => {
        if (Number.isFinite(actual) && actual >= 0) {
          commit({ ...state, microUsd: state.microUsd - reserved + Math.ceil(actual) });
        }
      };
    },
    async cached(input, generate) {
      const key = keyFor(input);
      const path = join(directory, `${key}.json`);
      const existing = readJson(path);
      if (existing !== undefined) return { value: existing, cached: true };
      if (pending.has(key)) return { value: await pending.get(key), cached: true };
      const promise = Promise.resolve().then(generate).then((value) => {
        writeJson(path, value);
        return value;
      }).finally(() => pending.delete(key));
      pending.set(key, promise);
      return { value: await promise, cached: false };
    },
  };
}

export function privateStorage(ledger) {
  const values = new Map();
  const pending = new Map();
  return {
    usage: ledger.usage, reserve: ledger.reserve,
    audioLocation: (input) => `session:${keyFor(input)}`,
    readCached: (input) => values.get(keyFor(input)),
    writeCached: (input, value) => values.set(keyFor(input), value),
    async cached(input, generate) {
      const key = keyFor(input);
      if (values.has(key)) return { value: values.get(key), cached: true };
      if (pending.has(key)) return { value: await pending.get(key), cached: true };
      const promise = Promise.resolve().then(generate).then((value) => {
        values.set(key, value);
        return value;
      }).finally(() => pending.delete(key));
      pending.set(key, promise);
      return { value: await promise, cached: false };
    },
  };
}
