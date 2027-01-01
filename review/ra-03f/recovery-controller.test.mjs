import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, SAVE_KEY } from './storage.mjs';
import { createRecoveryController } from './recovery-controller.mjs';
import { validateCheckpoint } from '../ra-03d/checkpoint.mjs';
import { createBattleCheckpoint, resolveAction, chooseEnemyIntent } from '../ra-03e/combat.mjs';
import { settleResult } from '../ra-03c/settlement.mjs';
import {
  createMemoryStorage,
  createMemoryLocks,
  initialCamp,
  routeSave,
  legacyPendingSave,
  livingParty,
  expeditionStops,
  clone,
  createRunIdFactory,
  namedError,
} from './helpers.mjs';

async function harness(save, { instanceId = 'a', storage, locks } = {}) {
  const mem = storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const lockApi = locks ?? createMemoryLocks();
  const store = createSaveStore({ storage: mem, locks: lockApi, instanceId });
  const controller = createRecoveryController({ store, createRunId: createRunIdFactory(instanceId) });
  return { storage: mem, locks: lockApi, store, controller };
}

function partyIntent(save, action = 'Strike') {
  const cp = save.run.checkpoint;
  const actor = cp.combatants.find((c) => c.slot === cp.actorSlot);
  if (actor.side === 'enemy') {
    const chosen = chooseEnemyIntent(save);
    assert.equal(chosen.status, 'ready', chosen.reason);
    return chosen.intent;
  }
  const intent = { checkpointId: cp.id, seq: cp.seq, actorSlot: cp.actorSlot, action };
  if (action === 'Strike' || action === 'Surge') {
    intent.targetSlot = cp.combatants.find((c) => c.side === 'enemy' && c.hp > 0).slot;
  }
  return intent;
}

function requestFor(save) {
  const run = save.run;
  const cp = run.checkpoint;
  return {
    runId: run.id,
    step: run.step,
    branch: run.branch,
    attempt: cp.encounter.attempt,
    checkpointId: cp.id,
    resultId: cp.result.resultId,
  };
}

async function playBattle(controller, { untilResult = true } = {}) {
  let state = controller.getState();
  for (let i = 0; i < 80; i++) {
    state = controller.getState();
    if (state.mode === 'settle') return state;
    assert.equal(state.mode, 'resume', state.reason);
    const actor = state.save.run.checkpoint.combatants.find((c) => c.slot === state.save.run.checkpoint.actorSlot);
    let intent;
    if (actor.side === 'enemy') {
      const prepared = controller.prepareEnemyIntent();
      assert.equal(prepared.status, 'ok', prepared.reason);
      intent = prepared.intent;
    } else {
      intent = partyIntent(state.save);
    }
    const confirmed = await controller.confirmAction(intent);
    assert.equal(confirmed.status, 'ok', confirmed.reason);
    if (!untilResult && confirmed.mode === 'resume') return confirmed;
  }
  throw new Error('battle did not finish');
}

test('load restores idle camp and existing reports without writing', async () => {
  const save = { ...initialCamp(), rev: 2, report: { result: 'Clear', loot: { wood: 1 }, steps: 5 } };
  const { controller, storage } = await harness(save);
  const loaded = await controller.load();
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.mode, 'idle');
  assert.equal(loaded.save.report.result, 'Clear');
  assert.deepEqual(loaded.events, []);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).rev, 2);
});

