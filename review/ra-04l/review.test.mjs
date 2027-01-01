import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlaytestStorage, peekPlaytestSave, createPlaytestLocks,
  REAL_PLAYER_SAVE_KEY as real, PLAYTEST_SAVE_KEY as key,
  REAL_PLAYER_WRITER_LOCK as writer, PLAYTEST_WRITER_LOCK as lock} from './isolation.mjs';

test('playtest storage cannot be redirected to the player save', () => {
  const backend = {getItem: k => k, setItem: k => assert.equal(k,key)};
  const storage = createPlaytestStorage(backend, {playtestKey: real});
  assert.equal(storage.getItem(real), key);
  assert.equal(peekPlaytestSave(backend,real), key);
  storage.setItem(real,'test');
});

test('only the playtest writer is visible to the isolated store', async () => {
  const entries = [{name:writer,clientId:'player'}, {name:lock,clientId:'tester'}];
  const locks = createPlaytestLocks({
    query: () => ({held:entries,pending:entries}),
    request: name => assert.equal(name,lock)
  }, {playtestLock:writer});
  await locks.request(writer);
  await assert.rejects(locks.request('other'));
  const expected = [{name:writer,clientId:'tester'}];
  assert.deepEqual(await locks.query(), {held:expected,pending:expected});
});
