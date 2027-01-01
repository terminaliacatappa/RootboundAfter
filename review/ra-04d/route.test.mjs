// Independent RA-04D tests for controller-owned expedition route transitions.
// Does not import or modify previously approved test files.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  departExpedition,
  visitRouteStop,
  retreatExpedition,
  dismissExpeditionReport,
  campPartyEligible,
} from './route.mjs';
import {
  expeditionCamp,
  sampleItinerary,
  restOnlyItinerary,
  finalRestItinerary,
  createBuilders,
  harness,
  routeCall,
  playBattle,
  requestFor,
  reloadFromStorage,
  clone,
  deepFreeze,
  namedError,
  SAVE_KEY,
  partySnapshot,
} from './helpers.mjs';

function stored(storage) {
  return JSON.parse(storage.getItem(SAVE_KEY));
}

async function loadedHarness(save = expeditionCamp(), options) {
  const ctx = await harness(save, options);
  const loaded = await ctx.controller.load();
  return { ...ctx, loaded };
}

async function depart(controller) {
  const result = await routeCall(controller, 'departExpedition');
  assert.equal(result.status, 'ok', result.reason);
  return result;
}

test('successful departure snapshots the party and itinerary once', async () => {
  const save = expeditionCamp({ report: { result: 'Retreat', loot: { wood: 1 }, steps: 1 } });
  const { controller, storage, builders } = await loadedHarness(save);
  const departed = await depart(controller);
  assert.equal(departed.mode, 'route');
  assert.equal(departed.save.count, 1);
  assert.equal(departed.save.report, null);
  assert.equal(departed.save.run.step, 0);
  assert.equal(departed.save.run.pending, false);
  assert.deepEqual(departed.save.run.bag, {});
  assert.deepEqual(departed.save.run.bonus, []);
  assert.equal(departed.save.run.id, undefined);
  assert.equal(Object.hasOwn(departed.save.run, 'id'), false);
  assert.deepEqual(departed.save.run.party.map((m) => m.id), ['hero', 'kaya']);
  assert.equal(departed.save.run.party[0].hp, 36);
  assert.deepEqual(departed.save.run.stops, sampleItinerary());
  assert.equal(builders.calls.snapshot, 1);
  assert.equal(builders.calls.itinerary, 1);
  assert.deepEqual(stored(storage).run.stops, sampleItinerary());
  assert.equal(stored(storage).rev, 2);
});

test('departure with an existing run is rejected', async () => {
  const { controller, storage } = await loadedHarness();
  await depart(controller);
  const before = storage.getItem(SAVE_KEY);
  const again = await routeCall(controller, 'departExpedition');
  assert.equal(again.status, 'rejected');
  assert.equal(again.reason, 'run-already-active');
  assert.equal(storage.getItem(SAVE_KEY), before);
});

test('failed departure preserves the camp and a deliberate retry reuses the itinerary', async () => {
  const { controller, storage, builders } = await loadedHarness();
  storage.failSet = namedError('QuotaExceededError');
  const failed = await routeCall(controller, 'departExpedition');
  assert.equal(failed.status, 'paused');
  assert.equal(failed.reason, 'quota-exceeded');
  assert.equal(controller.getState().save.run, null);
  assert.equal(controller.getState().save.count, 0);
  assert.equal(stored(storage).run, null);
  assert.equal(builders.calls.itinerary, 1);

  const blocked = await routeCall(controller, 'departExpedition');
  assert.equal(blocked.status, 'paused');
  storage.failSet = null;
  await controller.retrySave();
  const retried = await routeCall(controller, 'departExpedition');
  assert.equal(retried.status, 'ok', retried.reason);
  assert.equal(retried.save.count, 1);
  assert.equal(builders.calls.itinerary, 1);
  assert.equal(builders.calls.snapshot, 1);
  assert.deepEqual(retried.save.run.stops, sampleItinerary());
});