test('load restores route, retry, resume, settle, blocked and future modes', async () => {
  const route = await harness(routeSave());
  assert.equal((await route.controller.load()).mode, 'route');

  const retry = await harness(legacyPendingSave());
  const retryLoad = await retry.controller.load();
  assert.equal(retryLoad.mode, 'retry');
  assert.equal(retryLoad.save.run.pending, true);
  assert.equal(retryLoad.save.run.id, undefined);

  const started = await harness(routeSave());
  await started.controller.load();
  const battle = await started.controller.startBattle({ branch: 0, focus: 0 });
  assert.equal(battle.mode, 'resume');
  const resumeReload = await harness(battle.save);
  assert.equal((await resumeReload.controller.load()).mode, 'resume');

  await playBattle(started.controller);
  const settledSave = started.controller.getState().save;
  const settleReload = await harness(settledSave);
  const settleLoad = await settleReload.controller.load();
  assert.equal(settleLoad.mode, 'settle');
  assert.equal(settleLoad.save.wallet.wood, 3);

  const blocked = await harness({ ...initialCamp(), rev: 1, wallet: { wood: -1, fibre: 0, seed: 0, shell: 0 } });
  assert.equal((await blocked.controller.load()).mode, 'blocked');

  const future = await harness({ ...initialCamp(), rev: 1, run: { checkpoint: { version: 4 } } });
  const futureLoad = await future.controller.load();
  assert.equal(futureLoad.mode, 'future');
  const mutation = await future.controller.startBattle({ branch: 0, focus: 0 });
  assert.equal(mutation.status, 'future');
});

test('missing save permits caller creation; malformed saves never become new games', async () => {
  const missing = await harness(null);
  const loaded = await missing.controller.load();
  assert.equal(loaded.status, 'missing');
  assert.equal(missing.storage.getItem(SAVE_KEY), null);

  const bad = createMemoryStorage({ [SAVE_KEY]: '{bad' });
  const broken = await harness(null, { storage: bad });
  const result = await broken.controller.load();
  assert.equal(result.status, 'blocked');
  assert.equal(bad.getItem(SAVE_KEY), '{bad');
});

test('initial checkpoint is persisted before combat is exposed', async () => {
  const { controller, storage } = await harness(routeSave());
  await controller.load();
  const before = controller.getState().save;
  const started = await controller.startBattle({ branch: 0, focus: 2 });
  assert.equal(started.status, 'ok', started.reason);
  assert.equal(started.mode, 'resume');
  assert.equal(started.save.run.checkpoint.seq, 0);
  assert.equal(started.save.run.pending, true);
  assert.equal(started.save.run.checkpoint.combatants[0].focus, 2);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run.checkpoint.id, started.save.run.checkpoint.id);
  assert.equal(before.run.checkpoint, null);
  assert.equal(validateCheckpoint(started.save).mode, 'resume');
});

test('failed encounter start preserves the route save', async () => {
  const save = routeSave();
  const { controller, storage } = await harness(save);
  await controller.load();
  storage.failSet = namedError('QuotaExceededError');
  const failed = await controller.startBattle({ branch: 0, focus: 1 });
  assert.equal(failed.status, 'paused');
  assert.equal(failed.reason, 'quota-exceeded');
  assert.equal(controller.getState().mode, 'route');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run.pending, false);
  storage.failSet = null;
  await controller.retrySave();
  const retried = await controller.startBattle({ branch: 0, focus: 1 });
  assert.equal(retried.status, 'ok', retried.reason);
});

test('startBattle requires explicit Focus and branch', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  assert.equal((await controller.startBattle({ branch: 0 })).reason, 'focus-required');
  assert.equal((await controller.startBattle({ focus: 0 })).reason, 'branch-required');
});

test('legacy pending retry requires explicit branch and assigns run id only after write', async () => {
  const { controller, storage } = await harness(legacyPendingSave());
  await controller.load();
  assert.equal((await controller.retryBattle({ focus: 0 })).reason, 'branch-required');
  storage.failSet = namedError('QuotaExceededError');
  const failed = await controller.retryBattle({ branch: 0, focus: 0 });
  assert.equal(failed.status, 'paused');
  const stored = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(stored.run.id, undefined);
  assert.equal(stored.run.pending, true);
  storage.failSet = null;
  await controller.retrySave();
  const retried = await controller.retryBattle({ branch: 0, focus: 0 });
  assert.equal(retried.status, 'ok', retried.reason);
  assert.equal(retried.mode, 'resume');
  assert.equal(typeof retried.save.run.id, 'string');
  assert.deepEqual(retried.save.run.party.map((m) => m.hp), livingParty().map((m) => m.hp));
  assert.deepEqual(retried.save.run.bag, {});
  assert.deepEqual(retried.save.run.bonus, []);
});

