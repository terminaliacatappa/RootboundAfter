// RA-04K complete expedition and recovery at each boundary.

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
  clearFiveStops,
  stored,
} from './helpers.mjs';
import { RECOVERY_MODES } from './copy.mjs';

test.afterEach(destroyRa04kSessions);

test('complete five-stop expedition returns to camp with a report', async () => {
  const session = await openSession(fundedParty(), { startingFocus: 2 });
  const finished = await clearFiveStops(session);
  assert.ok(finished.save?.report, `expected report, mode ${finished.mode}`);
  assert.equal(finished.save.run, null);
  session.sync();
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.COMPLETED_REPORT);
  session.camp.open('expedition');
  assert.match(session.root.innerHTML, /Park ledger|Prepare another run|Trail cleared|Retreat|Defeat|Clear/);
});

test('suspend and resume at every expedition boundary restores committed state', async () => {
  const session = await openSession(fundedParty(), { startingFocus: 2 });
  await departSession(session);
  await session.runtime.suspend();
  await session.runtime.resume();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'route');
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.ACTIVE_EXPEDITION);

  await startFirstBattle(session);
  const battleSeq = session.runtime.getState().save.run.checkpoint.seq;
  await session.runtime.suspend();
  await session.runtime.resume();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'resume');
  assert.equal(session.runtime.getState().save.run.checkpoint.seq, battleSeq);

  await winAndHandoff(session);
  const wallet = { ...stored(session.storage).wallet };
  await session.runtime.suspend();
  await session.runtime.resume();
  session.sync();
  assert.equal(session.runtime.getState().mode, 'settle');
  assert.deepEqual(stored(session.storage).wallet, wallet);
  await acknowledge(session);

  while (session.runtime.getState().mode === 'route') {
    const step = session.runtime.getState().save.run.step;
    await session.runtime.suspend();
    await session.runtime.resume();
    session.sync();
    assert.equal(session.runtime.getState().mode, 'route');
    assert.equal(session.runtime.getState().save.run.step, step);
    const fork = session.runtime.getState().save.run.stops[step];
    const visit = fork.findIndex((stop) => !stop.enemies);
    const battle = fork.findIndex((stop) => stop.enemies);
    session.camp.open('expedition');
    if (visit >= 0 && battle < 0) {
      const { tap, waitFor } = await import('./helpers.mjs');
      await tap(session, `route:${step}:${visit}`);
      await waitFor(() => !session.runtime.getState().save?.run || session.runtime.getState().save.run.step !== step);
    } else {
      const { tap, waitFor } = await import('./helpers.mjs');
      await tap(session, `route:${step}:${battle}`);
      await waitFor(() => session.runtime.getState().mode === 'resume');
      session.presenter.present({
        kind: 'start',
        generation: session.runtime.getState().generation,
        rev: session.runtime.getState().rev,
      });
      await winAndHandoff(session);
      await acknowledge(session);
    }
    if (!session.runtime.getState().save?.run) break;
  }

  assert.ok(session.runtime.getState().save?.report);
  await session.runtime.suspend();
  await session.runtime.resume();
  session.sync();
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.COMPLETED_REPORT);
});