test('party snapshot is preserved after later camp edits are impossible during the run', async () => {
  const { controller } = await loadedHarness();
  const departed = await depart(controller);
  const snapshot = clone(departed.save.run.party);
  const state = controller.getState();
  const edited = await controller.commitCampChange({
    generation: state.generation,
    rev: state.rev,
    mutate: (draft) => {
      draft.units.hero.level = 4;
      draft.wallet.seed += 1;
    },
  });
  assert.equal(edited.status, 'ok', edited.reason);
  assert.deepEqual(edited.save.run.party, snapshot);
  assert.equal(edited.save.units.hero.level, 4);
});

test('valid branch zero visits a non-combat stop', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(visited.status, 'ok', visited.reason);
  assert.equal(visited.mode, 'route');
  assert.equal(visited.save.run.step, 1);
  assert.deepEqual(visited.save.run.bag, { shell: 2, seed: 2 });
});

test('invalid step and branch are rejected', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller, storage } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const before = storage.getItem(SAVE_KEY);

  const staleStep = await routeCall(controller, 'visitRouteStop', { step: 1, branch: 0 });
  assert.equal(staleStep.status, 'stale');
  assert.equal(staleStep.reason, 'step-mismatch');

  const badBranch = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 9 });
  assert.equal(badBranch.status, 'invalid');
  assert.equal(badBranch.reason, 'branch-out-of-route');

  const missingStep = await routeCall(controller, 'visitRouteStop', { branch: 0 });
  assert.equal(missingStep.reason, 'step-required');
  const missingBranch = await routeCall(controller, 'visitRouteStop', { step: 0 });
  assert.equal(missingBranch.reason, 'branch-required');
  assert.equal(storage.getItem(SAVE_KEY), before);
});

test('combat routes are rejected by the visit method', async () => {
  const { controller, storage } = await loadedHarness();
  await depart(controller);
  const before = storage.getItem(SAVE_KEY);
  const combat = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(combat.status, 'rejected');
  assert.equal(combat.reason, 'combat-route');
  assert.equal(storage.getItem(SAVE_KEY), before);
});

test('non-combat loot is added from the saved route only', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const override = await routeCall(controller, 'visitRouteStop', {
    step: 0,
    branch: 0,
    loot: { wood: 99 },
  });
  assert.equal(override.reason, 'caller-route-override-forbidden');

  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 1 });
  assert.equal(visited.status, 'ok', visited.reason);
  assert.deepEqual(visited.save.run.bag, { seed: 2, shell: 1 });
});

test('healing uses camp rounding and caps at maximum HP', async () => {
  const builders = createBuilders({
    itinerary: restOnlyItinerary,
    snapshot: (save) => partySnapshot(save).map((member) => ({ ...member, hp: 30, maxHp: 36 })),
  });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 1 });
  assert.equal(visited.status, 'ok', visited.reason);
  // camp.js: Math.min(maxHp, hp + Math.ceil(maxHp * heal)) with heal 0.35
  assert.equal(visited.save.run.party[0].hp, 36);
});

test('rest stops revive a downed companion', async () => {
  const builders = createBuilders({
    itinerary: restOnlyItinerary,
    snapshot: (save) => partySnapshot(save).map((member) => ({ ...member, hp: 0, maxHp: 36 })),
  });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 1 });
  assert.equal(visited.status, 'ok', visited.reason);
  assert.equal(visited.save.run.party[0].hp, Math.ceil(36 * 0.35));
});

test('speed, attack and defence boosts apply once and keep descriptions', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);

  const speed = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 1 });
  assert.equal(speed.status, 'ok', speed.reason);
  assert.equal(speed.save.run.party[0].speed, 20);
  assert.deepEqual(speed.save.run.bonus, ['+2 speed']);

  const spring = await routeCall(controller, 'visitRouteStop', { step: 1, branch: 0 });
  assert.equal(spring.status, 'ok', spring.reason);
  assert.equal(spring.save.run.party[0].hp, 36);

  const defence = await routeCall(controller, 'visitRouteStop', { step: 2, branch: 0 });
  assert.equal(defence.status, 'ok', defence.reason);
  assert.equal(defence.mode, 'idle');
  assert.equal(defence.save.report.result, 'Clear');
  assert.equal(defence.save.run, null);

  const attackBuilders = createBuilders({
    itinerary: () => [[{ name: 'Salt garden', heal: 0.30, boost: 'attack', amount: 2, loot: { shell: 1 } }]],
  });
  const attackRun = await loadedHarness(expeditionCamp(), { builders: attackBuilders });
  await depart(attackRun.controller);
  const attack = await routeCall(attackRun.controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(attack.status, 'ok', attack.reason);
  assert.equal(attack.save.report.result, 'Clear');
});