test('damaged modern checkpoint retries from a verified unpaid boundary', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  const started = await controller.startBattle({ branch: 0, focus: 0 });
  const damaged = clone(started.save);
  damaged.run.checkpoint.combatants[0].hp = 999;
  assert.equal(validateCheckpoint(damaged).mode, 'retry');
  const again = await harness(damaged);
  await again.controller.load();
  const retried = await again.controller.retryBattle({ focus: 1 });
  assert.equal(retried.status, 'ok', retried.reason);
  assert.equal(retried.save.run.battleStart.attempt, 2);
  assert.notEqual(retried.save.run.checkpoint.id, started.save.run.checkpoint.id);
  assert.equal(retried.save.run.checkpoint.seq, 0);
});

test('contradictory boundary and already-paid encounters stay blocked', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  const started = await controller.startBattle({ branch: 0, focus: 0 });

  const contradictory = clone(started.save);
  contradictory.run.checkpoint = null;
  contradictory.run.battleStart.partyEntry[0].hp = 1;
  assert.equal(validateCheckpoint(contradictory).mode, 'blocked');
  const bad = await harness(contradictory);
  const loaded = await bad.controller.load();
  assert.equal(loaded.mode, 'blocked');
  assert.equal((await bad.controller.retryBattle({ focus: 0 })).status, 'blocked');

  await playBattle(controller);
  const result = controller.getState().save;
  const paid = clone(result);
  paid.settlementReceipts = [{
    resultId: result.run.checkpoint.result.resultId,
    runId: result.run.id,
    encounterKey: result.run.checkpoint.encounter.key,
    attempt: result.run.checkpoint.encounter.attempt,
    outcome: result.run.checkpoint.result.outcome,
    terminal: result.run.checkpoint.result.terminal,
  }];
  paid.run.checkpoint = null;
  const paidHarness = await harness(paid);
  assert.equal((await paidHarness.controller.load()).mode, 'blocked');
});

test('confirmed actions persist before publishing and failed writes keep prior combat', async () => {
  const { controller, storage } = await harness(routeSave());
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  const before = clone(controller.getState().save);
  const intent = partyIntent(before);
  storage.failSet = namedError('QuotaExceededError');
  const failed = await controller.confirmAction(intent);
  assert.equal(failed.status, 'paused');
  assert.deepEqual(controller.getState().save.run.checkpoint, before.run.checkpoint);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run.checkpoint.seq, 0);
  storage.failSet = null;
  await controller.retrySave();
  const ok = await controller.confirmAction(intent);
  assert.equal(ok.status, 'ok', ok.reason);
  assert.equal(ok.save.run.checkpoint.seq, 1);
  assert.ok(ok.events.length > 0);
});

test('stale confirmations, delayed callbacks and duplicate taps are rejected', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  const first = partyIntent(controller.getState().save);
  const ok = await controller.confirmAction(first);
  assert.equal(ok.status, 'ok', ok.reason);
  const duplicate = await controller.confirmAction(first);
  assert.equal(duplicate.status, 'stale');
  assert.equal(controller.getState().save.run.checkpoint.seq, 1);
});

test('enemy turns persist with the same guarantees', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  let guard = 0;
  while (controller.getState().save.run.checkpoint.combatants
    .find((c) => c.slot === controller.getState().save.run.checkpoint.actorSlot).side !== 'enemy') {
    const confirmed = await controller.confirmAction(partyIntent(controller.getState().save));
    assert.equal(confirmed.status, 'ok', confirmed.reason);
    guard += 1;
    assert.ok(guard < 10);
  }
  const prepared = controller.prepareEnemyIntent();
  const delayed = clone(prepared.intent);
  const confirmed = await controller.confirmAction(prepared.intent);
  assert.equal(confirmed.status, 'ok', confirmed.reason);
  const late = await controller.confirmAction(delayed);
  assert.equal(late.status, 'stale');
});

