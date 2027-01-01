// RA-04F runtime adapter tests. Does not modify approved modules or playable source.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialCamp } from '../ra-04e/camp.mjs';
import { SCREENS } from './presentation.mjs';
import {
  loadedRuntime,
  runtimeHarness,
  rendered,
  stored,
  fundedCamp,
  sequenceRandom,
  playBattle,
  requestFor,
  clone,
  SAVE_KEY,
  namedError,
  createMemoryStorage,
  createMemoryLocks,
} from './helpers.mjs';

test('runtime factory constructs one store, controller snapshot and bound hero without writing', async () => {
  const { runtime, storage } = runtimeHarness(null, {
    hero: { name: 'Mochi', design: { coat: '#abcdef' } },
  });
  const state = runtime.getState();
  assert.equal(state.status, 'unloaded');
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(runtime.getHero().name, 'Mochi');
  assert.equal(runtime.getHero().design.coat, '#abcdef');
  assert.equal(runtime.getRuntimeStatus().writer.instanceId, 'a');
  assert.equal(runtime.getRuntimeStatus().writer.holding, false);
});

test('initial load of a missing save presents first camp and does not write', async () => {
  const { runtime, storage, loaded } = await loadedRuntime(null);
  assert.equal(loaded.status, 'missing');
  assert.equal(loaded.presentation.screen, SCREENS.FIRST_CAMP);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(loaded.save, null);
  assert.deepEqual(loaded.events, []);
});

test('initial load restores an existing idle camp without writing', async () => {
  const save = { ...createInitialCamp(), rev: 2, wins: 1 };
  const { runtime, storage, loaded } = await loadedRuntime(save);
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.mode, 'idle');
  assert.equal(loaded.presentation.screen, SCREENS.IDLE_CAMP);
  assert.equal(loaded.save.wins, 1);
  assert.equal(stored(storage).rev, 2);
  assert.deepEqual(runtime.getCommittedSnapshot().save, loaded.save);
});

test('repeated initialization reloads authoritatively and invalidates old tokens', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const first = rendered(runtime);
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  const reloaded = await runtime.load();
  assert.equal(reloaded.status, 'ok');
  assert.notEqual(reloaded.generation, first.generation);
  const stale = await runtime.trainResident({ ...first, id: 'hero' });
  assert.equal(stale.status, 'stale');
  assert.equal(runtime.getState().save.units.hero.level, 1);
});

test('concurrent load calls share one restoration', async () => {
  const { runtime } = runtimeHarness(fundedCamp());
  const [a, b] = await Promise.all([runtime.load(), runtime.load()]);
  assert.equal(a.generation, b.generation);
  assert.equal(a.rev, b.rev);
  assert.equal(runtime.getState().mode, 'idle');
});

test('hero profile binds name and design, including playable profile field d', async () => {
  const design = { coat: '#112233', face: 'Pip' };
  const { runtime } = await loadedRuntime(fundedCamp(), {
    hero: { name: 'Bean', d: design },
    random: sequenceRandom([0, 0, 0, 0]),
  });
  assert.equal(runtime.getHero().name, 'Bean');
  assert.equal(runtime.getHero().design.coat, '#112233');
  const departed = await runtime.depart(rendered(runtime));
  assert.equal(departed.status, 'ok', departed.reason);
  assert.equal(departed.save.run.party[0].name, 'Bean');
  assert.equal(departed.save.run.party[0].design.coat, '#112233');
  assert.equal(Object.hasOwn(departed.save.run.party[0], 'focus'), false);
});

