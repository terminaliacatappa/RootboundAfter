// Developer-only recovery fixtures for the isolated harness.
// Mutates disposable injected storage only.

import { SAVE_KEY } from '../ra-03f/storage.mjs';
import { createCampRuntime } from '../ra-04f/runtime.mjs';
import { createInitialCamp } from '../ra-04e/camp.mjs';
import { namedError } from '../ra-03f/helpers.mjs';

export function fundedHarnessSave() {
  return {
    ...createInitialCamp(),
    wallet: { wood: 20, fibre: 20, seed: 20, shell: 20 },
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      pip: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya', 'pip'],
    homes: { cat: 2, pigeon: 0, otter: 0 },
    rev: 1,
  };
}

export function legacyInterruptedHarnessSave() {
  const save = fundedHarnessSave();
  delete save.rev;
  save.run = {
    step: 0,
    pending: true,
    party: [
      { id: 'hero', name: 'Freddie', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 14 },
      { id: 'kaya', name: 'Kaya', species: 'cat', hp: 32, maxHp: 32, attack: 8, defense: 2, speed: 12 },
      { id: 'pip', name: 'Pip', species: 'cat', hp: 28, maxHp: 28, attack: 7, defense: 1, speed: 13 },
    ],
    bag: {},
    bonus: [],
    stops: [[
      { name: 'Old footpath', enemies: ['mimosa', 'pandan'], loot: { seed: 3, wood: 2, shell: 1 } },
      { name: 'Sea wall', enemies: ['pandan', 'mimosa'], loot: { seed: 2, fibre: 3, shell: 1 } },
    ]],
  };
  return save;
}

export function futureHarnessSave() {
  const save = fundedHarnessSave();
  save.run = {
    id: 'future-run',
    step: 0,
    branch: 0,
    pending: true,
    party: [],
    bag: {},
    bonus: [],
    stops: [[]],
    checkpoint: { version: 4 },
    battleStart: null,
  };
  return save;
}

export async function occupyWriter({ storage, locks, instanceId = 'ra04k-other' }) {
  const other = createCampRuntime({
    storage,
    locks,
    instanceId,
    hero: { name: 'Freddie', design: {} },
  });
  await other.load();
  return other;
}

export const SCENARIO_IDS = Object.freeze([
  'missing-save',
  'idle-camp',
  'active-expedition',
  'interrupted-legacy',
  'resumable-battle',
  'pending-result',
  'completed-report',
  'confirmed-failure',
  'uncertain-outcome',
  'writer-conflict',
  'missing-locks',
  'inaccessible-storage',
  'malformed-save',
  'future-save',
  'suspend',
  'resume',
]);

export async function applyScenario(id, ctx) {
  const { storage, runtime } = ctx;
  storage.failGet = null;
  storage.failSet = null;
  storage.failGetAfterSet = false;

  if (id === 'missing-save') {
    storage.data.delete(SAVE_KEY);
    return { reload: true, locks: ctx.locks };
  }
  if (id === 'idle-camp') {
    storage.setItem(SAVE_KEY, JSON.stringify(fundedHarnessSave()));
    return { reload: true, locks: ctx.locks };
  }
  if (id === 'malformed-save') {
    storage.setItem(SAVE_KEY, '{not-a-save');
    return { reload: true, locks: ctx.locks };
  }
  if (id === 'future-save') {
    storage.setItem(SAVE_KEY, JSON.stringify(futureHarnessSave()));
    return { reload: true, locks: ctx.locks };
  }
  if (id === 'interrupted-legacy') {
    storage.setItem(SAVE_KEY, JSON.stringify(legacyInterruptedHarnessSave()));
    return { reload: true, locks: ctx.locks };
  }
  if (id === 'inaccessible-storage') {
    storage.failGet = namedError('SecurityError');
    return { reload: true, locks: ctx.locks };
  }
  if (id === 'missing-locks') {
    return { reload: true, locks: null, rebuild: true };
  }
  if (id === 'writer-conflict') {
    const other = await occupyWriter({ storage, locks: ctx.locks });
    ctx.holdOther?.(other);
    return { reload: true, locks: ctx.locks, rebuild: true };
  }
  if (id === 'confirmed-failure') {
    storage.failSet = namedError('QuotaExceededError');
    const tokens = runtime.tokens();
    await runtime.trainResident({ ...tokens, id: 'hero' });
    return { reload: false };
  }
  if (id === 'uncertain-outcome') {
    storage.failGetAfterSet = true;
    const tokens = runtime.tokens();
    await runtime.trainResident({ ...tokens, id: 'hero' });
    return { reload: false };
  }
  if (id === 'suspend') {
    await runtime.suspend();
    return { reload: false };
  }
  if (id === 'resume') {
    await runtime.resume();
    return { reload: false };
  }
  if (id === 'active-expedition') {
    if (!runtime.getState().save) storage.setItem(SAVE_KEY, JSON.stringify(fundedHarnessSave()));
    if (runtime.getState().status === 'unloaded' || runtime.getState().status === 'missing') {
      await runtime.load();
    }
    if (!runtime.getState().save?.run) await runtime.depart(runtime.tokens());
    return { reload: false };
  }
  if (id === 'resumable-battle') {
    if (!runtime.getState().save?.run) {
      if (!runtime.getState().save) {
        storage.setItem(SAVE_KEY, JSON.stringify(fundedHarnessSave()));
        await runtime.load();
      }
      await runtime.depart(runtime.tokens());
    }
    if (runtime.getState().mode === 'route') {
      await runtime.startBattle({ ...runtime.tokens(), step: 0, branch: 0, focus: ctx.startingFocus });
    }
    return { reload: false };
  }
  if (id === 'pending-result') {
    await applyScenario('resumable-battle', ctx);
    const { playBattle } = await import('../ra-04f/helpers.mjs');
    if (runtime.getState().mode === 'resume') await playBattle(runtime);
    return { reload: false };
  }
  if (id === 'completed-report') {
    storage.setItem(SAVE_KEY, JSON.stringify({
      ...fundedHarnessSave(),
      report: { result: 'Clear', loot: { seed: 2 }, steps: 5 },
      wins: 1,
      count: 1,
    }));
    return { reload: true, locks: ctx.locks };
  }
  throw new Error(`unknown scenario ${id}`);
}
