// RA-04K lifecycle coordination. Runtime remains the only lifecycle owner.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  destroyRa04kSessions,
  fundedParty,
  openSession,
  departSession,
  startFirstBattle,
  winAndHandoff,
  waitForPartyTurn,
  createLifecyclePair,
  namedError,
  rendered,
} from './helpers.mjs';
import { RECOVERY_MODES } from './copy.mjs';

test.afterEach(destroyRa04kSessions);

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function visibleSession(extra = {}) {
  const targets = createLifecyclePair();
  const session = await openSession(fundedParty(), {
    ...extra,
    document: targets.document,
    window: targets.window,
    attachLifecycle: true,
  });
  return { session, targets };
}

test('runtime attach is the only lifecycle listener owner', async () => {
  const { session, targets } = await visibleSession();
  assert.equal(targets.document.listenerCount('visibilitychange'), 1);
  assert.equal(targets.window.listenerCount('pagehide'), 1);
  assert.equal(targets.window.listenerCount('pageshow'), 1);
  await session.destroy();
  assert.equal(targets.document.listenerCount('visibilitychange'), 0);
});

test('background during route selection suspends writes and restores the route', async () => {
  const { session, targets } = await visibleSession();
  await departSession(session);
  const tokens = rendered(session.runtime);
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.sync();
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.SUSPENDED);
  const denied = await session.runtime.visitRouteStop({ ...tokens, step: 0, branch: 0 });
  assert.ok(denied.status === 'rejected' || denied.status === 'stale');
  targets.document.visibilityState = 'visible';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'route');
});

test('background during player input and enemy delay restores without replay', async () => {
  const { session, targets } = await visibleSession({ enemyDelayMs: 40, animationMs: 40, reducedMotion: false });
  await departSession(session);
  await startFirstBattle(session);
  await waitForPartyTurn(session.presenter, session.runtime);
  const animations = session.battleView.animations.length;
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.presenter.syncLifecycle();
  targets.document.visibilityState = 'visible';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'resume');
  assert.equal(session.battleView.animations.length, animations);
});

test('background during animation and after victory before acknowledgement', async () => {
  const { session, targets } = await visibleSession();
  await departSession(session);
  await startFirstBattle(session);
  await waitForPartyTurn(session.presenter, session.runtime);
  const acting = session.presenter.chooseAction('Strike');
  targets.window.dispatch('pagehide');
  await acting;
  await flush();
  targets.window.dispatch('pageshow', { persisted: true });
  await flush();
  session.sync();
  assert.ok(['resume', 'settle'].includes(session.runtime.getState().mode));

  if (session.runtime.getState().mode === 'resume') {
    await winAndHandoff(session);
  }
  const wallet = { ...session.runtime.getState().save.wallet };
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  await flush();
  targets.document.visibilityState = 'visible';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'settle');
  assert.deepEqual(session.runtime.getState().save.wallet, wallet);
});

test('restoration after confirmed failure and uncertain outcome', async () => {
  const { session, targets } = await visibleSession();
  session.storage.failSet = namedError('QuotaExceededError');
  await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  session.sync();
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.CONFIRMED_SAVE_FAILURE);
  targets.document.visibilityState = 'hidden';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.storage.failSet = null;
  targets.document.visibilityState = 'visible';
  targets.document.dispatch('visibilitychange');
  await flush();
  session.sync();
  assert.equal(session.runtime.getState().save.units.hero.level, 1);

  session.storage.failGetAfterSet = true;
  await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  session.sync();
  if (session.runtime.getState().halted) {
    assert.equal(session.coordinator.current().mode, RECOVERY_MODES.UNCERTAIN_SAVE);
    targets.window.dispatch('pagehide');
    await flush();
    session.storage.failGetAfterSet = false;
    session.storage.failGet = null;
    targets.window.dispatch('pageshow');
    await flush();
    session.sync();
    assert.equal(session.runtime.getState().halted, false);
  }
});

test('multiple rapid visibility events and stale callbacks stay safe', async () => {
  const { session, targets } = await visibleSession();
  const tokens = rendered(session.runtime);
  for (let i = 0; i < 5; i++) {
    targets.document.visibilityState = 'hidden';
    targets.document.dispatch('visibilitychange');
    targets.document.visibilityState = 'visible';
    targets.document.dispatch('visibilitychange');
  }
  await flush();
  await flush();
  session.sync();
  const stale = await session.runtime.trainResident({ ...tokens, id: 'hero' });
  assert.equal(stale.status, 'stale');
  const fresh = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(fresh.status, 'ok', fresh.reason);
});