test('guard persistence, expiry, consecutive turns and mid-turn suspension', async () => {
  const party = [{ id: 'hero', name: 'Hero', species: 'cat', hp: 20, maxHp: 36, attack: 10, defense: 2, speed: 11 }];
  const save = routeSave({
    party,
    stops: [[{ name: 'Sea wall', enemies: ['pandan'], loot: { seed: 1 } }], [{ name: 'Banyan court', enemies: ['banyan'], loot: { wood: 1 } }]],
  });
  save.party = ['hero'];
  const { controller, storage, locks } = await harness(save);
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  assert.equal(controller.getState().save.run.checkpoint.actorSlot, 0);
  const guarded = await controller.confirmAction(partyIntent(controller.getState().save, 'Guard'));
  assert.equal(guarded.status, 'ok', guarded.reason);
  assert.equal(guarded.save.run.checkpoint.combatants[0].guard, true);

  await controller.suspend();
  const restored = createRecoveryController({
    store: createSaveStore({ storage, locks, instanceId: 'a' }),
    createRunId: createRunIdFactory('resume'),
  });
  const loaded = await restored.load();
  assert.equal(loaded.mode, 'resume');
  assert.equal(loaded.save.run.checkpoint.combatants[0].guard, true);
  assert.deepEqual(loaded.events, []);

  const enemy = restored.prepareEnemyIntent();
  const afterEnemy = await restored.confirmAction(enemy.intent);
  assert.equal(afterEnemy.status, 'ok', afterEnemy.reason);
  const hero = afterEnemy.save.run.checkpoint.combatants.find((c) => c.slot === 0);
  if (afterEnemy.mode === 'resume') {
    assert.equal(hero.guard, false);
  }
});

test('special action interrupted during animation recovers the committed result', async () => {
  const party = [{ id: 'hero', name: 'Hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }];
  const save = routeSave({
    party,
    stops: [[{ enemies: ['pandan', 'mimosa'], loot: { seed: 1 } }], [{ enemies: ['banyan'], loot: { wood: 1 } }]],
  });
  save.party = ['hero'];
  const { controller, storage, locks } = await harness(save);
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 2 });
  const special = await controller.confirmAction(partyIntent(controller.getState().save, 'Flurry'));
  assert.equal(special.status, 'ok', special.reason);
  const committed = clone(special.save);
  const restored = createRecoveryController({
    store: createSaveStore({ storage, locks, instanceId: 'b' }),
    createRunId: createRunIdFactory('anim'),
  });
  const loaded = await restored.load();
  assert.equal(loaded.save.run.checkpoint.seq, committed.run.checkpoint.seq);
  assert.deepEqual(loaded.events, []);
});

test('victory and defeat remain unsettled until explicit acknowledgement', async () => {
  const win = await harness(routeSave());
  await win.controller.load();
  await win.controller.startBattle({ branch: 0, focus: 0 });
  await playBattle(win.controller);
  const pending = win.controller.getState();
  assert.equal(pending.mode, 'settle');
  assert.equal(pending.save.run.pending, true);
  assert.equal(pending.save.wins, 0);
  const ack = await win.controller.acknowledgeResult(requestFor(pending.save));
  assert.equal(ack.status, 'ok', ack.reason);
  assert.ok(ack.mode === 'route' || ack.mode === 'idle');

  const loseParty = livingParty().map((m) => ({ ...m, hp: 1, attack: 1, defense: 0 }));
  const loseSave = routeSave({
    party: loseParty,
    stops: [[{ enemies: ['banyan'], loot: { wood: 3 } }]],
  });
  const lose = await harness(loseSave);
  await lose.controller.load();
  await lose.controller.startBattle({ branch: 0, focus: 0 });
  await playBattle(lose.controller);
  const defeat = lose.controller.getState();
  assert.equal(defeat.mode, 'settle');
  assert.equal(defeat.save.run.checkpoint.result.outcome, 'defeat');
  assert.equal(defeat.save.run !== null, true);
});

test('failed settlement preserves the pending result and duplicate settlement is rejected', async () => {
  const { controller, storage } = await harness(routeSave());
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  await playBattle(controller);
  const pending = clone(controller.getState().save);
  storage.failSet = namedError('QuotaExceededError');
  const failed = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(failed.status, 'paused');
  assert.equal(controller.getState().mode, 'settle');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run.checkpoint.phase, 'result');
  storage.failSet = null;
  await controller.retrySave();
  const ok = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(ok.status, 'ok', ok.reason);
  const duplicate = await controller.acknowledgeResult(requestFor(pending));
  assert.ok(duplicate.status === 'rejected' || duplicate.status === 'stale' || duplicate.reason === 'already-settled');
});

