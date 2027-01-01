// Rootbound After - RA-03F save storage adapter.
// Dependency-injected localStorage + Web Locks wrapper. Never migrates, repairs
// or overwrites a save during read. Never writes a diagnostic quarantine key.
// Does not register browser event listeners.

import { validateCheckpoint } from '../ra-03d/checkpoint.mjs';

export const SAVE_KEY = 'rootboundAfter.camp.v1';
export const WRITER_LOCK = 'rootboundAfter.writer';

const READ_STATUSES = Object.freeze([
  'missing',
  'ok',
  'legacy',
  'malformed',
  'invalid',
  'future',
  'inaccessible',
  'conflict',
]);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function clone(value) {
  return structuredClone(value);
}

function errorName(error) {
  return error && typeof error === 'object' && typeof error.name === 'string' ? error.name : '';
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortValue(value[key]);
    return out;
  }
  return value;
}

export function canonicalSave(value) {
  return JSON.stringify(sortValue(value));
}

export function savesEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  try {
    return canonicalSave(a) === canonicalSave(b);
  } catch {
    return false;
  }
}

export function revisionOf(save) {
  if (!isPlainObject(save) || !Object.prototype.hasOwnProperty.call(save, 'rev') || save.rev === undefined) {
    return 0;
  }
  return save.rev;
}

// Prototype load() accepts a save when units.hero, party, wallet and homes exist.
export function isCampStructure(save) {
  return isPlainObject(save)
    && isPlainObject(save.units)
    && !!save.units.hero
    && Array.isArray(save.party)
    && !!save.wallet
    && !!save.homes;
}

function futureCheckpoint(save) {
  const version = save?.run?.checkpoint?.version;
  return typeof version === 'number' && version > 1;
}

function classifyParsed(save) {
  if (!isPlainObject(save)) {
    return { status: 'invalid', save: null, rev: null, reason: 'save-not-object' };
  }
  if (futureCheckpoint(save)) {
    return {
      status: 'future',
      save,
      rev: isCount(revisionOf(save)) ? revisionOf(save) : null,
      reason: 'checkpoint-version-unsupported',
    };
  }
  if (!isCampStructure(save)) {
    return { status: 'invalid', save: null, rev: null, reason: 'camp-structure-invalid' };
  }
  if (Object.prototype.hasOwnProperty.call(save, 'rev') && save.rev !== undefined && !isCount(save.rev)) {
    return { status: 'invalid', save: null, rev: null, reason: 'rev-invalid' };
  }
  const legacy = !Object.prototype.hasOwnProperty.call(save, 'rev') || save.rev === undefined;
  return {
    status: legacy ? 'legacy' : 'ok',
    save,
    rev: revisionOf(save),
    reason: null,
  };
}

function readResult(fields) {
  return {
    status: fields.status,
    save: fields.save ?? null,
    rev: fields.rev ?? null,
    reason: fields.reason ?? null,
    raw: fields.raw ?? null,
    conflict: fields.conflict === true,
    writer: fields.writer ?? null,
  };
}

/**
 * @param {object} options
 * @param {{ getItem(key: string): string|null, setItem(key: string, value: string): void }} options.storage
 * @param {{ request(name: string, options: object, callback: Function): Promise<any>, query?: Function }|null} [options.locks]
 * @param {string} options.instanceId
 */
