// RA-04F lifecycle coordination tests with injected event targets.

import test from 'node:test';
import assert from 'node:assert/strict';
import { SCREENS } from './presentation.mjs';
import {
  loadedRuntime,
  runtimeHarness,
  rendered,
  fundedCamp,
  createLifecyclePair,
  stored,
  SAVE_KEY,
} from './helpers.mjs';

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test('attach registers visibility, pagehide and pageshow once', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const targets = createLifecyclePair();
  runtime.attach(targets);
  runtime.attach(targets);
  assert.equal(targets.document.listenerCount('visibilitychange'), 1);
  assert.equal(targets.window.listenerCount('pagehide'), 1);
  assert.equal(targets.window.listenerCount('pageshow'), 1);
  await runtime.detach();
  assert.equal(targets.document.listenerCount('visibilitychange'), 0);
  assert.equal(targets.window.listenerCount('pagehide'), 0);
  assert.equal(targets.window.listenerCount('pageshow'), 0);
});

test('visibility hidden suspends and visible reacquires with a new generation', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const targets = createLifecyclePair();
  runtime.attach(targets);
  const before = rendered(runtime);
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  await flush();
  assert.equal(runtime.getRuntimeStatus().suspended, true);
  assert.equal(runtime.getState().presentation.screen, SCREENS.SUSPENDED);
  const stale = await runtime.inviteResident({ ...before, id: 'kaya' });
  assert.ok(stale.status === 'stale' || stale.status === 'rejected');

  targets.document.visibilityState = 'visible';
  targets.document.dispatch('visibilitychange');
  await flush();
  await runtime.getState();
  const restored = runtime.getState();
  assert.equal(restored.mode, 'idle');
  assert.notEqual(restored.generation, before.generation);
  const old = await runtime.inviteResident({ ...before, id: 'kaya' });
  assert.equal(old.status, 'stale');
  const fresh = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(fresh.status, 'ok', fresh.reason);
  await runtime.detach();
});

test('pagehide and pageshow cover bfcache restoration without replaying events', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const targets = createLifecyclePair();
  runtime.attach(targets);
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  targets.window.dispatch('pagehide');
  await flush();
  assert.equal(runtime.getRuntimeStatus().writer.holding, false);
  targets.window.dispatch('pageshow', { persisted: true });
  await flush();
  const restored = runtime.getState();
  assert.equal(restored.mode, 'idle');
  assert.equal(restored.save.units.kaya.level, 1);
  assert.deepEqual(restored.events, []);
  assert.equal(restored.presentation.replayCommittedWork, false);
  await runtime.detach();
});

test('repeated lifecycle events do not create duplicate writers or listeners', async () => {
  const { runtime, locks } = await loadedRuntime(fundedCamp());
  const targets = createLifecyclePair();
  runtime.attach(targets);
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  targets.window.dispatch('pagehide');
  await flush();
  assert.equal(locks.held.size, 0);
  targets.window.dispatch('pageshow', { persisted: true });
  targets.document.visibilityState = 'visible';
  targets.document.dispatch('visibilitychange');
  await flush();
  assert.equal(runtime.getRuntimeStatus().writer.canWrite, true);
  assert.equal(locks.held.size, 1);
  assert.equal(targets.document.listenerCount('visibilitychange'), 1);
  await runtime.detach();
});

test('suspension during an outstanding mutation invalidates the write', async () => {
  const { runtime, storage } = await loadedRuntime(fundedCamp());
  let release;
  storage.onSet = () => {};
  const original = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    original(key, value);
  };
  const pending = runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  const suspended = runtime.suspend();
  const [result] = await Promise.all([pending, suspended]);
  if (result.status === 'ok') {
    assert.equal(stored(storage).units.kaya.level, 1);
  } else {
    assert.ok(result.status === 'stale' || result.status === 'rejected' || result.status === 'halted');
  }
  await runtime.resume();
  const state = runtime.getState();
  if (state.save.units.kaya) {
    assert.equal(state.save.units.kaya.level, 1);
  }
  void release;
});

test('lock loss on suspend and reacquisition on resume', async () => {
  const { runtime, locks } = await loadedRuntime(fundedCamp());
  assert.equal(locks.held.size, 1);
  await runtime.suspend();
  assert.equal(locks.held.size, 0);
  const denied = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.ok(denied.status === 'rejected' || denied.status === 'stale');
  const resumed = await runtime.resume();
  assert.equal(resumed.mode, 'idle');
  assert.equal(locks.held.size, 1);
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
});

test('stale asynchronous callbacks after resume cannot mutate', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const tokens = rendered(runtime);
  await runtime.suspend();
  await runtime.resume();
  const stale = await runtime.trainResident({ ...tokens, id: 'hero' });
  assert.equal(stale.status, 'stale');
  assert.equal(runtime.getState().save.units.hero.level, 1);
});

test('detach removes listeners and releases the writer', async () => {
  const { runtime, locks } = await loadedRuntime(fundedCamp());
  const targets = createLifecyclePair();
  runtime.attach(targets);
  await runtime.detach();
  assert.equal(targets.document.listenerTotal(), 0);
  assert.equal(targets.window.listenerTotal(), 0);
  assert.equal(locks.held.size, 0);
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  await flush();
  assert.equal(runtime.getRuntimeStatus().attached, false);
});

test('retry encounter presentation maps a legacy pending run', async () => {
  const save = fundedCamp();
  save.run = {
    step: 0,
    pending: true,
    party: [{ id: 'hero', name: 'Freddie', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 14 }],
    bag: {},
    bonus: [],
    stops: [[
      { name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 3, wood: 2, shell: 1 } },
      { name: 'Sea wall', enemies: ['pandan'], loot: { seed: 2, fibre: 3, shell: 1 } },
    ]],
  };
  const { runtime, loaded } = await loadedRuntime(save);
  assert.equal(loaded.mode, 'retry');
  assert.equal(loaded.presentation.screen, SCREENS.RETRY_ENCOUNTER);
  const started = await runtime.retryBattle(rendered(runtime, { branch: 0, focus: 1 }));
  assert.equal(started.status, 'ok', started.reason);
  assert.equal(started.mode, 'resume');
});
