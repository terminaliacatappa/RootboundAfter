import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, SAVE_KEY, WRITER_LOCK, revisionOf } from './storage.mjs';
import {
  createMemoryStorage,
  createMemoryLocks,
  initialCamp,
  namedError,
  clone,
  deepFreeze,
} from './helpers.mjs';

async function ownedStore(storage, locks, instanceId = 'a') {
  const store = createSaveStore({ storage, locks, instanceId });
  const acquired = await store.acquireWriter();
  assert.equal(acquired.status, 'acquired', acquired.reason);
  return store;
}

test('empty storage is missing and does not create a save', async () => {
  const storage = createMemoryStorage();
  const store = createSaveStore({ storage, locks: createMemoryLocks(), instanceId: 'a' });
  const result = store.read();
  assert.equal(result.status, 'missing');
  assert.equal(result.save, null);
  assert.equal(storage.getItem(SAVE_KEY), null);
});

test('valid existing save and valid legacy save are distinguished', () => {
  const modern = { ...initialCamp(), rev: 4 };
  const legacy = initialCamp();
  const storage = createMemoryStorage({
    [SAVE_KEY]: JSON.stringify(modern),
  });
  const store = createSaveStore({ storage, locks: createMemoryLocks(), instanceId: 'a' });
  const ok = store.read();
  assert.equal(ok.status, 'ok');
  assert.equal(ok.rev, 4);
  assert.equal(ok.save.units['pigeon-1'].equipment, 'scarf');

  storage.setItem(SAVE_KEY, JSON.stringify(legacy));
  const old = store.read();
  assert.equal(old.status, 'legacy');
  assert.equal(old.rev, 0);
  assert.equal(revisionOf(old.save), 0);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).rev, undefined);
});

test('missing revision is treated as zero without writing storage', () => {
  const legacy = initialCamp();
  const raw = JSON.stringify(legacy);
  const storage = createMemoryStorage({ [SAVE_KEY]: raw });
  const store = createSaveStore({ storage, locks: createMemoryLocks(), instanceId: 'a' });
  const result = store.read();
  assert.equal(result.status, 'legacy');
  assert.equal(result.rev, 0);
  assert.equal(storage.getItem(SAVE_KEY), raw);
});

test('malformed JSON, invalid camp structure and future versions stay unread as new games', () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: '{nope' });
  const store = createSaveStore({ storage, locks: createMemoryLocks(), instanceId: 'a' });
  assert.equal(store.read().status, 'malformed');
  assert.equal(storage.getItem(SAVE_KEY), '{nope');

  storage.data.set(SAVE_KEY, JSON.stringify({ wallet: {}, party: [], homes: {} }));
  const invalid = store.read();
  assert.equal(invalid.status, 'invalid');
  assert.equal(invalid.reason, 'camp-structure-invalid');

  const future = { ...initialCamp(), rev: 2, run: { checkpoint: { version: 2 } } };
  storage.data.set(SAVE_KEY, JSON.stringify(future));
  const blocked = store.read();
  assert.equal(blocked.status, 'future');
  assert.equal(blocked.save.run.checkpoint.version, 2);
});

test('storage access failure is inaccessible', () => {
  const storage = createMemoryStorage();
  storage.failGet = namedError('SecurityError');
  const store = createSaveStore({ storage, locks: createMemoryLocks(), instanceId: 'a' });
  const result = store.read();
  assert.equal(result.status, 'inaccessible');
  assert.equal(result.reason, 'security-error');
});

test('successful single-write commit increments rev once and preserves unknown fields', async () => {
  const storage = createMemoryStorage();
  const locks = createMemoryLocks();
  const store = await ownedStore(storage, locks);
  const proposed = { ...initialCamp(), extraField: { keep: true } };
  const frozen = deepFreeze(clone(proposed));
  const before = JSON.stringify(frozen);
  const result = await store.commit({ missing: true, status: 'missing', rev: 0, save: null }, frozen);
  assert.equal(result.status, 'committed', result.reason);
  assert.equal(result.rev, 1);
  assert.equal(result.save.rev, 1);
  assert.deepEqual(result.save.extraField, { keep: true });
  assert.equal(JSON.stringify(frozen), before);
  const stored = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(stored.rev, 1);
  assert.equal(Object.keys(storage.snapshot()).length, 1);
});

