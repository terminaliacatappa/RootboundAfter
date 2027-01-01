// Isolated RA-04I expedition UI harness. Not imported by playable source.

import {
  fundedCamp,
  createInitialCamp,
  openLegacyCamp,
  loadedRuntime,
  tap,
  flush,
  waitFor,
  stored,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  destroyLiveSessions,
  loadCampFactory,
} from '../ra-04h/helpers.mjs';
import { createCampRoot, createMemoryLocalStorage } from '../ra-04h/dom.mjs';
import { playBattle, requestFor, sequenceRandom } from '../ra-04f/helpers.mjs';

export {
  fundedCamp,
  createInitialCamp,
  openLegacyCamp,
  loadedRuntime,
  tap,
  flush,
  waitFor,
  stored,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  destroyLiveSessions,
  playBattle,
  requestFor,
  sequenceRandom,
};

const liveSessions = [];

export function destroyRa04iSessions() {
  while (liveSessions.length) {
    const session = liveSessions.pop();
    try { session.camp.destroy(); } catch {}
  }
  destroyLiveSessions();
}

export function createCombatRecorder() {
  const calls = [];
  return {
    calls,
    present(payload) {
      calls.push(clone(payload));
    },
  };
}

export async function openExpeditionCamp(save, extra = {}) {
  const loaded = extra.runtime
    ? { runtime: extra.runtime, storage: extra.storage, locks: extra.locks, loaded: extra.runtime.getState() }
    : await loadedRuntime(save, extra);
  const localStorage = extra.localStorage ?? createMemoryLocalStorage();
  const factory = await loadCampFactory({ localStorage, BirdChoice: extra.BirdChoice });
  const root = createCampRoot();
  const combat = extra.combat ?? createCombatRecorder();
  const battles = [];
  const camp = factory.createCamp({
    root,
    hero: extra.hero ?? { name: 'Freddie', design: {} },
    battle: extra.battle ?? ((opts) => {
      battles.push(opts);
      throw new Error('legacy battle must not launch');
    }),
    refresh: extra.refresh ?? (() => {}),
    runtime: extra.adapter ?? loaded.runtime,
    combat,
    startingFocus: extra.startingFocus === undefined ? 1 : extra.startingFocus,
  });
  const session = { ...factory, ...loaded, root, camp, localStorage, combat, battles };
  liveSessions.push(session);
  return session;
}

export async function openGuardedCamp(save, extra = {}) {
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

export function routeButtons(session) {
  return session.root.buttons().filter((entry) => String(entry.dataset.cp).startsWith('route:'));
}

export async function departFromUi(session) {
  session.camp.open('expedition');
  await tap(session, 'depart');
  await waitFor(() => stored(session.storage)?.run);
  return stored(session.storage);
}

export async function winCurrentBattle(session) {
  const started = session.runtime.getState();
  if (started.mode === 'route') {
    throw new Error('battle has not started');
  }
  await playBattle(session.runtime);
  session.camp.open('expedition');
  await waitFor(() => session.runtime.getState().mode === 'settle');
}

export async function acknowledgeFromUi(session) {
  session.camp.open('expedition');
  await tap(session, 'ack');
  await waitFor(() => session.runtime.getState().mode !== 'settle');
}

export function walletOf(storage) {
  return stored(storage).wallet;
}