test('final victory pays bag plus final encounter loot and preserves residents', async () => {
  const save = routeSave({
    step: 2,
    bag: { wood: 4, fibre: 1 },
    stops: expeditionStops(),
  });
  save.units['pigeon-1'].job = { resource: 'fibre', ends: 99 };
  save.units['otter-1'].equipment = 'claw';
  save.homes = { cat: 1, pigeon: 1, otter: 1 };
  const { controller } = await harness(save);
  await controller.load();
  const started = await controller.startBattle({ branch: 0, focus: 3 });
  assert.equal(started.status, 'ok', started.reason);
  await playBattle(controller);
  const pending = controller.getState().save;
  assert.equal(pending.run.checkpoint.result.outcome, 'victory');
  const ack = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(ack.status, 'ok', ack.reason);
  assert.equal(ack.mode, 'idle');
  assert.equal(ack.save.run, null);
  assert.equal(ack.save.wins, 1);
  assert.equal(ack.save.wallet.wood, 3 + 4 + 3);
  assert.equal(ack.save.wallet.fibre, 3 + 1 + 3);
  assert.equal(ack.save.units['pigeon-1'].job.resource, 'fibre');
  assert.equal(ack.save.units['otter-1'].equipment, 'claw');
  assert.equal(ack.save.homes.otter, 1);
  assert.equal(ack.save.units['pigeon-1'].cosmetic, 'flower');
});

test('intermediate victory adds loot to the expedition bag only', async () => {
  const { controller } = await harness(routeSave({ bag: { seed: 2 } }));
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  await playBattle(controller);
  const pending = controller.getState().save;
  assert.equal(pending.run.checkpoint.result.terminal, false);
  const ack = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(ack.status, 'ok', ack.reason);
  assert.equal(ack.mode, 'route');
  assert.equal(ack.save.run.step, 1);
  assert.equal(ack.save.run.bag.seed, 5);
  assert.equal(ack.save.wallet.wood, 3);
});

test('defeat pays 25 percent rounded down per material', async () => {
  const loseParty = livingParty().map((m) => ({ ...m, hp: 1, attack: 1, defense: 0 }));
  const save = routeSave({
    party: loseParty,
    bag: { wood: 5, fibre: 3, seed: 1, shell: 0 },
    stops: [[{ enemies: ['banyan'], loot: { wood: 9 } }]],
  });
  const { controller } = await harness(save);
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  await playBattle(controller);
  const pending = controller.getState().save;
  assert.equal(pending.run.checkpoint.result.outcome, 'defeat');
  const ack = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(ack.status, 'ok', ack.reason);
  assert.equal(ack.save.report.result, 'Defeat');
  assert.equal(ack.save.wallet.wood, 3 + 1);
  assert.equal(ack.save.wallet.fibre, 3 + 0);
  assert.equal(ack.save.wallet.seed, 4 + 0);
});

test('repeated reloads skip committed animations and keep the same state', async () => {
  const { controller, storage, locks } = await harness(routeSave());
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  await controller.confirmAction(partyIntent(controller.getState().save));
  const committed = clone(controller.getState().save);
  for (let i = 0; i < 3; i++) {
    const next = createRecoveryController({
      store: createSaveStore({ storage, locks, instanceId: `r${i}` }),
      createRunId: createRunIdFactory(`r${i}`),
    });
    const loaded = await next.load();
    assert.equal(loaded.mode, 'resume');
    assert.equal(loaded.save.run.checkpoint.id, committed.run.checkpoint.id);
    assert.deepEqual(loaded.events, []);
    await next.suspend();
  }
});

test('read-only second instance cannot mutate gameplay', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(routeSave()) });
  const locks = createMemoryLocks();
  const a = await harness(null, { storage, locks, instanceId: 'a' });
  await a.controller.load();
  const b = await harness(null, { storage, locks, instanceId: 'b' });
  const loaded = await b.controller.load();
  assert.equal(loaded.mode, 'route');
  const denied = await b.controller.startBattle({ branch: 0, focus: 0 });
  assert.equal(denied.status, 'rejected');
});