test('duplicate visits of the same stop are rejected', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller, storage } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const first = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(first.status, 'ok', first.reason);
  const duplicate = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(duplicate.status, 'stale');
  assert.equal(duplicate.reason, 'step-mismatch');
  assert.equal(stored(storage).run.step, 1);
  assert.deepEqual(stored(storage).run.bag, { shell: 2, seed: 2 });
});

test('retreat credits 50 percent rounded down per material', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const save = expeditionCamp({
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
  });
  const { controller } = await loadedHarness(save, { builders });
  await depart(controller);
  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(visited.status, 'ok', visited.reason);
  // bag is { shell: 2, seed: 2 }; 50% floor is 1 each. Unvisited spring loot is not added.
  const retreated = await routeCall(controller, 'retreatExpedition');
  assert.equal(retreated.status, 'ok', retreated.reason);
  assert.equal(retreated.mode, 'idle');
  assert.equal(retreated.save.run, null);
  assert.equal(retreated.save.wins, 0);
  assert.equal(retreated.save.report.result, 'Retreat');
  assert.equal(retreated.save.report.steps, 1);
  assert.deepEqual(retreated.save.report.loot, { shell: 1, seed: 1 });
  assert.equal(retreated.save.wallet.shell, 1);
  assert.equal(retreated.save.wallet.seed, 5);
  assert.equal(retreated.save.wallet.fibre, 3);
});

test('final non-combat Clear credits the full bag and records the step count', async () => {
  const builders = createBuilders({ itinerary: finalRestItinerary });
  const { controller, storage, locks } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const first = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(first.status, 'ok', first.reason);
  const cleared = await routeCall(controller, 'visitRouteStop', { step: 1, branch: 0 });
  assert.equal(cleared.status, 'ok', cleared.reason);
  assert.equal(cleared.mode, 'idle');
  assert.equal(cleared.save.run, null);
  assert.equal(cleared.save.wins, 1);
  assert.equal(cleared.save.report.result, 'Clear');
  assert.equal(cleared.save.report.steps, 2);
  assert.deepEqual(cleared.save.report.loot, { shell: 2, seed: 2, fibre: 1 });
  assert.equal(cleared.save.wallet.shell, 2);
  assert.equal(cleared.save.wallet.seed, 6);
  assert.equal(cleared.save.wallet.fibre, 4);

  await controller.suspend();
  const restored = await reloadFromStorage(storage, locks, builders, 'reload-clear');
  assert.equal(restored.loaded.mode, 'idle');
  assert.equal(restored.loaded.save.run, null);
  assert.equal(restored.loaded.save.wins, 1);
  assert.equal(restored.loaded.save.report.result, 'Clear');
  assert.equal(restored.loaded.save.report.steps, 2);
});

test('report dismissal never awards loot or recreates a run', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  const retreated = await routeCall(controller, 'retreatExpedition');
  const wallet = clone(retreated.save.wallet);
  const wins = retreated.save.wins;
  const dismissed = await routeCall(controller, 'dismissExpeditionReport');
  assert.equal(dismissed.status, 'ok', dismissed.reason);
  assert.equal(dismissed.save.report, null);
  assert.equal(dismissed.save.run, null);
  assert.deepEqual(dismissed.save.wallet, wallet);
  assert.equal(dismissed.save.wins, wins);

  const repeated = await routeCall(controller, 'dismissExpeditionReport');
  assert.equal(repeated.status, 'rejected');
  assert.equal(repeated.reason, 'no-report');
  assert.equal(controller.getState().save.run, null);
  assert.deepEqual(controller.getState().save.wallet, wallet);
});

