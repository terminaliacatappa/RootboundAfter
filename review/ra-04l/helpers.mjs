// Isolated RA-04L helpers. Not imported by playable source.

import {
  fundedCamp,
  createInitialCamp,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  sequenceRandom,
  rendered,
  tap,
  waitFor,
  loadCampFactory,
  createCampRoot,
  createMemoryLocalStorage,
  createRecordingView,
  driveUntil,
  waitForPartyTurn,
  actorOf,
  requestFor,
  destroyRa04kSessions,
} from '../ra-04k/helpers.mjs';
import { createPlaytestSession, PLAYTEST_STARTING_FOCUS } from './playtest.mjs';
import {
  PLAYTEST_SAVE_KEY,
  PLAYTEST_WRITER_LOCK,
  REAL_PLAYER_SAVE_KEY,
  createPlaytestLocks,
  createPlaytestStorage,
} from './isolation.mjs';
import { createRecordingRecoveryView } from '../ra-04k/view.mjs';

export {
  fundedCamp,
  createInitialCamp,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  sequenceRandom,
  rendered,
  tap,
  waitFor,
  driveUntil,
  waitForPartyTurn,
  actorOf,
  requestFor,
  PLAYTEST_SAVE_KEY,
  PLAYTEST_WRITER_LOCK,
  PLAYTEST_STARTING_FOCUS,
  REAL_PLAYER_SAVE_KEY,
  createPlaytestStorage,
  createPlaytestLocks,
};

const live = [];

export function destroyRa04lSessions() {
  while (live.length) {
    const session = live.pop();
    try { void session.destroy?.(); } catch {}
  }
  destroyRa04kSessions();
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

export function sentinelRealSave() {
  return '{"sentinel":"real-player-camp","keep":true}';
}

export function playtestStored(backend) {
  const raw = backend.getItem(PLAYTEST_SAVE_KEY);
  return raw == null ? null : JSON.parse(raw);
}

export async function openPlaytest(save, extra = {}) {
  const backend = extra.backend ?? createMemoryStorage({
    [REAL_PLAYER_SAVE_KEY]: extra.realSave === undefined ? sentinelRealSave() : extra.realSave,
    ...(save === null ? {} : { [PLAYTEST_SAVE_KEY]: typeof save === 'string' ? save : JSON.stringify(save ?? fundedParty()) }),
  });
  if (extra.playtestRaw !== undefined) backend.setItem(PLAYTEST_SAVE_KEY, extra.playtestRaw);
  const rawLocks = extra.locks === undefined ? createMemoryLocks() : extra.locks;
  const localStorage = extra.localStorage ?? createMemoryLocalStorage();
  const factory = extra.createCamp
    ? { createCamp: extra.createCamp }
    : await loadCampFactory({ localStorage });
  const campRoot = extra.campRoot ?? createCampRoot();
  const recoveryView = extra.recoveryView ?? createRecordingRecoveryView();
  const battleView = extra.battleView ?? createRecordingView();
  const session = createPlaytestSession({
    backend,
    locks: rawLocks,
    instanceId: extra.instanceId ?? 'ra04l',
    startingFocus: extra.startingFocus === undefined ? PLAYTEST_STARTING_FOCUS : extra.startingFocus,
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
    backend,
    rawLocks,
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

export async function reopenPlaytest(previous, extra = {}) {
  const backend = previous.backend;
  const rawLocks = extra.locks ?? previous.rawLocks;
  await previous.destroy();
  return openPlaytest(null, {
    ...extra,
    backend,
    locks: rawLocks,
    instanceId: extra.instanceId ?? 'ra04l-reload',
  });
}

export async function departPlaytest(session) {
  session.camp.open('expedition');
  await tap(session, 'depart');
  await waitFor(() => playtestStored(session.backend)?.run);
  return playtestStored(session.backend);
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
  if (!session.runtime.getState().save?.run) await departPlaytest(session);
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

export async function loseUntilSettle(session, limit = 80) {
  for (let i = 0; i < limit; i++) {
    if (session.runtime.getState().mode === 'settle') return session.runtime.getState();
    await session.presenter.whenIdle();
    if (session.runtime.getState().mode === 'settle') return session.runtime.getState();
    const actor = actorOf(session.runtime);
    if (actor?.side === 'party' && !session.presenter.getState().processing && !session.presenter.getState().animating) {
      await session.presenter.chooseAction('Guard');
    }
  }
  throw new Error('defeat drive did not finish');
}

export function partyFocus(session) {
  const checkpoint = session.runtime.getState().save?.run?.checkpoint;
  if (!checkpoint) return [];
  return checkpoint.combatants
    .filter((unit) => unit.side === 'party')
    .map((unit) => unit.focus ?? 0);
}

export function weakEncounterSave() {
  const save = fundedParty({ party: ['hero'] });
  save.count = 1;
  save.settlementReceipts = [];
  save.run = {
    id: 'weak-run',
    step: 0,
    branch: null,
    pending: false,
    party: [
      { id: 'hero', name: 'Freddie', species: 'cat', hp: 1, maxHp: 36, attack: 1, defense: 0, speed: 1 },
    ],
    bag: { seed: 2 },
    bonus: [],
    stops: [[{ name: 'Banyan court', enemies: ['banyan'], loot: { wood: 3, seed: 2 } }]],
    checkpoint: null,
    battleStart: null,
  };
  return save;
}