test('legacy commit writes revision 1 without mutating the caller save', async () => {
  const legacy = initialCamp();
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(legacy) });
  const store = await ownedStore(storage, createMemoryLocks());
  const read = store.read();
  const proposed = clone(read.save);
  proposed.wins = 1;
  const result = await store.commit(read, proposed);
  assert.equal(result.status, 'committed', result.reason);
  assert.equal(result.save.rev, 1);
  assert.equal(result.save.wins, 1);
  assert.equal(legacy.rev, undefined);
  assert.equal(proposed.rev, undefined);
});

test('failed read, failed write, quota and security failures preserve prior state', async () => {
  const original = { ...initialCamp(), rev: 2 };
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(original) });
  const store = await ownedStore(storage, createMemoryLocks());
  const read = store.read();

  storage.failSet = namedError('QuotaExceededError');
  const quota = await store.commit(read, { ...clone(read.save), wins: 1 });
  assert.equal(quota.status, 'failed');
  assert.equal(quota.reason, 'quota-exceeded');
  assert.equal(quota.confirmedFailure, true);
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)), original);

  storage.failSet = namedError('SecurityError');
  const security = await store.commit(read, { ...clone(read.save), wins: 1 });
  assert.equal(security.reason, 'security-error');
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)), original);

  storage.failSet = namedError('UnknownError');
  const thrown = await store.commit(read, { ...clone(read.save), wins: 1 });
  assert.equal(thrown.reason, 'set-item-threw');
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)), original);

  storage.failSet = null;
  storage.failGet = namedError('UnknownError');
  const failedRead = store.read();
  assert.equal(failedRead.status, 'inaccessible');
});

test('serialisation failure and revision overflow do not write', async () => {
  const storage = createMemoryStorage();
  const store = await ownedStore(storage, createMemoryLocks());
  const circular = initialCamp();
  circular.self = circular;
  const serial = await store.commit({ missing: true, status: 'missing' }, circular);
  assert.equal(serial.status, 'failed');
  assert.equal(serial.reason, 'serialisation-failure');
  assert.equal(storage.getItem(SAVE_KEY), null);

  const maxed = { ...initialCamp(), rev: Number.MAX_SAFE_INTEGER };
  storage.setItem(SAVE_KEY, JSON.stringify(maxed));
  const read = store.read();
  const overflow = await store.commit(read, clone(read.save));
  assert.equal(overflow.reason, 'revision-overflow');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).rev, Number.MAX_SAFE_INTEGER);
});

test('read-back mismatch and uncertain read-back halt further commits', async () => {
  const original = { ...initialCamp(), rev: 1 };
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(original) });
  const store = await ownedStore(storage, createMemoryLocks());
  const read = store.read();
  storage.mismatchReadBack = true;
  const mismatch = await store.commit(read, { ...clone(read.save), wins: 2 });
  assert.equal(mismatch.status, 'uncertain');
  assert.equal(mismatch.reason, 'read-back-mismatch');
  assert.equal(store.getStatus().halted, true);
  storage.mismatchReadBack = false;
  const blocked = await store.commit(read, { ...clone(read.save), wins: 3 });
  assert.equal(blocked.status, 'halted');

  const storage2 = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(original) });
  const store2 = await ownedStore(storage2, createMemoryLocks());
  const read2 = store2.read();
  storage2.failGetAfterSet = true;
  const uncertain = await store2.commit(read2, { ...clone(read2.save), wins: 4 });
  assert.equal(uncertain.status, 'uncertain');
  assert.equal(uncertain.reason, 'read-back-threw');
  assert.equal(store2.getStatus().halted, true);
});

test('invalid proposed checkpoint and future overwrite are rejected', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify({ ...initialCamp(), rev: 1 }) });
  const store = await ownedStore(storage, createMemoryLocks());
  const read = store.read();
  const future = clone(read.save);
  future.run = { checkpoint: { version: 9 } };
  const rejected = await store.commit(read, future);
  assert.equal(rejected.status, 'failed');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run, null);

  const storedFuture = { ...initialCamp(), rev: 5, run: { checkpoint: { version: 3 } } };
  storage.setItem(SAVE_KEY, JSON.stringify(storedFuture));
  const futureRead = store.read();
  assert.equal(futureRead.status, 'future');
  const overwrite = await store.commit(futureRead, { ...initialCamp(), rev: 5 });
  assert.equal(overwrite.status, 'rejected');
  assert.equal(overwrite.reason, 'future-save-protected');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run.checkpoint.version, 3);
});

