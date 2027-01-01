// Independent RA-04C tests for controller-owned ordinary camp mutations.
// Does not import or modify previously approved test files.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, SAVE_KEY } from '../ra-03f/storage.mjs';
import { createRecoveryController } from '../ra-03f/recovery-controller.mjs';
import { chooseEnemyIntent } from '../ra-03e/combat.mjs';
import {
  createMemoryStorage,
  createMemoryLocks,
  initialCamp,
  routeSave,
  legacyPendingSave,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
} from '../ra-03f/helpers.mjs';

function factoryCamp(extra = {}) {
  return {
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
    homes: { cat: 1, pigeon: 0, otter: 0 },
    units: { hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null } },
    party: ['hero'],
    run: null,
    count: 0,
    wins: 0,
    report: null,
    ...extra,
  };
}

async function harness(save, {
  instanceId = 'a',
  storage,
  locks,
  createInitialCamp = factoryCamp,
} = {}) {
  const mem = storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const lockApi = locks ?? createMemoryLocks();
  const store = createSaveStore({ storage: mem, locks: lockApi, instanceId });
  const controller = createRecoveryController({
    store,
    createRunId: createRunIdFactory(instanceId),
    createInitialCamp,
  });
  return { storage: mem, locks: lockApi, store, controller };
}

function campChange(controller, mutate, extra = {}) {
  const state = controller.getState();
  return controller.commitCampChange({
    generation: state.generation,
    rev: state.rev,
    mutate,
    ...extra,
  });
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

async function playBattle(controller) {
  for (let i = 0; i < 80; i++) {
    const state = controller.getState();
    if (state.mode === 'settle') return state;
    assert.equal(state.mode, 'resume', state.reason);
    const actor = state.save.run.checkpoint.combatants.find((c) => c.slot === state.save.run.checkpoint.actorSlot);
    const intent = actor.side === 'enemy'
      ? controller.prepareEnemyIntent().intent
      : partyIntent(state.save);
    const confirmed = await controller.confirmAction(intent);
    assert.equal(confirmed.status, 'ok', confirmed.reason);
  }
  throw new Error('battle did not finish');
}

test('first camp creation writes only after a confirmed missing key', async () => {
  const { controller, storage } = await harness(null);
  const loaded = await controller.load();
  assert.equal(loaded.status, 'missing');
  assert.equal(loaded.rev, 0);
  assert.equal(storage.getItem(SAVE_KEY), null);

  const created = await campChange(controller, (draft) => {
    draft.wallet.wood = 4;
  });
  assert.equal(created.status, 'ok', created.reason);
  assert.equal(created.mode, 'idle');
  assert.equal(created.save.wallet.wood, 4);
  assert.equal(created.save.rev, 1);
  assert.equal(created.rev, 1);
  const stored = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(stored.rev, 1);
  assert.equal(stored.wallet.wood, 4);
  assert.equal(stored.run, null);
});

test('missing storage is distinct from corrupted, inaccessible and future saves', async () => {
  const missing = await harness(null);
  assert.equal((await missing.controller.load()).status, 'missing');

  const malformedStorage = createMemoryStorage({ [SAVE_KEY]: '{bad' });
  const malformed = await harness(null, { storage: malformedStorage });
  const malformedLoad = await malformed.controller.load();
  assert.equal(malformedLoad.status, 'blocked');
  const malformedWrite = await campChange(malformed.controller, (draft) => {
    draft.wallet.wood = 9;
  });
  assert.equal(malformedWrite.status, 'blocked');
  assert.equal(malformedStorage.getItem(SAVE_KEY), '{bad');

  const invalidStorage = createMemoryStorage({
    [SAVE_KEY]: JSON.stringify({ wallet: {}, party: [], homes: {} }),
  });
  const invalid = await harness(null, { storage: invalidStorage });
  assert.equal((await invalid.controller.load()).status, 'blocked');
  const invalidWrite = await campChange(invalid.controller, (draft) => {
    draft.wallet.wood = 9;
  });
  assert.equal(invalidWrite.status, 'blocked');
  assert.equal(JSON.parse(invalidStorage.getItem(SAVE_KEY)).units, undefined);

  const inaccessibleStorage = createMemoryStorage();
  inaccessibleStorage.failGet = namedError('SecurityError');
  const inaccessible = await harness(null, { storage: inaccessibleStorage });
  const inaccessibleLoad = await inaccessible.controller.load();
  assert.equal(inaccessibleLoad.status, 'blocked');
  const inaccessibleWrite = await campChange(inaccessible.controller, (draft) => {
    draft.wallet.wood = 9;
  });
  assert.equal(inaccessibleWrite.status, 'blocked');
  inaccessibleStorage.failGet = null;
  assert.equal(inaccessibleStorage.getItem(SAVE_KEY), null);

  const futureSave = { ...initialCamp(), rev: 2, run: { checkpoint: { version: 4 } } };
  const future = await harness(futureSave);
  assert.equal((await future.controller.load()).mode, 'future');
  const futureWrite = await campChange(future.controller, (draft) => {
    draft.wallet.wood = 9;
  });
  assert.equal(futureWrite.status, 'future');
  assert.equal(JSON.parse(future.storage.getItem(SAVE_KEY)).rev, 2);
});

test('existing idle camp mutation persists through the controller', async () => {
  const save = { ...initialCamp(), rev: 2 };
  const { controller, storage } = await harness(save);
  await controller.load();
  const mutated = await campChange(controller, (draft) => {
    draft.wallet.seed += 2;
    draft.units.hero.level = 2;
  });
  assert.equal(mutated.status, 'ok', mutated.reason);
  assert.equal(mutated.mode, 'idle');
  assert.equal(mutated.save.wallet.seed, 6);
  assert.equal(mutated.save.units.hero.level, 2);
  assert.equal(mutated.save.rev, 3);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.seed, 6);
});