test('default hero uses Freddie fallbacks when no profile is injected', async () => {
  const { runtime } = await loadedRuntime(fundedCamp(), {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  const departed = await runtime.depart(rendered(runtime));
  assert.equal(departed.save.run.party[0].name, 'Freddie');
});

test('economy commands persist through the approved controller path', async () => {
  const { runtime, storage } = await loadedRuntime(fundedCamp());
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  assert.deepEqual(invited.save.party, ['hero', 'kaya']);

  const trained = await runtime.trainResident(rendered(runtime, { id: 'hero' }));
  assert.equal(trained.status, 'ok', trained.reason);
  assert.equal(trained.save.units.hero.level, 2);

  const housed = await runtime.buildHousing(rendered(runtime, { key: 'pigeon' }));
  assert.equal(housed.status, 'ok', housed.reason);
  assert.equal(housed.save.homes.pigeon, 1);

  const crafted = await runtime.craftItem(rendered(runtime, { id: 'hero', item: 'scarf' }));
  assert.equal(crafted.status, 'ok', crafted.reason);
  assert.equal(crafted.save.units.hero.cosmetic, 'scarf');
  assert.equal(stored(storage).units.hero.level, 2);
});

test('jobs use the injected clock and collection writes once', async () => {
  let now = 1000;
  const { runtime } = await loadedRuntime(fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya'],
  }), { now: () => now });
  const assigned = await runtime.assignJob(rendered(runtime, { id: 'kaya', resource: 'wood' }));
  assert.equal(assigned.status, 'ok', assigned.reason);
  assert.equal(assigned.save.units.kaya.job.ends, 61000);
  now = 61000;
  const collected = await runtime.collectJob(rendered(runtime, { id: 'kaya' }));
  assert.equal(collected.status, 'ok', collected.reason);
  assert.equal(collected.save.wallet.wood, 22);
});

test('mutations require rendered generation and revision and never fill stale tokens', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const missingGeneration = await runtime.inviteResident({ rev: runtime.getState().rev, id: 'kaya' });
  assert.equal(missingGeneration.status, 'invalid');
  assert.equal(missingGeneration.reason, 'generation-required');

  const missingRev = await runtime.inviteResident({ generation: runtime.getState().generation, id: 'kaya' });
  assert.equal(missingRev.status, 'invalid');
  assert.equal(missingRev.reason, 'revision-required');

  const tokens = rendered(runtime);
  const ok = await runtime.inviteResident({ ...tokens, id: 'kaya' });
  assert.equal(ok.status, 'ok', ok.reason);
  const staleRev = await runtime.trainResident({ ...tokens, id: 'hero' });
  assert.equal(staleRev.status, 'stale');
  assert.equal(staleRev.reason, 'stale-revision');
  assert.equal(runtime.getState().save.units.hero.level, 1);
});

test('duplicate taps cannot apply the same economy command twice', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const tokens = rendered(runtime);
  const first = await runtime.inviteResident({ ...tokens, id: 'kaya' });
  assert.equal(first.status, 'ok', first.reason);
  const duplicate = await runtime.inviteResident({ ...tokens, id: 'pip' });
  assert.equal(duplicate.status, 'stale');
  assert.equal(runtime.getState().save.units.pip, undefined);
});

