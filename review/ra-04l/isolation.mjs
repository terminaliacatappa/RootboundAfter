// RA-04L playtest persistence isolation.
// Maps the approved runtime save key and writer lock onto dedicated playtest
// names. Never reads, writes, migrates or patches the real player camp save.
// Never patches global localStorage.

import { SAVE_KEY, WRITER_LOCK } from '../ra-03f/storage.mjs';

export const PLAYTEST_SAVE_KEY = 'rootboundAfter.playtest.serapong.v1';
export const PLAYTEST_WRITER_LOCK = 'rootboundAfter.playtest.serapong.writer';
export const REAL_PLAYER_SAVE_KEY = SAVE_KEY;
export const REAL_PLAYER_WRITER_LOCK = WRITER_LOCK;
export const PLAYTEST_STARTING_FOCUS = 1;

function requireBackend(backend) {
  if (!backend || typeof backend.getItem !== 'function' || typeof backend.setItem !== 'function') {
    throw new TypeError('playtest storage backend is required');
  }
  return backend;
}

/**
 * Injected storage for the approved runtime. The runtime still asks for
 * SAVE_KEY; this wrapper stores that payload under PLAYTEST_SAVE_KEY only.
 */
export function createPlaytestStorage(backend, {
  playtestKey = PLAYTEST_SAVE_KEY,
} = {}) {
  const store = requireBackend(backend);
  const reads = [];
  const writes = [];
  const api = {
    reads,
    writes,
    playtestKey,
    getItem(key) {
      reads.push(key);
      if (key !== SAVE_KEY) return null;
      return store.getItem(playtestKey);
    },
    setItem(key, value) {
      writes.push(key);
      if (key !== SAVE_KEY) {
        throw new Error('playtest storage refuses writes outside the mapped runtime key');
      }
      store.setItem(playtestKey, String(value));
    },
  };
  return api;
}

export function peekPlaytestSave(backend, playtestKey = PLAYTEST_SAVE_KEY) {
  const store = requireBackend(backend);
  return store.getItem(playtestKey);
}

/**
 * Injected locks for the approved store. The store still requests WRITER_LOCK;
 * this wrapper holds PLAYTEST_WRITER_LOCK instead, and remaps query results so
 * conflict detection continues to work.
 */
export function createPlaytestLocks(locks, {
  playtestLock = PLAYTEST_WRITER_LOCK,
} = {}) {
  if (!locks || typeof locks.request !== 'function') return locks ?? null;
  return {
    playtestLock,
    async request(name, options, callback) {
      const mapped = name === WRITER_LOCK ? playtestLock : name;
      return locks.request(mapped, options, callback);
    },
    async query() {
      if (typeof locks.query !== 'function') {
        return { held: [], pending: [] };
      }
      const snapshot = await locks.query();
      const remap = (entry) => {
        if (!entry || typeof entry !== 'object') return entry;
        if (entry.name !== playtestLock) return entry;
        return { ...entry, name: WRITER_LOCK };
      };
      return {
        ...snapshot,
        held: Array.isArray(snapshot?.held) ? snapshot.held.map(remap) : [],
        pending: Array.isArray(snapshot?.pending) ? snapshot.pending.map(remap) : [],
      };
    },
  };
}

export function browserStorageBackend(target = globalThis) {
  try {
    const storage = target?.localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return {
        getItem() {
          const error = new Error('storage-unavailable');
          error.name = 'SecurityError';
          throw error;
        },
        setItem() {
          const error = new Error('storage-unavailable');
          error.name = 'SecurityError';
          throw error;
        },
      };
    }
    return storage;
  } catch (error) {
    return {
      getItem() { throw error; },
      setItem() { throw error; },
    };
  }
}

export function browserLocksBackend(target = globalThis) {
  try {
    const locks = target?.navigator?.locks;
    if (!locks || typeof locks.request !== 'function') return null;
    return locks;
  } catch {
    return null;
  }
}