test('existing route mutation preserves the active expedition snapshot', async () => {
  const save = routeSave({ bag: { seed: 2 }, bonus: ['rest'] });
  const beforeRun = clone(save.run);
  const { controller } = await harness(save);
  await controller.load();
  assert.equal(controller.getState().mode, 'route');
  const mutated = await campChange(controller, (draft) => {
    draft.units['pigeon-1'].job = null;
    draft.wallet.seed += 2;
  });
  assert.equal(mutated.status, 'ok', mutated.reason);
  assert.equal(mutated.mode, 'route');
  assert.deepEqual(mutated.save.run, beforeRun);
  assert.equal(mutated.save.wallet.seed, 6);
  assert.equal(mutated.save.units['pigeon-1'].job, null);
});

test('ordinary camp edits preserve pigeon and otter residents, jobs, gear and homes', async () => {
  const save = { ...initialCamp(), rev: 4 };
  const { controller } = await harness(save);
  await controller.load();
  const mutated = await campChange(controller, (draft) => {
    draft.homes.cat = 2;
  });
  assert.equal(mutated.status, 'ok', mutated.reason);
  assert.equal(mutated.save.units['pigeon-1'].equipment, 'scarf');
  assert.equal(mutated.save.units['pigeon-1'].cosmetic, 'flower');
  assert.equal(mutated.save.units['pigeon-1'].job.resource, 'seed');
  assert.equal(mutated.save.units['otter-1'].equipment, 'claw');
  assert.equal(mutated.save.units['otter-1'].cosmetic, 'bandana');
  assert.equal(mutated.save.units['otter-1'].job.resource, 'wood');
  assert.equal(mutated.save.homes.pigeon, 1);
  assert.equal(mutated.save.homes.otter, 1);
  assert.deepEqual(mutated.save.party, ['hero', 'pigeon-1', 'otter-1']);
});

test('stale generation and stale revision are rejected', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 2 });
  const loaded = await controller.load();
  const staleGeneration = await controller.commitCampChange({
    generation: loaded.generation - 1,
    rev: loaded.rev,
    mutate: (draft) => { draft.wallet.wood = 8; },
  });
  assert.equal(staleGeneration.status, 'stale');
  assert.equal(staleGeneration.reason, 'session-invalid');

  const staleRevision = await controller.commitCampChange({
    generation: loaded.generation,
    rev: loaded.rev - 1,
    mutate: (draft) => { draft.wallet.wood = 8; },
  });
  assert.equal(staleRevision.status, 'stale');
  assert.equal(staleRevision.reason, 'stale-revision');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.wood, 3);

  const missingGeneration = await controller.commitCampChange({
    rev: loaded.rev,
    mutate: (draft) => { draft.wallet.wood = 8; },
  });
  assert.equal(missingGeneration.reason, 'generation-required');
  const missingRevision = await controller.commitCampChange({
    generation: loaded.generation,
    mutate: (draft) => { draft.wallet.wood = 8; },
  });
  assert.equal(missingRevision.reason, 'revision-required');
});