test('departure, visit, retreat and report dismissal use approved route methods', async () => {
  const { runtime, storage } = await loadedRuntime(fundedCamp(), {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  const departed = await runtime.depart(rendered(runtime));
  assert.equal(departed.status, 'ok', departed.reason);
  assert.equal(departed.mode, 'route');
  assert.equal(departed.presentation.screen, SCREENS.ROUTE);
  const frozenStops = clone(departed.save.run.stops);

  const combatVisit = await runtime.visitRouteStop(rendered(runtime, { step: 0, branch: 0 }));
  assert.equal(combatVisit.reason, 'combat-route');

  const started = await runtime.startBattle(rendered(runtime, { branch: 0, focus: 2 }));
  assert.equal(started.status, 'ok', started.reason);
  await playBattle(runtime);
  const pending = runtime.getState();
  assert.equal(pending.mode, 'settle');
  assert.equal(pending.presentation.screen, SCREENS.PENDING_SETTLEMENT);
  const settled = await runtime.acknowledgeResult(rendered(runtime, requestFor(pending.save)));
  assert.equal(settled.status, 'ok', settled.reason);
  assert.equal(settled.mode, 'route');
  assert.deepEqual(settled.save.run.stops, frozenStops);

  const visited = await runtime.visitRouteStop(rendered(runtime, { step: 1, branch: 0 }));
  assert.equal(visited.status, 'ok', visited.reason);
  const bag = clone(visited.save.run.bag);
  const retreated = await runtime.retreat(rendered(runtime));
  assert.equal(retreated.status, 'ok', retreated.reason);
  assert.equal(retreated.save.report.result, 'Retreat');
  for (const [material, amount] of Object.entries(bag)) {
    assert.equal(retreated.save.report.loot[material] ?? 0, Math.floor(amount * 0.5));
  }
  const dismissed = await runtime.dismissReport(rendered(runtime));
  assert.equal(dismissed.status, 'ok', dismissed.reason);
  assert.equal(dismissed.save.report, null);
  assert.equal(stored(storage).report, null);
});

test('startBattle requires explicit Focus and rendered tokens', async () => {
  const { runtime } = await loadedRuntime(fundedCamp(), {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  await runtime.depart(rendered(runtime));
  const noFocus = await runtime.startBattle(rendered(runtime, { branch: 0 }));
  assert.equal(noFocus.status, 'invalid');
  assert.equal(noFocus.reason, 'focus-required');
  const noTokens = await runtime.startBattle({ branch: 0, focus: 1 });
  assert.equal(noTokens.reason, 'generation-required');
  const started = await runtime.startBattle(rendered(runtime, { branch: 0, focus: 1 }));
  assert.equal(started.status, 'ok', started.reason);
  assert.equal(started.mode, 'resume');
  assert.equal(started.presentation.screen, SCREENS.RESUME_ENCOUNTER);
  assert.deepEqual(started.events, []);
});

test('stale combat actions and duplicate confirms are rejected', async () => {
  const { runtime } = await loadedRuntime(fundedCamp(), {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  await runtime.depart(rendered(runtime));
  await runtime.startBattle(rendered(runtime, { branch: 0, focus: 0 }));
  const state = runtime.getState();
  const actor = state.save.run.checkpoint.combatants
    .find((unit) => unit.slot === state.save.run.checkpoint.actorSlot);
  const intent = {
    ...rendered(runtime),
    checkpointId: state.save.run.checkpoint.id,
    seq: state.save.run.checkpoint.seq,
    actorSlot: state.save.run.checkpoint.actorSlot,
    action: actor.side === 'enemy' ? undefined : 'Strike',
    targetSlot: state.save.run.checkpoint.combatants.find((unit) => unit.side === 'enemy' && unit.hp > 0)?.slot,
  };
  const confirm = actor.side === 'enemy'
    ? (payload) => runtime.confirmEnemyAction(payload)
    : (payload) => runtime.confirmPlayerAction(payload);
  const liveIntent = actor.side === 'enemy'
    ? { ...rendered(runtime), ...runtime.prepareEnemyIntent(rendered(runtime)).intent }
    : intent;
  const missingSeq = await confirm({
    generation: liveIntent.generation,
    rev: liveIntent.rev,
    checkpointId: liveIntent.checkpointId,
    actorSlot: liveIntent.actorSlot,
    action: liveIntent.action,
    targetSlot: liveIntent.targetSlot,
  });
  assert.equal(missingSeq.reason, 'sequence-required');

  const ok = await confirm(liveIntent);
  assert.equal(ok.status, 'ok', ok.reason);
  assert.ok(ok.events.length > 0);
  const duplicate = await confirm(liveIntent);
  assert.equal(duplicate.status, 'stale');
  assert.equal(runtime.getState().save.run.checkpoint.seq, 1);
  assert.deepEqual(runtime.getState().events, []);
  assert.deepEqual(runtime.getCommittedSnapshot().events, []);
});

test('enemy intent preparation and confirmation keep checkpoint identity', async () => {
  const { runtime } = await loadedRuntime(fundedCamp(), {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  await runtime.depart(rendered(runtime));
  await runtime.startBattle(rendered(runtime, { branch: 0, focus: 0 }));
  let guard = 0;
  while (runtime.getState().save.run.checkpoint.combatants
    .find((unit) => unit.slot === runtime.getState().save.run.checkpoint.actorSlot).side !== 'enemy') {
    const state = runtime.getState();
    const actor = state.save.run.checkpoint.combatants
      .find((unit) => unit.slot === state.save.run.checkpoint.actorSlot);
    const confirmed = await runtime.confirmPlayerAction(rendered(runtime, {
      checkpointId: state.save.run.checkpoint.id,
      seq: state.save.run.checkpoint.seq,
      actorSlot: actor.slot,
      action: 'Strike',
      targetSlot: state.save.run.checkpoint.combatants.find((unit) => unit.side === 'enemy' && unit.hp > 0).slot,
    }));
    assert.equal(confirmed.status, 'ok', confirmed.reason);
    guard += 1;
    assert.ok(guard < 10);
  }
  const prepared = runtime.prepareEnemyIntent(rendered(runtime));
  assert.equal(prepared.status, 'ok', prepared.reason);
  const delayed = clone(prepared.intent);
  const confirmed = await runtime.confirmEnemyAction(rendered(runtime, prepared.intent));
  assert.equal(confirmed.status, 'ok', confirmed.reason);
  const late = await runtime.confirmEnemyAction({
    ...delayed,
    generation: runtime.getState().generation,
    rev: runtime.getState().rev,
  });
  assert.equal(late.status, 'stale');
});

test('bird choice stays asynchronous and rejects a stale choice without writing', async () => {
  let release;
  const choice = new Promise((resolve) => { release = resolve; });
  const { runtime, storage } = await loadedRuntime(fundedCamp(), {
    chooseBird: () => choice,
  });
  const tokens = rendered(runtime);
  const pending = runtime.chooseBirdAppearance(tokens);
  await runtime.suspend();
  release('hornbill');
  const stale = await pending;
  assert.equal(stale.status, 'stale');
  assert.equal(stored(storage).birdForm, undefined);
  await runtime.resume();
  const chosen = await runtime.chooseBirdAppearance({
    ...rendered(runtime),
    choose: async () => 'myna',
  });
  assert.equal(chosen.status, 'ok', chosen.reason);
  assert.equal(chosen.save.birdForm, 'myna');
});

test('recruitment preserves existing housing-independent bird behaviour', async () => {
  const { runtime } = await loadedRuntime(fundedCamp());
  const missing = await runtime.recruitBird(rendered(runtime, { name: 'Bird' }));
  assert.equal(missing.status, 'rejected');
  const met = await runtime.meetBird(rendered(runtime, { plumage: 'bulbul' }));
  assert.equal(met.status, 'ok', met.reason);
  const recruited = await runtime.recruitBird(rendered(runtime, { name: 'Bulbul' }));
  assert.equal(recruited.status, 'ok', recruited.reason);
  assert.equal(recruited.save.units.visitor.plumage, 'bulbul');
  assert.equal(recruited.save.party.includes('visitor'), true);
  assert.equal(recruited.save.homes.cat, 1);
});

test('writer contention leaves the second runtime read-only', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  const locks = createMemoryLocks();
  const a = runtimeHarness(null, { storage, locks, instanceId: 'a' });
  await a.runtime.load();
  const b = runtimeHarness(null, { storage, locks, instanceId: 'b' });
  const loaded = await b.runtime.load();
  assert.equal(loaded.mode, 'idle');
  assert.equal(loaded.presentation.screen, SCREENS.READ_ONLY_WRITER);
  assert.equal(loaded.presentation.readOnly, true);
  const denied = await b.runtime.inviteResident(rendered(b.runtime, { id: 'kaya' }));
  assert.equal(denied.status, 'rejected');
  assert.equal(stored(storage).units.kaya, undefined);
});

test('missing Web Locks stay read-only', async () => {
  const { runtime } = await loadedRuntime(fundedCamp(), { locks: null });
  const state = runtime.getState();
  assert.equal(state.writer, 'unsupported');
  assert.equal(state.presentation.screen, SCREENS.READ_ONLY_WRITER);
  const denied = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(denied.status, 'rejected');
  assert.equal(denied.reason, 'web-locks-unavailable');
});

test('confirmed save failure pauses and allows deliberate retry', async () => {
  const { runtime, storage } = await loadedRuntime(fundedCamp());
  storage.failSet = namedError('QuotaExceededError');
  const failed = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(failed.status, 'paused');
  assert.equal(failed.presentation.screen, SCREENS.CONFIRMED_SAVE_FAILURE);
  assert.equal(failed.presentation.retrySaveAllowed, true);
  assert.equal(stored(storage).units.kaya, undefined);
  const blocked = await runtime.trainResident(rendered(runtime, { id: 'hero' }));
  assert.equal(blocked.status, 'paused');
  storage.failSet = null;
  const retried = await runtime.retrySave(rendered(runtime));
  assert.equal(retried.paused, false);
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  assert.equal(invited.save.units.kaya.level, 1);
});

test('uncertain write requires authoritative reload and does not replay', async () => {
  const { runtime, storage } = await loadedRuntime(fundedCamp(), {
    random: sequenceRandom([0, 0, 0, 0]),
  });
  await runtime.depart(rendered(runtime));
  await runtime.startBattle(rendered(runtime, { branch: 0, focus: 0 }));
  const state = runtime.getState();
  const actor = state.save.run.checkpoint.combatants
    .find((unit) => unit.slot === state.save.run.checkpoint.actorSlot);
  const intent = actor.side === 'enemy'
    ? { ...rendered(runtime), ...runtime.prepareEnemyIntent(rendered(runtime)).intent }
    : rendered(runtime, {
      checkpointId: state.save.run.checkpoint.id,
      seq: state.save.run.checkpoint.seq,
      actorSlot: state.save.run.checkpoint.actorSlot,
      action: 'Guard',
    });
  storage.failGetAfterSet = true;
  const halted = actor.side === 'enemy'
    ? await runtime.confirmEnemyAction(intent)
    : await runtime.confirmPlayerAction(intent);
  assert.equal(halted.status, 'halted');
  assert.equal(halted.presentation.screen, SCREENS.UNCERTAIN_SAVE);
  assert.equal(halted.presentation.reloadRequired, true);
  storage.failGetAfterSet = false;
  storage.failGet = null;
  const retry = await runtime.retrySave();
  assert.equal(retry.status, 'halted');
  const restored = await runtime.load();
  assert.equal(restored.mode, 'resume');
  assert.deepEqual(restored.events, []);
  assert.equal(restored.presentation.replayCommittedWork, false);
  const staleConfirm = actor.side === 'enemy'
    ? runtime.confirmEnemyAction.bind(runtime)
    : runtime.confirmPlayerAction.bind(runtime);
  const stale = await staleConfirm({
    ...intent,
    generation: restored.generation,
    rev: restored.rev,
  });
  assert.equal(stale.status, 'stale');
});

test('corrupt and future saves stay blocked and never become a new camp', async () => {
  const malformed = runtimeHarness(null, {
    storage: createMemoryStorage({ [SAVE_KEY]: '{not-json' }),
  });
  const bad = await malformed.runtime.load();
  assert.equal(bad.mode, 'blocked');
  assert.equal(bad.presentation.screen, SCREENS.MALFORMED_OR_INACCESSIBLE);
  const write = await malformed.runtime.inviteResident(rendered(malformed.runtime, { id: 'kaya' }));
  assert.equal(write.status, 'blocked');
  assert.equal(malformed.storage.getItem(SAVE_KEY), '{not-json');

  const futureSave = {
    ...createInitialCamp(),
    rev: 4,
    run: {
      id: 'exp-1',
      step: 0,
      branch: 0,
      pending: true,
      party: [{ id: 'hero', name: 'Hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 14 }],
      bag: {},
      bonus: [],
      stops: [[{ name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 1 } }]],
      checkpoint: { version: 2 },
      battleStart: null,
    },
  };
  const future = runtimeHarness(futureSave);
  const loaded = await future.runtime.load();
  assert.equal(loaded.status, 'future');
  assert.equal(loaded.presentation.screen, SCREENS.UNSUPPORTED_FUTURE);
  const denied = await future.runtime.depart(rendered(future.runtime));
  assert.ok(denied.status === 'future' || denied.status === 'blocked' || denied.status === 'rejected');
});

test('inaccessible storage is distinct from a missing save', async () => {
  const storage = createMemoryStorage();
  storage.failGet = namedError('SecurityError');
  const { runtime } = runtimeHarness(null, { storage });
  const loaded = await runtime.load();
  assert.equal(loaded.mode, 'blocked');
  assert.equal(loaded.presentation.screen, SCREENS.MALFORMED_OR_INACCESSIBLE);
});

test('writes before restoration completes are rejected', async () => {
  const { runtime } = runtimeHarness(fundedCamp());
  const denied = await runtime.inviteResident({ generation: 0, rev: 1, id: 'kaya' });
  assert.ok(denied.status === 'rejected' || denied.status === 'invalid' || denied.status === 'stale');
  await runtime.load();
  const ok = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(ok.status, 'ok', ok.reason);
});

test('end-to-end expedition recovery and settlement pays once', async () => {
  const storage = createMemoryStorage();
  const locks = createMemoryLocks();
  const first = runtimeHarness(null, {
    storage,
    locks,
    instanceId: 'one',
    random: sequenceRandom([0, 0, 0, 0]),
    hero: { name: 'Mochi', design: { coat: '#abcdef' } },
  });
  await first.runtime.load();
  const invited = await first.runtime.inviteResident(rendered(first.runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  const departed = await first.runtime.depart(rendered(first.runtime));
  assert.equal(departed.save.run.party[0].name, 'Mochi');
  await first.runtime.startBattle(rendered(first.runtime, { branch: 0, focus: 2 }));
  await first.runtime.suspend();

  const second = runtimeHarness(null, {
    storage,
    locks,
    instanceId: 'two',
    random: sequenceRandom([0.9, 0.9, 0.9, 0.9]),
    hero: { name: 'Mochi', design: { coat: '#abcdef' } },
  });
  const resumed = await second.runtime.load();
  assert.equal(resumed.mode, 'resume');
  assert.deepEqual(resumed.events, []);
  assert.equal(resumed.presentation.screen, SCREENS.RESUME_ENCOUNTER);
  assert.equal(resumed.save.run.party[0].name, 'Mochi');
  await playBattle(second.runtime);
  const settle = second.runtime.getState();
  assert.equal(settle.mode, 'settle');
  const bagBefore = clone(settle.save.run?.bag ?? {});
  const paid = await second.runtime.acknowledgeResult(rendered(second.runtime, requestFor(settle.save)));
  assert.equal(paid.status, 'ok', paid.reason);
  const duplicate = await second.runtime.acknowledgeResult({
    ...rendered(second.runtime),
    ...requestFor(settle.save),
  });
  assert.ok(duplicate.status === 'stale' || duplicate.status === 'rejected');
  if (settle.save.run.checkpoint.result.outcome === 'victory' && paid.mode === 'route') {
    assert.notDeepEqual(paid.save.run.bag, bagBefore);
  }
});