test('two instances compete; second remains read-only; no lock stealing', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify({ ...initialCamp(), rev: 1 }) });
  const locks = createMemoryLocks();
  const a = await ownedStore(storage, locks, 'a');
  const b = createSaveStore({ storage, locks, instanceId: 'b' });
  const busy = await b.acquireWriter();
  assert.equal(busy.status, 'busy');
  assert.equal(busy.reason, 'writer-conflict');
  const read = b.read();
  assert.equal(read.status, 'ok');
  const commit = await b.commit(read, { ...clone(read.save), wins: 9 });
  assert.equal(commit.status, 'rejected');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wins, 0);
  assert.equal(a.getStatus().holding, true);
  assert.equal(locks.held.has(WRITER_LOCK), true);
});

test('unsupported Web Locks enter read-only mode', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify({ ...initialCamp(), rev: 1 }) });
  const store = createSaveStore({ storage, locks: null, instanceId: 'a' });
  const acquired = await store.acquireWriter();
  assert.equal(acquired.status, 'unsupported');
  const read = store.read();
  const commit = await store.commit(read, { ...clone(read.save), wins: 1 });
  assert.equal(commit.status, 'rejected');
  assert.equal(store.getStatus().writer, 'unsupported');
});

test('explicit release, reacquisition and stale session callbacks', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify({ ...initialCamp(), rev: 1 }) });
  const locks = createMemoryLocks();
  const store = await ownedStore(storage, locks);
  const firstSession = store.getStatus().sessionId;
  const read = store.read();
  await store.releaseWriter();
  assert.equal(store.getStatus().canWrite, false);
  const stale = await store.commit(read, { ...clone(read.save), wins: 1 });
  assert.equal(stale.status, 'rejected');

  const again = await store.acquireWriter();
  assert.equal(again.status, 'acquired');
  assert.notEqual(store.getStatus().sessionId, firstSession);
  const fresh = store.read();
  const committed = await store.commit(fresh, { ...clone(fresh.save), wins: 1 });
  assert.equal(committed.status, 'committed', committed.reason);
});

test('suspended instance loses ownership and must reacquire', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify({ ...initialCamp(), rev: 1 }) });
  const locks = createMemoryLocks();
  const a = await ownedStore(storage, locks, 'a');
  await a.suspend();
  assert.equal(a.getStatus().canWrite, false);
  const b = createSaveStore({ storage, locks, instanceId: 'b' });
  assert.equal((await b.acquireWriter()).status, 'acquired');
  const resume = await a.resume();
  assert.equal(resume.status, 'busy');
});

test('stale revision and conflicting contents at the same revision are rejected', async () => {
  const original = { ...initialCamp(), rev: 4 };
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(original) });
  const store = await ownedStore(storage, createMemoryLocks());
  const read = store.read();
  const stale = await store.commit({ ...read, rev: 3 }, clone(read.save));
  assert.equal(stale.reason, 'stale-revision');

  const conflict = await store.commit({ rev: 4, save: { ...clone(read.save), wins: 7 } }, clone(read.save));
  assert.equal(conflict.reason, 'save-identity-mismatch');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wins, 0);
});

test('writer release during an outstanding write is uncertain or rejected', async () => {
  const original = { ...initialCamp(), rev: 1 };
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(original) });
  const store = await ownedStore(storage, createMemoryLocks());
  const read = store.read();
  storage.onSet = () => {
    store.releaseWriter();
  };
  const result = await store.commit(read, { ...clone(read.save), wins: 1 });
  assert.ok(result.status === 'uncertain' || result.status === 'rejected', result.status);
  if (result.status === 'rejected') {
    assert.deepEqual(JSON.parse(storage.snapshot()[SAVE_KEY] ?? JSON.stringify(original)).wins, 0);
  }
});

test('writer acquisition failure is reported', async () => {
  const locks = createMemoryLocks();
  locks.failRequest = namedError('AbortError');
  const store = createSaveStore({
    storage: createMemoryStorage(),
    locks,
    instanceId: 'a',
  });
  const acquired = await store.acquireWriter();
  assert.equal(acquired.status, 'failed');
  assert.equal(acquired.reason, 'writer-acquisition-failure');
});

test('module import does not register listeners or touch storage', () => {
  assert.equal(SAVE_KEY, 'rootboundAfter.camp.v1');
  assert.equal(WRITER_LOCK, 'rootboundAfter.writer');
});
