// RA-04K recovery rules: failure, uncertainty, writer, locks, damaged saves.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  destroyRa04kSessions,
  fundedParty,
  openSession,
  recordOf,
  namedError,
  stored,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  rendered,
  HARNESS_STARTING_FOCUS,
} from './helpers.mjs';
import { RECOVERY_MODES } from './copy.mjs';
import { occupyWriter, futureHarnessSave } from './scenarios.mjs';
import { createCampRuntime } from '../ra-04f/runtime.mjs';

test.afterEach(destroyRa04kSessions);

test('confirmed failure preserves committed state, pauses mutation and retries deliberately', async () => {
  const session = await openSession(fundedParty());
  const before = cloneWallet(session);
  session.storage.failSet = namedError('QuotaExceededError');
  const failed = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(failed.status, 'paused');
  session.sync();
  const record = recordOf(session);
  assert.equal(record.mode, RECOVERY_MODES.CONFIRMED_SAVE_FAILURE);
  assert.deepEqual(record.actions, ['retry-save']);
  assert.equal(record.mutationsPaused, true);
  assert.equal(record.showUncommittedRewards, false);
  assert.equal(session.runtime.getState().save.units.hero.level, 1);
  assert.deepEqual(stored(session.storage).wallet, before);
  const blocked = await session.runtime.inviteResident(rendered(session.runtime, { id: 'kopi' }));
  assert.equal(blocked.status, 'paused');
  session.storage.failSet = null;
  const retried = await session.coordinator.act('retry-save', session.runtime.tokens());
  assert.equal(retried.paused, false, retried.reason ?? retried.status);
  session.sync();
  assert.equal(session.runtime.getState().save.units.hero.level, 1);
  assert.notEqual(recordOf(session).mode, RECOVERY_MODES.CONFIRMED_SAVE_FAILURE);
  const trained = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(trained.status, 'ok', trained.reason);
  assert.equal(trained.save.units.hero.level, 2);
});

test('uncertain outcome requires reload and never retries the original mutation', async () => {
  const session = await openSession(fundedParty());
  session.storage.failGetAfterSet = true;
  const halted = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(halted.status, 'halted');
  session.sync();
  const record = recordOf(session);
  assert.equal(record.mode, RECOVERY_MODES.UNCERTAIN_SAVE);
  assert.deepEqual(record.actions, ['reload']);
  assert.equal(record.autoRetry, false);
  const retry = await session.runtime.retrySave(rendered(session.runtime));
  assert.equal(retry.status, 'halted');
  const denied = await session.coordinator.act('retry-save', session.runtime.tokens());
  assert.equal(denied.status, 'rejected');
  session.storage.failGetAfterSet = false;
  session.storage.failGet = null;
  const reloaded = await session.coordinator.act('reload');
  assert.equal(reloaded.presentation.reloadRequired, false);
  session.sync();
  assert.notEqual(recordOf(session).mode, RECOVERY_MODES.UNCERTAIN_SAVE);
});

test('writer conflict stays read-only and reacquires only through reload', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedParty()) });
  const locks = createMemoryLocks();
  const owner = createCampRuntime({
    storage, locks, instanceId: 'owner', hero: { name: 'Freddie', design: {} },
  });
  await owner.load();
  const session = await openSession(null, { storage, locks, instanceId: 'guest' });
  session.sync();
  const record = recordOf(session);
  assert.equal(record.mode, RECOVERY_MODES.WRITER_CONFLICT);
  assert.deepEqual(record.actions, ['reacquire']);
  assert.equal(record.readOnly, true);
  const denied = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(denied.status, 'rejected');
  const stillBusy = await session.coordinator.act('reacquire');
  assert.equal(stillBusy.presentation.readOnly, true);
  await owner.detach();
  const acquired = await session.coordinator.act('reacquire');
  assert.equal(acquired.presentation.readOnly, false);
  session.sync();
  assert.equal(recordOf(session).mode, RECOVERY_MODES.IDLE_CAMP);
  const trained = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(trained.status, 'ok', trained.reason);
});

test('missing Web Locks stay read-only', async () => {
  const session = await openSession(fundedParty(), { locks: null });
  session.sync();
  const record = recordOf(session);
  assert.equal(record.mode, RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE);
  assert.equal(record.mutationsPaused, true);
  const denied = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(denied.status, 'rejected');
  assert.equal(denied.reason, 'web-locks-unavailable');
});

test('malformed and future saves are preserved and never reset', async () => {
  const malformedStorage = createMemoryStorage({ [SAVE_KEY]: '{broken' });
  const malformed = await openSession(null, { storage: malformedStorage });
  malformed.sync();
  assert.equal(recordOf(malformed).mode, RECOVERY_MODES.MALFORMED_SAVE);
  assert.equal(recordOf(malformed).destructiveResetOffered, false);
  assert.equal(malformedStorage.getItem(SAVE_KEY), '{broken');
  const blocked = await malformed.runtime.trainResident(rendered(malformed.runtime, { id: 'hero' }));
  assert.notEqual(blocked.status, 'ok');
  assert.equal(malformedStorage.getItem(SAVE_KEY), '{broken');

  const futureRaw = JSON.stringify(futureHarnessSave());
  const futureStorage = createMemoryStorage({ [SAVE_KEY]: futureRaw });
  const future = await openSession(null, { storage: futureStorage });
  future.sync();
  assert.equal(recordOf(future).mode, RECOVERY_MODES.FUTURE_SAVE);
  assert.equal(futureStorage.getItem(SAVE_KEY), futureRaw);
});

test('inaccessible storage does not invent a camp or overwrite', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedParty()) });
  storage.failGet = namedError('SecurityError');
  const session = await openSession(null, { storage });
  session.sync();
  assert.equal(recordOf(session).mode, RECOVERY_MODES.INACCESSIBLE_STORAGE);
  storage.failGet = null;
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).units.hero.level, 1);
});

test('starting Focus remains an explicit fixture', async () => {
  assert.equal(HARNESS_STARTING_FOCUS, 1);
  await assert.rejects(() => openSession(fundedParty(), { startingFocus: null }), /Focus/);
});

function cloneWallet(session) {
  return { ...session.runtime.getState().save.wallet };
}

void occupyWriter;