test('duplicate taps cannot apply the same camp change twice', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 1 });
  const loaded = await controller.load();
  const first = await controller.commitCampChange({
    generation: loaded.generation,
    rev: loaded.rev,
    mutate: (draft) => { draft.wallet.wood += 1; },
  });
  assert.equal(first.status, 'ok', first.reason);
  const duplicate = await controller.commitCampChange({
    generation: loaded.generation,
    rev: loaded.rev,
    mutate: (draft) => { draft.wallet.wood += 1; },
  });
  assert.equal(duplicate.status, 'stale');
  assert.equal(duplicate.reason, 'stale-revision');
  assert.equal(controller.getState().save.wallet.wood, 4);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.wood, 4);
});

test('simultaneous camp mutations cannot overwrite each other', async () => {
  const { controller } = await harness({ ...initialCamp(), rev: 1 });
  await controller.load();
  const state = controller.getState();
  const mutate = (draft) => { draft.wallet.fibre += 1; };
  const results = await Promise.all([
    controller.commitCampChange({ generation: state.generation, rev: state.rev, mutate }),
    controller.commitCampChange({ generation: state.generation, rev: state.rev, mutate }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['ok', 'rejected']);
  assert.equal(results.find((result) => result.status === 'rejected').reason, 'write-in-progress');
  assert.equal(controller.getState().save.wallet.fibre, 4);
  assert.equal(controller.getState().paused, false);
});

test('read-only instances cannot mutate camp', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify({ ...initialCamp(), rev: 2 }) });
  const locks = createMemoryLocks();
  const owner = await harness(null, { storage, locks, instanceId: 'owner' });
  await owner.controller.load();
  const reader = await harness(null, { storage, locks, instanceId: 'reader' });
  const loaded = await reader.controller.load();
  assert.equal(loaded.mode, 'idle');
  const denied = await campChange(reader.controller, (draft) => { draft.wallet.wood = 9; });
  assert.equal(denied.status, 'rejected');
  assert.equal(denied.reason, 'writer-not-owned');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.wood, 3);
});

test('failed writes preserve the previous save and require deliberate retry', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 2 });
  await controller.load();
  storage.failSet = namedError('QuotaExceededError');
  const failed = await campChange(controller, (draft) => { draft.wallet.wood = 9; });
  assert.equal(failed.status, 'paused');
  assert.equal(failed.reason, 'quota-exceeded');
  assert.equal(controller.getState().save.wallet.wood, 3);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.wood, 3);

  const blockedRetry = await campChange(controller, (draft) => { draft.wallet.wood = 9; });
  assert.equal(blockedRetry.status, 'paused');
  storage.failSet = null;
  await controller.retrySave();
  const retried = await campChange(controller, (draft) => { draft.wallet.wood = 9; });
  assert.equal(retried.status, 'ok', retried.reason);
  assert.equal(retried.save.wallet.wood, 9);
  assert.equal(retried.save.rev, 3);
});

test('uncertain write reconciliation requires authoritative reload', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 2 });
  await controller.load();
  const rendered = controller.getState();
  storage.failGetAfterSet = true;
  const uncertain = await campChange(controller, (draft) => { draft.wallet.wood = 7; });
  assert.equal(uncertain.status, 'halted');
  storage.failGetAfterSet = false;
  storage.failGet = null;
  assert.equal((await controller.retrySave()).status, 'halted');
  const stillHalted = await controller.commitCampChange({
    generation: rendered.generation,
    rev: rendered.rev,
    mutate: (draft) => { draft.wallet.wood = 7; },
  });
  assert.equal(stillHalted.status, 'halted');
  const restored = await controller.load();
  assert.equal(restored.save.wallet.wood, 7);
  assert.equal(restored.save.rev, 3);
  const stale = await controller.commitCampChange({
    generation: rendered.generation,
    rev: rendered.rev,
    mutate: (draft) => { draft.wallet.wood = 8; },
  });
  assert.equal(stale.status, 'stale');
});

test('throwing mutation callbacks leave the save and controller usable', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 2 });
  await controller.load();
  const thrown = await campChange(controller, () => {
    throw new Error('camp-edit-failed');
  });
  assert.equal(thrown.status, 'invalid');
  assert.equal(thrown.reason, 'mutation-threw');
  assert.equal(controller.getState().save.wallet.wood, 3);
  assert.equal(controller.getState().paused, false);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).rev, 2);
  const recovered = await campChange(controller, (draft) => { draft.wallet.wood = 5; });
  assert.equal(recovered.status, 'ok', recovered.reason);
});

