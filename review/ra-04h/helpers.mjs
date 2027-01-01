// Isolated RA-04H camp UI harness. Not imported by playable source.

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  namedError,
} from '../ra-03f/helpers.mjs';
import { SAVE_KEY } from '../ra-03f/storage.mjs';
import { createInitialCamp } from '../ra-04e/camp.mjs';
import { createCampRuntime } from '../ra-04f/runtime.mjs';
import { createCampRoot, createMemoryLocalStorage } from './dom.mjs';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '../..');

export {
  createMemoryStorage,
  createMemoryLocks,
  clone,
  SAVE_KEY,
  namedError,
  createInitialCamp,
  createCampRuntime,
};

export function fundedCamp(extra = {}) {
  return {
    ...createInitialCamp(),
    wallet: { wood: 20, fibre: 20, seed: 20, shell: 20 },
    rev: 1,
    ...extra,
  };
}

export async function loadCampFactory(overrides = {}) {
  const source = await readFile(join(rootDir, 'camp.js'), 'utf8');
  const localStorage = overrides.localStorage ?? createMemoryLocalStorage();
  const listeners = [];
  const windowObject = {
    Park: { image: { width: 0 } },
    BirdChoice: overrides.BirdChoice ?? { choose: async () => 'myna' },
    drawHero() {},
    addEventListener(type, handler) { listeners.push([type, handler]); },
    removeEventListener(type, handler) {
      const index = listeners.findIndex((entry) => entry[0] === type && entry[1] === handler);
      if (index >= 0) listeners.splice(index, 1);
    },
    localStorage,
  };
  globalThis.window = windowObject;
  globalThis.localStorage = localStorage;
  globalThis.BirdChoice = windowObject.BirdChoice;
  (0, eval)(source);
  return { createCamp: windowObject.createCamp, window: windowObject, localStorage };
}

const liveSessions = [];

export function destroyLiveSessions() {
  while (liveSessions.length) {
    const session = liveSessions.pop();
    try { session.camp.destroy(); } catch {}
  }
}

export async function flush() {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

export async function waitFor(predicate, tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    if (await predicate()) return;
    await flush();
  }
  throw new Error('condition not reached');
}

export async function loadedRuntime(save, options = {}) {
  const storage = options.storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const locks = options.locks === undefined ? createMemoryLocks() : options.locks;
  const runtime = createCampRuntime({
    storage,
    locks,
    instanceId: options.instanceId ?? 'ui-a',
    hero: options.hero ?? { name: 'Freddie', design: {} },
    now: options.now,
    random: options.random,
    chooseBird: options.chooseBird,
  });
  const loaded = await runtime.load();
  return { runtime, storage, locks, loaded };
}

export async function openLegacyCamp(save, extra = {}) {
  const localStorage = extra.localStorage ?? createMemoryLocalStorage(
    save ? { 'rootboundAfter.camp.v1': JSON.stringify(save) } : {},
  );
  const factory = await loadCampFactory({ localStorage, BirdChoice: extra.BirdChoice });
  const root = createCampRoot();
  const camp = factory.createCamp({
    root,
    hero: extra.hero ?? { name: 'Freddie', design: {} },
    battle: extra.battle ?? (() => {}),
    refresh: extra.refresh ?? (() => {}),
  });
  const session = { ...factory, root, camp, localStorage };
  liveSessions.push(session);
  return session;
}

export async function openInjectedCamp(save, extra = {}) {
  const loaded = extra.runtime
    ? { runtime: extra.runtime, storage: extra.storage, locks: extra.locks, loaded: extra.runtime.getState() }
    : await loadedRuntime(save, extra);
  const localStorage = extra.localStorage ?? createMemoryLocalStorage();
  const factory = await loadCampFactory({ localStorage, BirdChoice: extra.BirdChoice });
  const root = createCampRoot();
  const camp = factory.createCamp({
    root,
    hero: extra.hero ?? { name: 'Freddie', design: {} },
    battle: extra.battle ?? (() => { throw new Error('legacy battle must not launch'); }),
    refresh: extra.refresh ?? (() => {}),
    runtime: extra.adapter ?? loaded.runtime,
  });
  const session = { ...factory, ...loaded, root, camp, localStorage };
  liveSessions.push(session);
  return session;
}

export async function tap(session, act) {
  const button = session.root.button(act);
  if (!button) throw new Error(`missing control ${act} in ${session.root.buttons().map((entry) => entry.dataset.cp).join(',')}`);
  if (button.disabled) throw new Error(`control ${act} is disabled`);
  session.root.dispatch('click', { target: button });
  await flush();
  return button;
}

export function stored(storage) {
  const raw = storage.getItem(SAVE_KEY);
  return raw == null ? null : JSON.parse(raw);
}
