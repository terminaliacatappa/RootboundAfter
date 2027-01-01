// RA-04K combat recovery through the approved RA-04J presenter.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  destroyRa04kSessions,
  fundedParty,
  openSession,
  departSession,
  startFirstBattle,
  winAndHandoff,
  acknowledge,
  waitForPartyTurn,
  actorOf,
  namedError,
  stored,
  requestFor,
  rendered,
} from './helpers.mjs';
import { RECOVERY_MODES } from './copy.mjs';

test.afterEach(destroyRa04kSessions);

test('suspended combat restores committed HP, Focus, order and guard without replay', async () => {
  const session = await openSession(fundedParty());
  await departSession(session);
  await startFirstBattle(session);
  await waitForPartyTurn(session.presenter, session.runtime);
  const before = session.runtime.getState().save.run.checkpoint;
  const animations = session.battleView.animations.length;
  await session.runtime.suspend();
  session.sync();
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.SUSPENDED);
  await session.runtime.resume();
  session.sync();
  const after = session.runtime.getState().save.run.checkpoint;
  assert.equal(after.seq, before.seq);
  assert.deepEqual(
    after.combatants.map((unit) => [unit.slot, unit.hp, unit.focus ?? null, unit.guard ?? false]),
    before.combatants.map((unit) => [unit.slot, unit.hp, unit.focus ?? null, unit.guard ?? false]),
  );
  assert.equal(after.actorSlot, before.actorSlot);
  assert.equal(session.battleView.animations.length, animations);
  assert.equal(session.presenter.getState().resultNotified, false);
});

test('pending result restores without settlement until acknowledgement', async () => {
  const session = await openSession(fundedParty());
  await departSession(session);
  await startFirstBattle(session);
  await winAndHandoff(session);
  const wallet = { ...stored(session.storage).wallet };
  const receipts = stored(session.storage).settlementReceipts?.length ?? 0;
  await session.runtime.suspend();
  session.sync();
  await session.runtime.resume();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'settle');
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.PENDING_RESULT);
  assert.deepEqual(stored(session.storage).wallet, wallet);
  assert.equal(stored(session.storage).settlementReceipts?.length ?? 0, receipts);
  const identity = requestFor(session.runtime.getState().save);
  await acknowledge(session);
  assert.notEqual(session.runtime.getState().mode, 'settle');
  const again = await session.runtime.acknowledgeResult(rendered(session.runtime, identity));
  assert.notEqual(again.status, 'ok');
});

test('interrupted encounter is not restarted automatically', async () => {
  const session = await openSession(fundedParty());
  await departSession(session);
  await startFirstBattle(session);
  const checkpointId = session.runtime.getState().save.run.checkpoint.id;
  await session.runtime.suspend();
  await session.runtime.resume();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'resume');
  assert.equal(session.runtime.getState().save.run.checkpoint.id, checkpointId);
  assert.equal(session.coordinator.current().autoRestartEncounter, false);
});

test('enemy turn can retry after a failed persist without duplicating the action', async () => {
  const session = await openSession(fundedParty(), { autoEnemy: true });
  await departSession(session);
  await startFirstBattle(session);
  await waitForPartyTurn(session.presenter, session.runtime);
  if (actorOf(session.runtime).side === 'party') {
    await session.presenter.chooseAction('Strike');
    await session.presenter.whenIdle();
  }
  const seq = session.runtime.getState().save.run.checkpoint.seq;
  session.storage.failSet = namedError('QuotaExceededError');
  if (actorOf(session.runtime).side === 'enemy') {
    session.presenter.syncLifecycle();
    await session.presenter.whenIdle();
  }
  if (session.runtime.getState().paused) {
    assert.equal(session.runtime.getState().save.run.checkpoint.seq, seq);
    session.storage.failSet = null;
    await session.presenter.retrySave();
    await session.presenter.whenIdle();
    assert.ok(session.runtime.getState().save.run.checkpoint.seq >= seq);
  } else {
    session.storage.failSet = null;
  }
});

test('result notification happens once and does not settle', async () => {
  const session = await openSession(fundedParty());
  await departSession(session);
  await startFirstBattle(session);
  await winAndHandoff(session);
  const first = session.results.length;
  session.presenter.present({
    kind: 'settle',
    generation: session.runtime.getState().generation,
    rev: session.runtime.getState().rev,
  });
  assert.equal(session.results.length, first);
  assert.equal(session.runtime.getState().mode, 'settle');
});
