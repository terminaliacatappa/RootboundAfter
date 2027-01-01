// Isolated RA-04D test doubles. Not imported by production modules.

import {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
  blankUnit,
} from '../ra-03f/helpers.mjs';
import { createSaveStore, SAVE_KEY } from '../ra-03f/storage.mjs';
import { createRecoveryController } from '../ra-03f/recovery-controller.mjs';
import { chooseEnemyIntent } from '../ra-03e/combat.mjs';

export {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
  SAVE_KEY,
};

export function expeditionCamp(extra = {}) {
  return {
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
    homes: { cat: 1, pigeon: 1, otter: 1 },
    units: {
      hero: blankUnit(),
      kaya: blankUnit(),
      'pigeon-1': blankUnit({
        equipment: 'scarf',
        cosmetic: 'flower',
        job: { resource: 'seed', ends: 1 },
      }),
      'otter-1': blankUnit({
        equipment: 'claw',
        cosmetic: 'bandana',
        job: { resource: 'wood', ends: 2 },
      }),
    },
    party: extra.party ?? ['hero', 'kaya'],
    run: null,
    count: 0,
    wins: 0,
    report: null,
    rev: 1,
    settlementReceipts: [],
    ...extra,
  };
}

export function partySnapshot(save) {
  return save.party.map((id) => ({
    id,
    name: id === 'hero' ? 'Hero' : id,
    species: 'cat',
    hp: 36,
    maxHp: 36,
    attack: 16,
    defense: 3,
    speed: 18,
  }));
}

export function sampleItinerary() {
  return [
    [
      { name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 3, wood: 2, shell: 1 } },
      { name: 'Sea wall', enemies: ['pandan'], loot: { seed: 2, fibre: 3, shell: 1 } },
    ],
    [
      { name: 'Sandbar', loot: { shell: 2, seed: 2 } },
      { name: 'Wild figs', heal: 0.35, boost: 'speed', amount: 2, loot: { seed: 2, shell: 1 } },
    ],
    [{ name: 'Tidal creek', enemies: ['mimosa'], loot: { fibre: 3, seed: 3, shell: 1 } }],
    [
      { name: 'Freshwater spring', heal: 1, loot: { fibre: 1 } },
      { name: 'Salt garden', heal: 0.30, boost: 'attack', amount: 2, loot: { shell: 1 } },
    ],
    [{ name: 'Banyan court', enemies: ['banyan'], loot: { wood: 3, fibre: 3, seed: 5, shell: 3 } }],
  ];
}

export function restOnlyItinerary() {
  return [
    [
      { name: 'Sandbar', loot: { shell: 2, seed: 2 } },
      { name: 'Wild figs', heal: 0.35, boost: 'speed', amount: 2, loot: { seed: 2, shell: 1 } },
    ],
    [{ name: 'Freshwater spring', heal: 1, loot: { fibre: 1 } }],
    [{ name: 'Salt garden', heal: 0.30, boost: 'defense', amount: 2, loot: { shell: 1 } }],
  ];
}

export function finalRestItinerary() {
  return [
    [{ name: 'Sandbar', loot: { shell: 2, seed: 2 } }],
    [{ name: 'Freshwater spring', heal: 1, loot: { fibre: 1 } }],
  ];
}

export function createBuilders({ itinerary = sampleItinerary, snapshot = partySnapshot } = {}) {
  const calls = { snapshot: 0, itinerary: 0 };
  return {
    calls,
    createPartySnapshot(save) {
      calls.snapshot += 1;
      return snapshot(save);
    },
    createItinerary() {
      calls.itinerary += 1;
      return clone(typeof itinerary === 'function' ? itinerary() : itinerary);
    },
  };
}

export async function harness(save, {
  instanceId = 'a',
  storage,
  locks,
  builders = createBuilders(),
  isEligiblePartyMember,
} = {}) {
  const mem = storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const lockApi = locks ?? createMemoryLocks();
  const store = createSaveStore({ storage: mem, locks: lockApi, instanceId });
  const controller = createRecoveryController({
    store,
    createRunId: createRunIdFactory(instanceId),
    createPartySnapshot: builders.createPartySnapshot,
    createItinerary: builders.createItinerary,
    isEligiblePartyMember,
  });
  return { storage: mem, locks: lockApi, store, controller, builders };
}

export function routeCall(controller, method, extra = {}) {
  const state = controller.getState();
  return controller[method]({
    generation: state.generation,
    rev: state.rev,
    ...extra,
  });
}

export function partyIntent(save, action = 'Strike') {
  const cp = save.run.checkpoint;
  const actor = cp.combatants.find((c) => c.slot === cp.actorSlot);
  if (actor.side === 'enemy') {
    const chosen = chooseEnemyIntent(save);
    if (chosen.status !== 'ready') throw new Error(chosen.reason ?? 'enemy-intent-unavailable');
    return chosen.intent;
  }
  const intent = { checkpointId: cp.id, seq: cp.seq, actorSlot: cp.actorSlot, action };
  if (action === 'Strike' || action === 'Surge') {
    intent.targetSlot = cp.combatants.find((c) => c.side === 'enemy' && c.hp > 0).slot;
  }
  return intent;
}

export function requestFor(save) {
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

export async function playBattle(controller) {
  for (let i = 0; i < 80; i++) {
    const state = controller.getState();
    if (state.mode === 'settle') return state;
    if (state.mode !== 'resume') throw new Error(`expected resume, got ${state.mode} ${state.reason}`);
    const actor = state.save.run.checkpoint.combatants.find((c) => c.slot === state.save.run.checkpoint.actorSlot);
    const intent = actor.side === 'enemy'
      ? controller.prepareEnemyIntent().intent
      : partyIntent(state.save);
    const confirmed = await controller.confirmAction(intent);
    if (confirmed.status !== 'ok') throw new Error(confirmed.reason ?? 'confirm-failed');
  }
  throw new Error('battle did not finish');
}

export async function reloadFromStorage(storage, locks, builders, instanceId = 'reload') {
  const store = createSaveStore({ storage, locks, instanceId });
  const controller = createRecoveryController({
    store,
    createRunId: createRunIdFactory(instanceId),
    createPartySnapshot: builders.createPartySnapshot,
    createItinerary: builders.createItinerary,
  });
  const loaded = await controller.load();
  return { store, controller, loaded };
}