test('asynchronous mutation callbacks are rejected', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 2 });
  await controller.load();
  const asyncMutate = await campChange(controller, async (draft) => {
    draft.wallet.wood = 9;
    return draft;
  });
  assert.equal(asyncMutate.status, 'invalid');
  assert.equal(asyncMutate.reason, 'async-mutation-rejected');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.wood, 3);

  const thenable = await campChange(controller, (draft) => {
    draft.wallet.wood = 9;
    return { then(resolve) { resolve(draft); } };
  });
  assert.equal(thenable.reason, 'async-mutation-rejected');
  assert.equal(controller.getState().paused, false);
});

test('invalid proposed states are rejected without writing', async () => {
  const { controller, storage } = await harness({ ...initialCamp(), rev: 2 });
  await controller.load();
  const invalid = await campChange(controller, (draft) => {
    draft.wallet.wood = -1;
  });
  assert.equal(invalid.status, 'invalid');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).wallet.wood, 3);

  const notObject = await campChange(controller, () => 'nope');
  assert.equal(notObject.reason, 'proposed-not-object');

  const revisionOwned = await campChange(controller, (draft) => {
    draft.rev = 99;
    draft.wallet.wood = 4;
  });
  assert.equal(revisionOwned.reason, 'revision-not-owned');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).rev, 2);
});

test('ordinary camp edits cannot bypass combat or result checkpoints', async () => {
  const retry = await harness(legacyPendingSave());
  await retry.controller.load();
  assert.equal(retry.controller.getState().mode, 'retry');
  const retryEdit = await campChange(retry.controller, (draft) => { draft.wallet.wood = 9; });
  assert.equal(retryEdit.status, 'rejected');
  assert.equal(retryEdit.reason, 'camp-mutation-forbidden');
  assert.equal(retry.controller.getState().save.run.pending, true);

  const combat = await harness(routeSave());
  await combat.controller.load();
  const started = await combat.controller.startBattle({ branch: 0, focus: 0 });
  assert.equal(started.mode, 'resume');
  const resumeEdit = await campChange(combat.controller, (draft) => { draft.wallet.wood = 9; });
  assert.equal(resumeEdit.status, 'rejected');
  assert.equal(resumeEdit.reason, 'camp-mutation-forbidden');
  assert.equal(combat.controller.getState().save.run.checkpoint.seq, 0);

  await playBattle(combat.controller);
  assert.equal(combat.controller.getState().mode, 'settle');
  const settleEdit = await campChange(combat.controller, (draft) => {
    draft.wallet.wood = 99;
    draft.run = null;
  });
  assert.equal(settleEdit.status, 'rejected');
  assert.equal(settleEdit.reason, 'camp-mutation-forbidden');
  assert.equal(combat.controller.getState().mode, 'settle');
  assert.equal(combat.controller.getState().save.wins, 0);

  const idle = await harness({ ...initialCamp(), rev: 1 });
  await idle.controller.load();
  const rewriteRun = await campChange(idle.controller, (draft) => {
    draft.run = routeSave().run;
  });
  assert.equal(rewriteRun.status, 'invalid');
  assert.equal(rewriteRun.reason, 'protected-run-changed');
  assert.equal(idle.controller.getState().save.run, null);

  const route = await harness(routeSave());
  await route.controller.load();
  const checkpointWrite = await campChange(route.controller, (draft) => {
    draft.run.pending = true;
    draft.run.branch = 0;
    draft.run.checkpoint = { version: 1 };
  });
  assert.equal(checkpointWrite.status, 'invalid');
  assert.equal(checkpointWrite.reason, 'protected-run-changed');
  assert.equal(route.controller.getState().save.run.pending, false);
  assert.equal(route.controller.getState().save.run.checkpoint, null);
});

test('frozen inputs are not mutated and unknown compatible fields survive', async () => {
  const frozenFactory = deepFreeze(factoryCamp({ extraField: { keep: true }, birdForm: 'leaf' }));
  const missing = await harness(null, { createInitialCamp: () => frozenFactory });
  await missing.controller.load();
  const created = await missing.controller.commitCampChange(deepFreeze({
    generation: missing.controller.getState().generation,
    rev: missing.controller.getState().rev,
    mutate: (draft) => { draft.wallet.shell = 1; },
  }));
  assert.equal(created.status, 'ok', created.reason);
  assert.equal(frozenFactory.wallet.shell, 0);
  assert.deepEqual(created.save.extraField, { keep: true });
  assert.equal(created.save.birdForm, 'leaf');

  const save = { ...initialCamp(), rev: 2, extraField: { keep: true }, birdForm: 'leaf' };
  const idle = await harness(save);
  await idle.controller.load();
  const mutated = await idle.controller.commitCampChange(deepFreeze({
    generation: idle.controller.getState().generation,
    rev: idle.controller.getState().rev,
    mutate: (draft) => { draft.wallet.wood = 5; },
  }));
  assert.equal(mutated.status, 'ok', mutated.reason);
  assert.deepEqual(mutated.save.extraField, { keep: true });
  assert.equal(mutated.save.birdForm, 'leaf');
  assert.equal(save.wallet.wood, 3);
});