async function simulateExpedition({ interruptEveryAction }) {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(routeSave({ bag: {} })) });
  const locks = createMemoryLocks();
  let instance = 0;
  async function boot() {
    instance += 1;
    const store = createSaveStore({ storage, locks, instanceId: `sim-${instance}` });
    const controller = createRecoveryController({ store, createRunId: createRunIdFactory(`sim-${instance}`) });
    const loaded = await controller.load();
    return { store, controller, loaded };
  }

  let { controller } = await boot();
  const choices = [0, 0];
  let choiceIndex = 0;

  async function maybeInterrupt() {
    if (!interruptEveryAction) return;
    await controller.suspend();
    ({ controller } = await boot());
  }

  for (let stepGuard = 0; stepGuard < 200; stepGuard++) {
    const state = controller.getState();
    if (state.mode === 'idle') break;
    if (state.mode === 'route') {
      const stop = state.save.run.stops[state.save.run.step][0];
      if (!stop.enemies) {
        // Non-combat stops are outside this assignment. Release writer authority,
        // persist the advanced route, then reload through the controller.
        await controller.suspend();
        const store = createSaveStore({ storage, locks, instanceId: `adv-${instance}` });
        const acquired = await store.acquireWriter();
        assert.equal(acquired.status, 'acquired', acquired.reason);
        const read = store.read();
        const next = clone(read.save);
        next.run.step += 1;
        next.run.branch = null;
        next.run.pending = false;
        next.run.checkpoint = null;
        next.run.battleStart = null;
        const committed = await store.commit(read, next);
        assert.equal(committed.status, 'committed', committed.reason);
        await store.releaseWriter();
        ({ controller } = await boot());
        continue;
      }
      const started = await controller.startBattle({ branch: choices[choiceIndex] ?? 0, focus: 2 });
      assert.equal(started.status, 'ok', started.reason);
      choiceIndex += 1;
      await maybeInterrupt();
      continue;
    }
    if (state.mode === 'resume') {
      const actor = state.save.run.checkpoint.combatants.find((c) => c.slot === state.save.run.checkpoint.actorSlot);
      const intent = actor.side === 'enemy'
        ? controller.prepareEnemyIntent().intent
        : partyIntent(state.save);
      const confirmed = await controller.confirmAction(intent);
      assert.equal(confirmed.status, 'ok', confirmed.reason);
      await maybeInterrupt();
      continue;
    }
    if (state.mode === 'settle') {
      const ack = await controller.acknowledgeResult(requestFor(state.save));
      assert.equal(ack.status, 'ok', ack.reason);
      await maybeInterrupt();
      continue;
    }
    throw new Error(`unexpected mode ${state.mode} ${state.reason}`);
  }

  const finalSave = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(finalSave.run, null);
  assert.equal(finalSave.wins, 1);
  return finalSave;
}

test('uninterrupted and interrupted expeditions produce identical outcomes', async () => {
  const continuous = await simulateExpedition({ interruptEveryAction: false });
  const interrupted = await simulateExpedition({ interruptEveryAction: true });
  const strip = (save) => {
    const copy = clone(save);
    delete copy.rev;
    return copy;
  };
  assert.deepEqual(strip(interrupted), strip(continuous));
  assert.equal(continuous.wins, 1);
  assert.equal(continuous.run, null);
  assert.equal(continuous.units['pigeon-1'].cosmetic, 'flower');
  assert.equal(continuous.homes.pigeon, 1);
});

test('approved modules remain the combat and settlement authorities', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  const started = await controller.startBattle({ branch: 0, focus: 0 });
  const run = clone(routeSave().run);
  run.branch = 0;
  const independent = createBattleCheckpoint(run, { focus: 0 });
  assert.equal(independent.status, 'created', independent.reason);
  const resolved = resolveAction(started.save, partyIntent(started.save));
  assert.equal(resolved.status, 'resolved');
  await playBattle(controller);
  const pending = controller.getState().save;
  const settled = settleResult(pending, requestFor(pending));
  assert.equal(settled.status, 'committed');
});