test('failed retreat and Clear writes preserve the last committed save', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const retreatCase = await loadedHarness(expeditionCamp(), { builders });
  await depart(retreatCase.controller);
  await routeCall(retreatCase.controller, 'visitRouteStop', { step: 0, branch: 0 });
  const beforeRetreat = retreatCase.storage.getItem(SAVE_KEY);
  retreatCase.storage.failSet = namedError('QuotaExceededError');
  const failedRetreat = await routeCall(retreatCase.controller, 'retreatExpedition');
  assert.equal(failedRetreat.status, 'paused');
  assert.equal(retreatCase.storage.getItem(SAVE_KEY), beforeRetreat);
  assert.equal(retreatCase.controller.getState().save.run.step, 1);
  retreatCase.storage.failSet = null;
  await retreatCase.controller.retrySave();
  const retriedRetreat = await routeCall(retreatCase.controller, 'retreatExpedition');
  assert.equal(retriedRetreat.status, 'ok', retriedRetreat.reason);

  const clearBuilders = createBuilders({ itinerary: finalRestItinerary });
  const clearCase = await loadedHarness(expeditionCamp(), { builders: clearBuilders });
  await depart(clearCase.controller);
  await routeCall(clearCase.controller, 'visitRouteStop', { step: 0, branch: 0 });
  const beforeClear = clearCase.storage.getItem(SAVE_KEY);
  clearCase.storage.failSet = namedError('QuotaExceededError');
  const failedClear = await routeCall(clearCase.controller, 'visitRouteStop', { step: 1, branch: 0 });
  assert.equal(failedClear.status, 'paused');
  assert.equal(clearCase.storage.getItem(SAVE_KEY), beforeClear);
  assert.equal(clearCase.controller.getState().save.wins, 0);
  assert.equal(clearCase.controller.getState().save.run.step, 1);
  clearCase.storage.failSet = null;
  await clearCase.controller.retrySave();
  const retriedClear = await routeCall(clearCase.controller, 'visitRouteStop', { step: 1, branch: 0 });
  assert.equal(retriedClear.status, 'ok', retriedClear.reason);
  assert.equal(retriedClear.save.wins, 1);
});

test('pending battles block route transitions', async () => {
  const { controller, storage } = await loadedHarness();
  await depart(controller);
  const started = await controller.startBattle({ branch: 0, focus: 2 });
  assert.equal(started.status, 'ok', started.reason);
  const before = storage.getItem(SAVE_KEY);

  for (const [method, extra] of [
    ['visitRouteStop', { step: 0, branch: 0 }],
    ['retreatExpedition', {}],
    ['departExpedition', {}],
    ['dismissExpeditionReport', {}],
  ]) {
    const blocked = await routeCall(controller, method, extra);
    assert.equal(blocked.status, 'rejected', method);
    assert.equal(blocked.reason, 'pending-combat', method);
  }
  assert.equal(storage.getItem(SAVE_KEY), before);
  assert.equal(controller.getState().mode, 'resume');
});

test('settlement receipts and legacy pigeon and otter residents survive route writes', async () => {
  const receipts = [{
    resultId: 'old:s0:b0:a1:r1',
    runId: 'old',
    encounterKey: 'old:s0:b0',
    attempt: 1,
    outcome: 'victory',
    terminal: true,
  }];
  const save = expeditionCamp({
    settlementReceipts: receipts,
    birdForm: 'leaf',
    extraField: { keep: true },
  });
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(save, { builders });
  await depart(controller);
  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(visited.status, 'ok', visited.reason);
  const retreated = await routeCall(controller, 'retreatExpedition');
  assert.equal(retreated.status, 'ok', retreated.reason);
  assert.deepEqual(retreated.save.settlementReceipts, receipts);
  assert.equal(retreated.save.units['pigeon-1'].equipment, 'scarf');
  assert.equal(retreated.save.units['pigeon-1'].cosmetic, 'flower');
  assert.equal(retreated.save.units['pigeon-1'].job.resource, 'seed');
  assert.equal(retreated.save.units['otter-1'].equipment, 'claw');
  assert.equal(retreated.save.units['otter-1'].cosmetic, 'bandana');
  assert.equal(retreated.save.units['otter-1'].job.resource, 'wood');
  assert.equal(retreated.save.homes.pigeon, 1);
  assert.equal(retreated.save.homes.otter, 1);
  assert.equal(retreated.save.birdForm, 'leaf');
  assert.deepEqual(retreated.save.extraField, { keep: true });
  assert.deepEqual(retreated.save.party, ['hero', 'kaya']);
});

