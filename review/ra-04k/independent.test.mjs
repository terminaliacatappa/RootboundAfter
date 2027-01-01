// Independent RA-04K checks. Does not import approved test files.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  destroyRa04kSessions,
  fundedParty,
  openSession,
  SAVE_KEY,
} from './helpers.mjs';
import { createIntegratedSession } from './session.mjs';
import { createMemoryStorage, createMemoryLocks } from '../ra-03f/helpers.mjs';

test.afterEach(destroyRa04kSessions);

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

test('new implementation stays under review/ra-04k and never touches player storage APIs', async () => {
  const files = [
    'review/ra-04k/copy.mjs',
    'review/ra-04k/coordinator.mjs',
    'review/ra-04k/view.mjs',
    'review/ra-04k/session.mjs',
    'review/ra-04k/scenarios.mjs',
    'review/ra-04k/harness.html',
  ];
  for (const file of files) {
    const source = await read(file);
    assert.equal(source.includes('localStorage'), false, file);
    assert.equal(source.includes('Storage.prototype'), false, file);
  }
  const harness = await read('review/ra-04k/harness.html');
  assert.equal(harness.includes('rootboundAfter.camp.v1'), false);
  assert.match(harness, /HARNESS_STARTING_FOCUS/);
});

test('approved runtime, camp, presenter and playable files stay unchanged by this folder', async () => {
  const game = await read('play/game.js');
  const camp = await read('camp.js');
  const runtime = await read('review/ra-04f/runtime.mjs');
  const presenter = await read('review/ra-04j/presenter.mjs');
  assert.equal(game.includes('ra-04k'), false);
  assert.equal(camp.includes('ra-04k'), false);
  assert.equal(runtime.includes('ra-04k'), false);
  assert.equal(presenter.includes('ra-04k'), false);
});

test('cleanup and repeated initialization keep one runtime and isolated storage', async () => {
  const first = await openSession(fundedParty(), { instanceId: 'one' });
  const writesBefore = first.storage.snapshot();
  await first.destroy();
  const second = await openSession(fundedParty(), { instanceId: 'two' });
  assert.equal(second.runtime.getRuntimeStatus().instanceId, 'two');
  assert.equal(second.localStorage.writes.length, 0);
  assert.equal(second.localStorage.getItem('rootboundAfter.camp.v1'), null);
  assert.ok(writesBefore[SAVE_KEY]);
});

test('session construction refuses a missing Focus fixture and missing storage', async () => {
  assert.throws(() => createIntegratedSession({
    storage: createMemoryStorage(),
    locks: createMemoryLocks(),
  }), /Focus/);
  assert.throws(() => createIntegratedSession({
    startingFocus: 1,
    locks: createMemoryLocks(),
  }), /storage/);
});

test('camp injection never writes the memory player key double', async () => {
  const session = await openSession(fundedParty());
  assert.equal(session.localStorage.getItem('rootboundAfter.camp.v1'), null);
  assert.equal(session.localStorage.writes.length, 0);
});