export function createSaveStore({ storage, locks, instanceId } = {}) {
  if (!isNonBlankString(instanceId)) {
    throw new TypeError('instanceId is required');
  }

  const locksSupported = !!(locks && typeof locks.request === 'function');
  let writer = locksSupported ? 'none' : 'unsupported';
  let sessionId = 0;
  let holding = false;
  let releaseHold = null;
  let halted = false;
  let lastRead = null;
  let outstanding = 0;
  let lockTask = null;

  function statusSnapshot() {
    return {
      key: SAVE_KEY,
      lock: WRITER_LOCK,
      instanceId,
      writer,
      sessionId,
      locksSupported,
      holding,
      halted,
      outstanding,
      lastRead: lastRead ? { status: lastRead.status, rev: lastRead.rev, reason: lastRead.reason } : null,
      canWrite: holding && writer === 'owned' && !halted,
    };
  }

  function readRaw() {
    if (!storage || typeof storage.getItem !== 'function') {
      return readResult({ status: 'inaccessible', reason: 'storage-unavailable', writer });
    }
    let raw;
    try {
      raw = storage.getItem(SAVE_KEY);
    } catch (error) {
      const name = errorName(error);
      const reason = name === 'SecurityError' ? 'security-error' : 'get-item-threw';
      return readResult({ status: 'inaccessible', reason, writer });
    }
    if (raw === null || raw === undefined) {
      return readResult({ status: 'missing', save: null, rev: 0, reason: null, raw: null, writer });
    }
    if (typeof raw !== 'string') {
      return readResult({ status: 'malformed', reason: 'raw-not-string', raw: null, writer });
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return readResult({ status: 'malformed', reason: 'malformed-json', raw, writer });
    }
    const classified = classifyParsed(parsed);
    return readResult({ ...classified, raw, writer });
  }

  function read() {
    const result = readRaw();
    lastRead = result;
    return {
      ...result,
      save: result.save == null ? null : clone(result.save),
    };
  }

  function invalidateSession() {
    sessionId += 1;
    holding = false;
    writer = locksSupported ? 'released' : 'unsupported';
    const release = releaseHold;
    releaseHold = null;
    if (typeof release === 'function') release();
  }

  async function otherWriterHolds() {
    if (!locksSupported || typeof locks.query !== 'function') return false;
    try {
      const snapshot = await locks.query();
      const held = Array.isArray(snapshot?.held) ? snapshot.held : [];
      return held.some((entry) => entry && entry.name === WRITER_LOCK && entry.clientId !== instanceId);
    } catch {
      return false;
    }
  }

  async function acquireWriter() {
    if (!locksSupported) {
      writer = 'unsupported';
      holding = false;
      return { status: 'unsupported', reason: 'web-locks-unavailable', sessionId, read: read() };
    }
    if (holding && writer === 'owned') {
      return { status: 'acquired', reason: null, sessionId, read: read(), already: true };
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };

      let request;
      try {
        request = locks.request(
          WRITER_LOCK,
          { mode: 'exclusive', ifAvailable: true },
          async (lock) => {
            if (!lock) {
              writer = 'readonly';
              holding = false;
              finish({ status: 'busy', reason: 'writer-conflict', sessionId, read: read() });
              return;
            }
            sessionId += 1;
            holding = true;
            writer = 'owned';
            const snapshot = read();
            finish({ status: 'acquired', reason: null, sessionId, read: snapshot });
            await new Promise((release) => {
              releaseHold = release;
            });
          },
        );
      } catch (error) {
        writer = 'readonly';
        holding = false;
        finish({
          status: 'failed',
          reason: 'writer-acquisition-failure',
          sessionId,
          error: errorName(error) || 'lock-request-threw',
          read: read(),
        });
        return;
      }

      lockTask = Promise.resolve(request).catch((error) => {
        if (!holding) writer = 'readonly';
        finish({
          status: 'failed',
          reason: 'writer-acquisition-failure',
          sessionId,
          error: errorName(error) || 'lock-request-rejected',
          read: read(),
        });
      }).finally(() => {
        if (holding && writer === 'owned') {
          holding = false;
          writer = 'released';
        }
      });
    });
  }

  async function releaseWriter() {
    const previous = sessionId;
    invalidateSession();
    if (lockTask) {
      try {
        await lockTask;
      } catch {
        // Lock request already reported acquisition failure.
      }
      lockTask = null;
    }
    return { status: 'released', reason: null, previousSessionId: previous, sessionId };
  }

  function expectedFrom(expected) {
    if (expected == null) return null;
    if (expected.status === 'missing' || expected.missing === true) {
      return { missing: true, rev: 0, save: null };
    }
    if (isPlainObject(expected) && (expected.save !== undefined || expected.rev !== undefined || expected.status)) {
      const save = expected.save === undefined ? null : expected.save;
      return {
        missing: expected.status === 'missing' || save == null && expected.missing === true,
        rev: expected.rev == null ? (save == null ? 0 : revisionOf(save)) : expected.rev,
        save,
      };
    }
    if (isPlainObject(expected)) {
      return { missing: false, rev: revisionOf(expected), save: expected };
    }
    return null;
  }

  function validateProposed(proposedSave) {
    if (!isPlainObject(proposedSave)) return 'proposed-not-object';
    if (futureCheckpoint(proposedSave)) return 'checkpoint-version-unsupported';
    if (!isCampStructure(proposedSave)) return 'camp-structure-invalid';
    if (Object.prototype.hasOwnProperty.call(proposedSave, 'rev') && proposedSave.rev !== undefined && !isCount(proposedSave.rev)) {
      return 'rev-invalid';
    }
    const checked = validateCheckpoint(proposedSave);
    if (checked.mode === 'future') return 'checkpoint-version-unsupported';
    return null;
  }

  function commitFailure(kind, reason, extra = {}) {
    return {
      status: kind,
      reason,
      save: extra.save ?? null,
      rev: extra.rev ?? null,
      uncertain: kind === 'uncertain',
      confirmedFailure: kind === 'failed',
      ...extra,
    };
  }

  async function commit(expected, proposedSave) {
    const sessionAtStart = sessionId;
    outstanding += 1;
    try {
      if (halted) {
        return commitFailure('halted', 'reload-required');
      }
      if (!holding || writer !== 'owned') {
        const conflict = await otherWriterHolds();
        return commitFailure('rejected', conflict || writer === 'readonly' ? 'writer-conflict' : 'writer-not-owned');
      }
      if (sessionAtStart !== sessionId || !holding) {
        return commitFailure('rejected', 'session-invalid');
      }

      const current = readRaw();
      lastRead = current;
      if (current.status === 'inaccessible') {
        return commitFailure('failed', current.reason ?? 'storage-unavailable');
      }
      if (current.status === 'future') {
        return commitFailure('rejected', 'future-save-protected', { save: current.save, rev: current.rev });
      }
      if (current.status === 'malformed' || current.status === 'invalid') {
        return commitFailure('rejected', current.reason ?? current.status, { save: current.save, rev: current.rev });
      }

      const want = expectedFrom(expected);
      if (!want) return commitFailure('rejected', 'expected-malformed');

      if (want.missing) {
        if (current.status !== 'missing') {
          return commitFailure('rejected', 'stale-revision', { save: current.save, rev: current.rev });
        }
      } else {
        if (current.status === 'missing') {
          return commitFailure('rejected', 'stale-revision', { save: null, rev: 0 });
        }
        if (current.rev !== want.rev) {
          return commitFailure('rejected', 'stale-revision', { save: current.save, rev: current.rev });
        }
        if (want.save != null && !savesEqual(current.save, want.save)) {
          return commitFailure('rejected', 'save-identity-mismatch', { save: current.save, rev: current.rev });
        }
      }

      const proposedError = validateProposed(proposedSave);
      if (proposedError) {
        return commitFailure('failed', proposedError === 'checkpoint-version-unsupported'
          ? 'invalid-proposed-checkpoint'
          : proposedError);
      }
      if (proposedSave?.run?.checkpoint && validateCheckpoint(proposedSave).mode === 'future') {
        return commitFailure('failed', 'invalid-proposed-checkpoint');
      }

      const currentRev = current.status === 'missing' ? 0 : current.rev;
      if (!Number.isSafeInteger(currentRev) || currentRev < 0) {
        return commitFailure('failed', 'rev-invalid');
      }
      if (currentRev >= Number.MAX_SAFE_INTEGER) {
        return commitFailure('failed', 'revision-overflow');
      }

      let next;
      try {
        next = clone(proposedSave);
      } catch {
        return commitFailure('failed', 'serialisation-failure');
      }
      next.rev = currentRev + 1;

      let serialised;
      try {
        serialised = JSON.stringify(next);
        if (typeof serialised !== 'string') {
          return commitFailure('failed', 'serialisation-failure');
        }
      } catch {
        return commitFailure('failed', 'serialisation-failure');
      }

      if (sessionAtStart !== sessionId || !holding) {
        return commitFailure('rejected', 'writer-released');
      }

      try {
        storage.setItem(SAVE_KEY, serialised);
      } catch (error) {
        const name = errorName(error);
        if (name === 'QuotaExceededError') return commitFailure('failed', 'quota-exceeded');
        if (name === 'SecurityError') return commitFailure('failed', 'security-error');
        return commitFailure('failed', 'set-item-threw');
      }

      if (sessionAtStart !== sessionId || !holding) {
        halted = true;
        return commitFailure('uncertain', 'writer-released-during-write');
      }

      let writtenRaw;
      try {
        writtenRaw = storage.getItem(SAVE_KEY);
      } catch {
        halted = true;
        return commitFailure('uncertain', 'read-back-threw');
      }

      if (typeof writtenRaw !== 'string') {
        halted = true;
        return commitFailure('uncertain', 'read-back-mismatch');
      }

      let written;
      try {
        written = JSON.parse(writtenRaw);
      } catch {
        halted = true;
        return commitFailure('uncertain', 'read-back-mismatch');
      }

      if (!savesEqual(written, next)) {
        halted = true;
        return commitFailure('uncertain', 'read-back-mismatch');
      }

      const committed = clone(written);
      lastRead = readResult({
        status: 'ok',
        save: committed,
        rev: committed.rev,
        reason: null,
        raw: writtenRaw,
        writer,
      });
      return {
        status: 'committed',
        reason: null,
        save: clone(committed),
        rev: committed.rev,
        uncertain: false,
        confirmedFailure: false,
      };
    } finally {
      outstanding -= 1;
    }
  }

  function reload() {
    const result = read();
    if (result.status !== 'inaccessible') halted = false;
    return result;
  }

  async function suspend() {
    if (holding) await releaseWriter();
    return statusSnapshot();
  }

  async function resume() {
    return acquireWriter();
  }

  async function handleVisibility(state) {
    if (state === 'hidden') return suspend();
    if (state === 'visible') return resume();
    return statusSnapshot();
  }

  async function handlePageHide() {
    return suspend();
  }

  async function handlePageShow() {
    return resume();
  }

  function getStatus() {
    return statusSnapshot();
  }

  return {
    acquireWriter,
    releaseWriter,
    read,
    commit,
    reload,
    getStatus,
    suspend,
    resume,
    handleVisibility,
    handlePageHide,
    handlePageShow,
  };
}

export { READ_STATUSES };