test('retreat applies the existing cats-and-visitor party filter', async () => {
  const save = expeditionCamp({ party: ['hero', 'kaya'] });
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(save, { builders });
  await depart(controller);
  const retreated = await routeCall(controller, 'retreatExpedition');
  assert.equal(retreated.status, 'ok', retreated.reason);
  assert.deepEqual(retreated.save.party, ['hero', 'kaya']);
  assert.equal(campPartyEligible('hero'), true);
  assert.equal(campPartyEligible('visitor'), true);
  assert.equal(campPartyEligible('guava'), false);
  assert.equal(campPartyEligible('kelp'), false);
});

test('frozen inputs are not mutated', async () => {
  const save = deepFreeze(expeditionCamp({ extraField: { keep: true } }));
  const { controller } = await loadedHarness(clone(save));
  const options = deepFreeze({
    generation: controller.getState().generation,
    rev: controller.getState().rev,
  });
  const departed = await controller.departExpedition(options);
  assert.equal(departed.status, 'ok', departed.reason);
  assert.equal(save.run, null);
  assert.equal(save.count, 0);

  const visit = deepFreeze({
    generation: controller.getState().generation,
    rev: controller.getState().rev,
    step: 0,
    branch: 0,
  });
  const combat = await controller.visitRouteStop(visit);
  assert.equal(combat.reason, 'combat-route');
  assert.equal(controller.getState().save.run.step, 0);
});

