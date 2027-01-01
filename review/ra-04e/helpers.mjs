// Isolated RA-04E test doubles. Not imported by production modules.

import {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
} from '../ra-03f/helpers.mjs';
import { createSaveStore, SAVE_KEY } from '../ra-03f/storage.mjs';
import { createRecoveryController } from '../ra-03f/recovery-controller.mjs';
import { chooseEnemyIntent } from '../ra-03e/combat.mjs';
import { createCampBuilders, createInitialCamp } from './camp.mjs';
import { createCampCommands, campCommandInput } from './commands.mjs';

export {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
  SAVE_KEY,
  campCommandInput,
};

export function sequenceRandom(values) {
  let index = 0;
  return () => {
    const value = values[index] ?? values[values.length - 1] ?? 0;
    index += 1;
    return value;
  };
}

export async function harness(save, {
  instanceId = 'a',
  storage,
  locks,
  random,
  now,
  hero,
  createInitialCamp: factory = createInitialCamp,
} = {}) {
  const mem = storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const lockApi = locks ?? createMemoryLocks();
  const store = createSaveStore({ storage: mem, locks: lockApi, instanceId });
  const builders = createCampBuilders({ random, now, hero });
  const controller = createRecoveryController({
    store,
    createRunId: createRunIdFactory(instanceId),
    createInitialCamp: factory,
    createPartySnapshot: builders.createPartySnapshot,
    createItinerary: builders.createItinerary,
    isEligiblePartyMember: builders.isEligiblePartyMember,
  });
  const commands = createCampCommands({ now: builders.now });
  return { storage: mem, locks: lockApi, store, controller, builders, commands };
}

export async function loadedHarness(save, options) {
  const ctx = await harness(save, options);
  const loaded = await ctx.controller.load();
  return { ...ctx, loaded };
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

export function routeCall(controller, method, extra = {}) {
  const state = controller.getState();
  return controller[method]({
    generation: state.generation,
    rev: state.rev,
    ...extra,
  });
}