test('suspension invalidates old camp controls until reacquisition', async () => {
  const { controller } = await harness({ ...initialCamp(), rev: 2 });
  const loaded = await controller.load();
  await controller.suspend();
  const suspended = await controller.commitCampChange({
    generation: loaded.generation,
    rev: loaded.rev,
    mutate: (draft) => { draft.wallet.wood = 9; },
  });
  assert.ok(suspended.status === 'stale' || suspended.status === 'rejected');

  const resumed = await controller.resume();
  assert.equal(resumed.mode, 'idle');
  const oldControl = await controller.commitCampChange({
    generation: loaded.generation,
    rev: loaded.rev,
    mutate: (draft) => { draft.wallet.wood = 9; },
  });
  assert.equal(oldControl.status, 'stale');
  assert.equal(oldControl.reason, 'session-invalid');
  const fresh = await campChange(controller, (draft) => { draft.wallet.wood = 6; });
  assert.equal(fresh.status, 'ok', fresh.reason);
  assert.equal(fresh.save.wallet.wood, 6);
});

test('JSON reload after a successful mutation restores the committed camp', async () => {
  const { controller, storage, locks } = await harness({ ...initialCamp(), rev: 2 });
  await controller.load();
  const mutated = await campChange(controller, (draft) => {
    draft.wallet.fibre = 8;
    draft.units['otter-1'].level = 3;
  });
  assert.equal(mutated.status, 'ok', mutated.reason);
  const raw = storage.getItem(SAVE_KEY);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.wallet.fibre, 8);
  assert.equal(parsed.units['otter-1'].level, 3);
  assert.equal(parsed.rev, 3);

  await controller.suspend();
  const restored = createRecoveryController({
    store: createSaveStore({ storage, locks, instanceId: 'reload' }),
    createRunId: createRunIdFactory('reload'),
    createInitialCamp: factoryCamp,
  });
  const loaded = await restored.load();
  assert.equal(loaded.mode, 'idle');
  assert.equal(loaded.save.wallet.fibre, 8);
  assert.equal(loaded.save.units['otter-1'].level, 3);
  assert.equal(loaded.save.units['pigeon-1'].cosmetic, 'flower');
  assert.equal(loaded.rev, 3);
});

test('blocked saves stay blocked and first creation still needs an injected factory', async () => {
  const blocked = await harness({
    ...initialCamp(),
    rev: 1,
    wallet: { wood: -1, fibre: 0, seed: 0, shell: 0 },
  });
  assert.equal((await blocked.controller.load()).mode, 'blocked');
  const blockedEdit = await campChange(blocked.controller, (draft) => { draft.wallet.wood = 1; });
  assert.equal(blockedEdit.status, 'blocked');

  const missingStorage = createMemoryStorage();
  const missingStore = createSaveStore({
    storage: missingStorage,
    locks: createMemoryLocks(),
    instanceId: 'nofactory',
  });
  const missingController = createRecoveryController({
    store: missingStore,
    createRunId: createRunIdFactory('nofactory'),
  });
  await missingController.load();
  const noFactory = await campChange(missingController, (draft) => { draft.wallet.wood = 1; });
  assert.equal(noFactory.status, 'invalid');
  assert.equal(noFactory.reason, 'initial-camp-factory-required');
  assert.equal(missingStorage.getItem(SAVE_KEY), null);
});

test('settlement still requires acknowledgeResult after a protected camp rejection', async () => {
  const { controller } = await harness(routeSave());
  await controller.load();
  await controller.startBattle({ branch: 0, focus: 0 });
  await playBattle(controller);
  const pending = controller.getState().save;
  const rejected = await campChange(controller, (draft) => { draft.report = null; });
  assert.equal(rejected.reason, 'camp-mutation-forbidden');
  const ack = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(ack.status, 'ok', ack.reason);
});