test('arithmetic overflow is rejected without writing', async () => {
  const builders = createBuilders({
    itinerary: () => [[{ name: 'Sandbar', loot: { wood: 1 } }]],
  });
  const overflowSave = expeditionCamp({
    count: 1,
    run: {
      step: 0,
      pending: false,
      party: partySnapshot({ party: ['hero'] }),
      bag: { wood: Number.MAX_SAFE_INTEGER },
      bonus: [],
      stops: [[{ name: 'Sandbar', loot: { wood: 1 } }]],
    },
  });
  const overflow = await loadedHarness(overflowSave, { builders });
  const beforeOverflow = overflow.storage.getItem(SAVE_KEY);
  const visited = await routeCall(overflow.controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(visited.status, 'invalid');
  assert.equal(visited.reason, 'overflow');
  assert.equal(overflow.storage.getItem(SAVE_KEY), beforeOverflow);

  const walletSave = expeditionCamp({
    wallet: { wood: Number.MAX_SAFE_INTEGER, fibre: 0, seed: 0, shell: 0 },
    count: 1,
    run: {
      step: 0,
      pending: false,
      party: partySnapshot({ party: ['hero'] }),
      bag: { wood: 2 },
      bonus: [],
      stops: restOnlyItinerary(),
    },
  });
  const walletOverflow = await loadedHarness(walletSave, { builders: createBuilders({ itinerary: restOnlyItinerary }) });
  const failedRetreat = await routeCall(walletOverflow.controller, 'retreatExpedition');
  assert.equal(failedRetreat.status, 'invalid');
  assert.equal(failedRetreat.reason, 'overflow');
});

test('stale generation and revision are rejected', async () => {
  const { controller, storage, loaded } = await loadedHarness();
  const staleGeneration = await controller.departExpedition({
    generation: loaded.generation - 1,
    rev: loaded.rev,
  });
  assert.equal(staleGeneration.status, 'stale');
  assert.equal(staleGeneration.reason, 'session-invalid');

  const staleRevision = await controller.departExpedition({
    generation: loaded.generation,
    rev: loaded.rev - 1,
  });
  assert.equal(staleRevision.status, 'stale');
  assert.equal(staleRevision.reason, 'stale-revision');

  const missingGeneration = await controller.departExpedition({ rev: loaded.rev });
  assert.equal(missingGeneration.reason, 'generation-required');
  const missingRevision = await controller.departExpedition({ generation: loaded.generation });
  assert.equal(missingRevision.reason, 'revision-required');
  assert.equal(stored(storage).run, null);
});

test('concurrent route transitions cannot both commit', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  const state = controller.getState();
  const results = await Promise.all([
    controller.visitRouteStop({ generation: state.generation, rev: state.rev, step: 0, branch: 0 }),
    controller.visitRouteStop({ generation: state.generation, rev: state.rev, step: 0, branch: 1 }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['ok', 'rejected']);
  assert.equal(results.find((result) => result.status === 'rejected').reason, 'write-in-progress');
  assert.equal(controller.getState().save.run.step, 1);
});

test('JSON reload after each route operation restores the committed save', async () => {
  const builders = createBuilders({ itinerary: restOnlyItinerary });
  const ctx = await loadedHarness(expeditionCamp(), { builders });
  await depart(ctx.controller);
  await ctx.controller.suspend();
  let restored = await reloadFromStorage(ctx.storage, ctx.locks, builders, 'reload-depart');
  assert.equal(restored.loaded.mode, 'route');
  assert.equal(restored.loaded.save.run.step, 0);
  assert.equal(restored.loaded.save.run.id, undefined);

  const visited = await routeCall(restored.controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(visited.status, 'ok', visited.reason);
  await restored.controller.suspend();
  restored = await reloadFromStorage(ctx.storage, ctx.locks, builders, 'reload-visit');
  assert.equal(restored.loaded.save.run.step, 1);

  const retreated = await routeCall(restored.controller, 'retreatExpedition');
  assert.equal(retreated.status, 'ok', retreated.reason);
  await restored.controller.suspend();
  restored = await reloadFromStorage(ctx.storage, ctx.locks, builders, 'reload-retreat');
  assert.equal(restored.loaded.mode, 'idle');
  assert.equal(restored.loaded.save.report.result, 'Retreat');

  const dismissed = await routeCall(restored.controller, 'dismissExpeditionReport');
  assert.equal(dismissed.status, 'ok', dismissed.reason);
  await restored.controller.suspend();
  restored = await reloadFromStorage(ctx.storage, ctx.locks, builders, 'reload-dismiss');
  assert.equal(restored.loaded.save.report, null);
  assert.equal(restored.loaded.save.run, null);
});

test('Focus fields on a party snapshot are preserved and never defaulted', async () => {
  const builders = createBuilders({
    itinerary: restOnlyItinerary,
    snapshot: (save) => partySnapshot(save).map((member) => ({ ...member, focus: 3 })),
  });
  const { controller } = await loadedHarness(expeditionCamp(), { builders });
  const departed = await depart(controller);
  assert.equal(departed.save.run.party[0].focus, 3);
  const visited = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 1 });
  assert.equal(visited.status, 'ok', visited.reason);
  assert.equal(visited.save.run.party[0].focus, 3);

  const plain = createBuilders({ itinerary: restOnlyItinerary });
  const noFocus = await loadedHarness(expeditionCamp(), { builders: plain });
  const plainDepart = await depart(noFocus.controller);
  assert.equal(Object.hasOwn(plainDepart.save.run.party[0], 'focus'), false);
});

test('ordinary camp edits still cannot depart or dismiss a report', async () => {
  const { controller } = await loadedHarness(expeditionCamp({
    report: { result: 'Clear', loot: { wood: 1 }, steps: 5 },
  }));
  const state = controller.getState();
  const rewrite = await controller.commitCampChange({
    generation: state.generation,
    rev: state.rev,
    mutate: (draft) => {
      draft.run = { step: 0 };
      draft.report = null;
    },
  });
  assert.equal(rewrite.status, 'invalid');
  assert.equal(controller.getState().save.report.result, 'Clear');
});

test('pure route helpers match camp.js reward and heal rules', () => {
  const save = expeditionCamp({
    count: 1,
    party: ['hero', 'guava'],
    run: {
      step: 0,
      pending: false,
      party: [{ id: 'hero', hp: 10, maxHp: 36, attack: 10, defense: 2, speed: 14 }],
      bag: { wood: 5, fibre: 3, seed: 1 },
      bonus: [],
      stops: restOnlyItinerary(),
    },
  });
  const frozen = deepFreeze(clone(save));
  const visited = visitRouteStop(frozen, { step: 0, branch: 1 });
  assert.equal(visited.status, 'committed');
  assert.equal(frozen.run.party[0].hp, 10);
  assert.equal(visited.save.run.party[0].hp, Math.min(36, 10 + Math.ceil(36 * 0.35)));
  assert.equal(visited.save.run.party[0].speed, 16);
  assert.deepEqual(visited.save.run.bonus, ['+2 speed']);

  const retreated = retreatExpedition(deepFreeze(visited.save));
  assert.equal(retreated.status, 'committed');
  assert.deepEqual(retreated.save.report.loot, { wood: 2, fibre: 1, seed: 1 });
  assert.deepEqual(retreated.save.party, ['hero']);
  assert.equal(retreated.save.wins, 0);

  const dismissed = dismissExpeditionReport(deepFreeze(retreated.save));
  assert.equal(dismissed.status, 'committed');
  assert.equal(dismissed.save.report, null);
  assert.deepEqual(dismissed.save.wallet, retreated.save.wallet);

  const departed = departExpedition(deepFreeze(expeditionCamp()), {
    party: partySnapshot(expeditionCamp()),
    stops: sampleItinerary(),
  });
  assert.equal(departed.status, 'committed');
  assert.equal(departed.save.run.id, undefined);
});

test('end-to-end expedition uses combat settlement and non-combat visits', async () => {
  const builders = createBuilders({ itinerary: sampleItinerary });
  const { controller, storage, locks } = await loadedHarness(expeditionCamp(), { builders });
  await depart(controller);
  assert.equal(controller.getState().save.run.id, undefined);

  const choices = [
    { kind: 'battle', branch: 0 },
    { kind: 'visit', branch: 1 },
    { kind: 'battle', branch: 0 },
    { kind: 'visit', branch: 0 },
    { kind: 'battle', branch: 0 },
  ];

  for (const choice of choices) {
    const state = controller.getState();
    assert.equal(state.mode, 'route', state.reason);
    const stop = state.save.run.stops[state.save.run.step][choice.branch];
    if (choice.kind === 'visit') {
      assert.equal(stop.enemies, undefined);
      const visited = await routeCall(controller, 'visitRouteStop', {
        step: state.save.run.step,
        branch: choice.branch,
      });
      assert.equal(visited.status, 'ok', visited.reason);
      continue;
    }
    assert.ok(stop.enemies);
    const started = await controller.startBattle({ branch: choice.branch, focus: 2 });
    assert.equal(started.status, 'ok', started.reason);
    assert.equal(typeof started.save.run.id, 'string');
    await playBattle(controller);
    const pending = controller.getState().save;
    assert.equal(pending.run.checkpoint.result.outcome, 'victory');
    const ack = await controller.acknowledgeResult(requestFor(pending));
    assert.equal(ack.status, 'ok', ack.reason);
  }

  const finished = controller.getState();
  assert.equal(finished.mode, 'idle');
  assert.equal(finished.save.run, null);
  assert.equal(finished.save.wins, 1);
  assert.equal(finished.save.report.result, 'Clear');
  assert.equal(finished.save.report.steps, 5);
  assert.ok(finished.save.settlementReceipts.length >= 3);
  assert.equal(finished.save.units['pigeon-1'].cosmetic, 'flower');
  assert.equal(finished.save.homes.otter, 1);

  const dismissed = await routeCall(controller, 'dismissExpeditionReport');
  assert.equal(dismissed.status, 'ok', dismissed.reason);
  assert.equal(dismissed.save.report, null);

  await controller.suspend();
  const restored = await reloadFromStorage(storage, locks, builders, 'e2e-reload');
  assert.equal(restored.loaded.save.wins, 1);
  assert.equal(restored.loaded.save.report, null);
});
