// RA-04E integration tests: injected builders with the approved controller
// and RA-04D route methods. Does not duplicate combat or settlement logic.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialCamp, createCampBuilders } from './camp.mjs';
import {
  loadedHarness,
  campCommandInput,
  sequenceRandom,
  playBattle,
  requestFor,
  routeCall,
  clone,
  SAVE_KEY,
  namedError,
} from './helpers.mjs';

function stored(storage) {
  return JSON.parse(storage.getItem(SAVE_KEY));
}

test('injected builders create the first camp and support first-save departure', async () => {
  const { controller, storage } = await loadedHarness(null, {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  assert.equal(controller.getState().status, 'missing');
  assert.equal(storage.getItem(SAVE_KEY), null);

  const departed = await routeCall(controller, 'departExpedition');
  assert.equal(departed.status, 'ok', departed.reason);
  assert.equal(departed.mode, 'route');
  assert.equal(departed.save.rev, 1);
  assert.equal(departed.save.count, 1);
  assert.equal(departed.save.wins, 0);
  assert.deepEqual(departed.save.wallet, createInitialCamp().wallet);
  assert.deepEqual(departed.save.party, ['hero']);
  assert.equal(departed.save.run.party[0].id, 'hero');
  assert.equal(departed.save.run.party[0].maxHp, 36);
  assert.equal(departed.save.run.party[0].name, 'Freddie');
  assert.equal(Object.hasOwn(departed.save.run.party[0], 'focus'), false);
  assert.equal(departed.save.run.stops.length, 5);
  assert.equal(departed.save.run.id, undefined);
  assert.deepEqual(stored(storage).run.stops, departed.save.run.stops);
});

test('failed first-save departure retries without rerolling the itinerary', async () => {
  let rolls = 0;
  const random = () => {
    rolls += 1;
    return 0;
  };
  const { controller, storage } = await loadedHarness(null, { random });
  storage.failSet = namedError('QuotaExceededError');
  const failed = await routeCall(controller, 'departExpedition');
  assert.equal(failed.status, 'paused');
  assert.equal(storage.getItem(SAVE_KEY), null);
  const rollsAfterFail = rolls;
  storage.failSet = null;
  await controller.retrySave();
  const retried = await routeCall(controller, 'departExpedition');
  assert.equal(retried.status, 'ok', retried.reason);
  assert.equal(retried.save.count, 1);
  assert.equal(rolls, rollsAfterFail);
});

test('end-to-end camp edit, departure, visit and retreat use approved route methods', async () => {
  const { controller, commands, storage } = await loadedHarness(null, {
    random: sequenceRandom([0, 0, 0, 0]),
  });

  const invited = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  assert.deepEqual(invited.save.party, ['hero', 'kaya']);

  const trained = await commands.trainResident(controller, campCommandInput(controller, { id: 'hero' }));
  assert.equal(trained.status, 'ok', trained.reason);
  assert.equal(trained.save.units.hero.level, 2);

  const departed = await routeCall(controller, 'departExpedition');
  assert.equal(departed.status, 'ok', departed.reason);
  assert.equal(departed.mode, 'route');
  assert.deepEqual(departed.save.run.party.map((member) => member.id), ['hero', 'kaya']);
  assert.equal(departed.save.run.party[0].maxHp, 40);
  assert.equal(departed.save.run.stops[0][0].enemies[0], 'mimosa');
  const frozenStops = clone(departed.save.run.stops);

  const combatVisit = await routeCall(controller, 'visitRouteStop', { step: 0, branch: 0 });
  assert.equal(combatVisit.reason, 'combat-route');

  const started = await controller.startBattle({
    generation: controller.getState().generation,
    branch: 0,
    focus: 2,
  });
  assert.equal(started.status, 'ok', started.reason);
  await playBattle(controller);
  const pending = controller.getState().save;
  assert.equal(pending.run.checkpoint.result.outcome, 'victory');
  const settled = await controller.acknowledgeResult(requestFor(pending));
  assert.equal(settled.status, 'ok', settled.reason);
  assert.equal(settled.mode, 'route');
  assert.equal(settled.save.run.step, 1);
  assert.deepEqual(settled.save.run.stops, frozenStops);

  const visited = await routeCall(controller, 'visitRouteStop', { step: 1, branch: 0 });
  assert.equal(visited.status, 'ok', visited.reason);
  assert.equal(visited.save.run.step, 2);
  assert.ok(Object.keys(visited.save.run.bag).length > 0);

  const bag = clone(visited.save.run.bag);
  const retreated = await routeCall(controller, 'retreatExpedition');
  assert.equal(retreated.status, 'ok', retreated.reason);
  assert.equal(retreated.mode, 'idle');
  assert.equal(retreated.save.run, null);
  assert.equal(retreated.save.report.result, 'Retreat');
  assert.equal(retreated.save.wins, 0);
  for (const [material, amount] of Object.entries(bag)) {
    assert.equal(retreated.save.report.loot[material] ?? 0, Math.floor(amount * 0.5));
  }

  const dismissed = await routeCall(controller, 'dismissExpeditionReport');
  assert.equal(dismissed.status, 'ok', dismissed.reason);
  assert.equal(dismissed.save.report, null);
  assert.equal(dismissed.save.run, null);
  assert.equal(dismissed.save.units.hero.level, 2);
  assert.equal(dismissed.save.units.kaya.level, 1);
  assert.equal(stored(storage).report, null);
});

test('ordinary camp edits during a route keep the rolled itinerary', async () => {
  const save = {
    ...createInitialCamp(),
    wallet: { wood: 20, fibre: 20, seed: 20, shell: 20 },
    rev: 1,
  };
  const { controller, commands } = await loadedHarness(save, {
    random: sequenceRandom([0.9, 0.1, 0.6, 0.2]),
  });
  const departed = await routeCall(controller, 'departExpedition');
  assert.equal(departed.status, 'ok', departed.reason);
  const stops = clone(departed.save.run.stops);
  const party = clone(departed.save.run.party);
  const built = await commands.buildHousing(controller, campCommandInput(controller, { key: 'otter' }));
  assert.equal(built.status, 'ok', built.reason);
  assert.equal(built.mode, 'route');
  assert.deepEqual(built.save.run.stops, stops);
  assert.deepEqual(built.save.run.party, party);
  assert.equal(built.save.homes.otter, 1);
});

test('injected eligibility drops pigeons and otters before the party snapshot', async () => {
  const save = {
    ...createInitialCamp(),
    rev: 1,
    homes: { cat: 1, pigeon: 1, otter: 1 },
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      guava: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kelp: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'guava', 'kelp', 'kaya'],
  };
  let seenLength;
  const builders = createCampBuilders({ random: sequenceRandom([0, 0, 0, 0]) });
  const { controller } = await loadedHarness(save, { random: sequenceRandom([0, 0, 0, 0]) });
  const original = builders.createItinerary;
  void original;
  const departed = await routeCall(controller, 'departExpedition');
  assert.equal(departed.status, 'ok', departed.reason);
  assert.deepEqual(departed.save.party, ['hero', 'kaya']);
  assert.deepEqual(departed.save.run.party.map((member) => member.id), ['hero', 'kaya']);
  seenLength = departed.save.run.party.length;
  assert.equal(seenLength, 2);
  assert.equal(departed.save.units.guava.level, 1);
  assert.equal(departed.save.units.kelp.level, 1);
});
