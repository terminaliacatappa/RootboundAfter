// Isolated RA-04K helpers. Not imported by playable source.

import {
  fundedCamp,
  createInitialCamp,
  loadedRuntime,
  stored,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  sequenceRandom,
  rendered,
  createLifecyclePair,
} from '../ra-04f/helpers.mjs';
import {
  openExpeditionCamp,
  tap,
  waitFor,
  departFromUi,
} from '../ra-04i/helpers.mjs';
import { loadCampFactory } from '../ra-04h/helpers.mjs';
import { createCampRoot, createMemoryLocalStorage } from '../ra-04h/dom.mjs';
import {
  attachPresenter,
  createFakeClock,
  createRecordingView,
  driveUntil,
  waitForPartyTurn,
  actorOf,
  handoffFromRuntime,
  requestFor,
} from '../ra-04j/helpers.mjs';
import { createIntegratedSession, HARNESS_STARTING_FOCUS } from './session.mjs';
import { createRecordingRecoveryView } from './view.mjs';
import { mapRecoveryPresentation } from './coordinator.mjs';
import { RECOVERY_MODES } from './copy.mjs';

export {
  fundedCamp,
  createInitialCamp,
  loadedRuntime,
  stored,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  sequenceRandom,
  rendered,
  createLifecyclePair,
  openExpeditionCamp,
  tap,
  waitFor,
  departFromUi,
  attachPresenter,
  createFakeClock,
  createRecordingView,
  driveUntil,
  waitForPartyTurn,
  actorOf,
  handoffFromRuntime,
  requestFor,
  createIntegratedSession,
  HARNESS_STARTING_FOCUS,
  createRecordingRecoveryView,
  mapRecoveryPresentation,
  RECOVERY_MODES,
  loadCampFactory,
  createCampRoot,
  createMemoryLocalStorage,
};

const live = [];

export function destroyRa04kSessions() {
  while (live.length) {
    const session = live.pop();
    try { void session.destroy?.(); } catch {}
    try { session.camp?.destroy?.(); } catch {}
    try { session.presenter?.destroy?.(); } catch {}
  }
}

export function fundedParty(extra = {}) {
  return fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      pip: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: extra.party ?? ['hero', 'kaya', 'pip'],
    homes: { cat: 2, pigeon: 0, otter: 0 },
    ...extra,
  });
}

export function legacyInterruptedSave() {
  const save = fundedParty();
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
      { name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 3, wood: 2, shell: 1 } },
      { name: 'Sea wall', enemies: ['pandan'], loot: { seed: 2, fibre: 3, shell: 1 } },
    ]],
  };
  delete save.rev;
  return save;
}

export async function openSession(save, extra = {}) {
  const storage = extra.storage ?? createMemoryStorage(
    save === null ? {} : { [SAVE_KEY]: JSON.stringify(save ?? fundedParty()) },
  );
  const locks = extra.locks === undefined ? createMemoryLocks() : extra.locks;
  const localStorage = extra.localStorage ?? createMemoryLocalStorage();
  const factory = extra.createCamp
    ? { createCamp: extra.createCamp }
    : await loadCampFactory({ localStorage });
  const campRoot = extra.campRoot ?? createCampRoot();
  const recoveryView = extra.recoveryView ?? createRecordingRecoveryView();
  const battleView = extra.battleView ?? createRecordingView();
  const session = createIntegratedSession({
    storage,
    locks,
    instanceId: extra.instanceId ?? 'ra04k',
    startingFocus: extra.startingFocus === undefined ? HARNESS_STARTING_FOCUS : extra.startingFocus,
    createCamp: factory.createCamp,
    campRoot,
    recoveryView,
    battleView,
    random: extra.random ?? sequenceRandom([0, 0, 0, 0, 0, 0]),
    document: extra.document,
    window: extra.window,
    attachLifecycle: extra.attachLifecycle === true,
    reducedMotion: true,
    enemyDelayMs: extra.enemyDelayMs ?? 0,
    animationMs: extra.animationMs ?? 0,
    autoEnemy: extra.autoEnemy,
    clock: extra.clock,
  });
  const wrapped = {
    ...session,
    storage,
    locks,
    localStorage,
    campRoot,
    recoveryView,
    battleView,
    root: campRoot,
  };
  live.push(wrapped);
  if (extra.load !== false) await wrapped.load();
  return wrapped;
}

export async function departSession(session) {
  session.camp.open('expedition');
  await tap(session, 'depart');
  await waitFor(() => stored(session.storage)?.run);
  return stored(session.storage);
}

export async function startFirstBattle(session, branch = 0) {
  await tap(session, `route:0:${branch}`);
  await waitFor(() => session.runtime.getState().mode === 'resume');
  session.presenter.present({
    kind: 'start',
    generation: session.runtime.getState().generation,
    rev: session.runtime.getState().rev,
  });
}

export async function winAndHandoff(session) {
  await driveUntil(session.presenter, session.runtime, () => session.runtime.getState().mode === 'settle');
  await session.presenter.continueResult();
}

export async function acknowledge(session) {
  session.camp.open('expedition');
  await tap(session, 'ack');
  await waitFor(() => session.runtime.getState().mode !== 'settle');
}

export async function visitIfNeeded(session) {
  const state = session.runtime.getState();
  if (state.mode !== 'route') return;
  const step = state.save.run.step;
  const fork = state.save.run.stops[step] ?? [];
  const visitIndex = fork.findIndex((stop) => !stop.enemies);
  const battleIndex = fork.findIndex((stop) => stop.enemies);
  session.camp.open('expedition');
  if (visitIndex >= 0 && battleIndex < 0) {
    await tap(session, `route:${step}:${visitIndex}`);
    await waitFor(() => session.runtime.getState().mode !== 'route' || session.runtime.getState().save?.run?.step !== step || !session.runtime.getState().save?.run);
    return;
  }
  if (battleIndex >= 0) {
    await tap(session, `route:${step}:${battleIndex}`);
    await waitFor(() => session.runtime.getState().mode === 'resume');
    session.presenter.present({
      kind: 'start',
      generation: session.runtime.getState().generation,
      rev: session.runtime.getState().rev,
    });
    await winAndHandoff(session);
    await acknowledge(session);
  }
}

export async function clearFiveStops(session) {
  if (!session.runtime.getState().save?.run) await departSession(session);
  for (let i = 0; i < 8; i++) {
    const state = session.runtime.getState();
    if (state.save?.report && !state.save?.run) return state;
    if (state.mode === 'settle') {
      await acknowledge(session);
      continue;
    }
    if (state.mode === 'resume') {
      session.presenter.present({
        kind: 'resume',
        generation: state.generation,
        rev: state.rev,
      });
      await winAndHandoff(session);
      continue;
    }
    if (state.mode === 'route') {
      await visitIfNeeded(session);
      continue;
    }
    break;
  }
  return session.runtime.getState();
}

export function recordOf(session) {
  return session.coordinator.current();
}
