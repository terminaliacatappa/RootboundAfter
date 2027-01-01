// Isolated RA-04F test doubles. Not imported by production modules.

import {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
} from '../ra-03f/helpers.mjs';
import { SAVE_KEY } from '../ra-03f/storage.mjs';
import { chooseEnemyIntent } from '../ra-03e/combat.mjs';
import { createInitialCamp } from '../ra-04e/camp.mjs';
import { createCampRuntime } from './runtime.mjs';

export {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  deepFreeze,
  createRunIdFactory,
  namedError,
  SAVE_KEY,
  createInitialCamp,
};

export function sequenceRandom(values) {
  let index = 0;
  return () => {
    const value = values[index] ?? values[values.length - 1] ?? 0;
    index += 1;
    return value;
  };
}

export function createEventTarget(extra = {}) {
  const listeners = new Map();
  const target = {
    visibilityState: extra.visibilityState ?? 'visible',
    persisted: extra.persisted === true,
    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter((entry) => entry !== handler));
    },
    dispatch(type, event = {}) {
      const payload = { type, persisted: event.persisted === true, ...event };
      for (const handler of [...(listeners.get(type) ?? [])]) handler(payload);
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length;
    },
    listenerTotal() {
      let total = 0;
      for (const list of listeners.values()) total += list.length;
      return total;
    },
  };
  return target;
}

export function createLifecyclePair() {
  const documentTarget = createEventTarget({ visibilityState: 'visible' });
  const windowTarget = createEventTarget();
  return { document: documentTarget, window: windowTarget };
}

export function fundedCamp(extra = {}) {
  return {
    ...createInitialCamp(),
    wallet: { wood: 20, fibre: 20, seed: 20, shell: 20 },
    rev: 1,
    ...extra,
  };
}

export function runtimeHarness(save, {
  instanceId = 'a',
  storage,
  locks,
  random,
  now,
  hero,
  createRunId,
  chooseBird,
} = {}) {
  const mem = storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const lockApi = locks === undefined ? createMemoryLocks() : locks;
  const runtime = createCampRuntime({
    storage: mem,
    locks: lockApi,
    instanceId,
    createRunId: createRunId ?? createRunIdFactory(instanceId),
    hero,
    now,
    random,
    chooseBird,
  });
  return { storage: mem, locks: lockApi, runtime };
}

export async function loadedRuntime(save, options) {
  const ctx = runtimeHarness(save, options);
  const loaded = await ctx.runtime.load();
  return { ...ctx, loaded };
}

export function rendered(runtime, extra = {}) {
  const state = runtime.getState();
  return {
    generation: state.generation,
    rev: state.rev,
    ...extra,
  };
}

export function stored(storage) {
  const raw = storage.getItem(SAVE_KEY);
  return raw == null ? null : JSON.parse(raw);
}

export function partyIntent(save, action = 'Strike') {
  const cp = save.run.checkpoint;
  const actor = cp.combatants.find((unit) => unit.slot === cp.actorSlot);
  if (actor.side === 'enemy') {
    const chosen = chooseEnemyIntent(save);
    if (chosen.status !== 'ready') throw new Error(chosen.reason ?? 'enemy-intent-unavailable');
    return chosen.intent;
  }
  const intent = { checkpointId: cp.id, seq: cp.seq, actorSlot: cp.actorSlot, action };
  if (action === 'Strike' || action === 'Surge') {
    intent.targetSlot = cp.combatants.find((unit) => unit.side === 'enemy' && unit.hp > 0).slot;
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

export async function playBattle(runtime) {
  for (let i = 0; i < 80; i++) {
    const state = runtime.getState();
    if (state.mode === 'settle') return state;
    if (state.mode !== 'resume') throw new Error(`expected resume, got ${state.mode} ${state.reason}`);
    const actor = state.save.run.checkpoint.combatants
      .find((unit) => unit.slot === state.save.run.checkpoint.actorSlot);
    if (actor.side === 'enemy') {
      const prepared = runtime.prepareEnemyIntent(rendered(runtime));
      if (prepared.status !== 'ok') throw new Error(prepared.reason ?? 'enemy-intent-unavailable');
      const confirmed = await runtime.confirmEnemyAction(rendered(runtime, prepared.intent));
      if (confirmed.status !== 'ok') throw new Error(confirmed.reason ?? 'enemy-confirm-failed');
    } else {
      const intent = partyIntent(state.save);
      const confirmed = await runtime.confirmPlayerAction(rendered(runtime, intent));
      if (confirmed.status !== 'ok') throw new Error(confirmed.reason ?? 'player-confirm-failed');
    }
  }
  throw new Error('battle did not finish');
}

export async function settleIfNeeded(runtime) {
  const state = runtime.getState();
  if (state.mode !== 'settle') return state;
  return runtime.acknowledgeResult(rendered(runtime, requestFor(state.save)));
}
