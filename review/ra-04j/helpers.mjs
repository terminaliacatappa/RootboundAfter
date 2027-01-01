// Isolated RA-04J presenter harness. Not imported by playable source.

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
  playBattle,
  requestFor,
  sequenceRandom,
  rendered,
} from '../ra-04f/helpers.mjs';
import {
  openExpeditionCamp,
  destroyRa04iSessions,
  tap,
  waitFor,
  departFromUi,
} from '../ra-04i/helpers.mjs';
import { createCombatPresentationAdapter } from '../ra-04i/adapter.mjs';
import { createExpeditionCombatPresenter } from './presenter.mjs';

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
  playBattle,
  requestFor,
  sequenceRandom,
  rendered,
  openExpeditionCamp,
  destroyRa04iSessions,
  tap,
  waitFor,
  departFromUi,
};

const live = [];

export function destroyRa04jSessions() {
  while (live.length) {
    const session = live.pop();
    try { session.presenter?.destroy(); } catch {}
    try { session.camp?.destroy(); } catch {}
  }
  destroyRa04iSessions();
}

export function createFakeClock() {
  let now = 0;
  let nextId = 1;
  const jobs = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextId++;
      jobs.set(id, { fn, at: now + Number(ms) });
      return id;
    },
    clearTimeout(id) {
      jobs.delete(id);
    },
    pending() {
      return jobs.size;
    },
    async advance(ms) {
      now += ms;
      const due = [...jobs.entries()]
        .filter(([, job]) => job.at <= now)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
      for (const [id, job] of due) {
        if (!jobs.has(id)) continue;
        jobs.delete(id);
        job.fn();
        await drainMicrotasks();
      }
    },
  };
}

export function createRecordingView() {
  const renders = [];
  const animations = [];
  let handlers = {};
  return {
    renders,
    animations,
    render(model, extras) {
      renders.push({ model: clone(model), extras: clone(extras) });
    },
    playEvents(events, beforeUnits, afterModel) {
      animations.push({
        events: clone(events),
        beforeUnits: clone(beforeUnits),
        after: clone(afterModel),
      });
    },
    settleVisuals() {},
    destroy() {},
    setHandlers(next) { handlers = next ?? {}; },
    clickAction(tokens) { handlers.onAction?.(tokens); },
    clickTarget(slot, tokens) { handlers.onTarget?.(slot, tokens); },
    clickContinue() { handlers.onContinue?.(); },
  };
}

export async function startedBattle(extra = {}) {
  const ctx = await loadedRuntime(extra.save ?? fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: extra.party ?? ['hero', 'kaya'],
    homes: { cat: 1, pigeon: 0, otter: 0 },
  }), {
    random: extra.random ?? sequenceRandom([0, 0, 0, 0]),
    instanceId: extra.instanceId ?? 'ra04j',
    storage: extra.storage,
    locks: extra.locks,
  });
  await ctx.runtime.depart(rendered(ctx.runtime));
  const focus = extra.focus === undefined ? 1 : extra.focus;
  await ctx.runtime.startBattle(rendered(ctx.runtime, {
    step: 0,
    branch: extra.branch ?? 0,
    focus,
  }));
  return ctx;
}

export function handoffFromRuntime(runtime, kind = 'start', extra = {}) {
  const snapshot = runtime.getCommittedSnapshot();
  const save = snapshot.save;
  const checkpoint = save?.run?.checkpoint ?? null;
  return {
    kind,
    generation: snapshot.generation,
    rev: snapshot.rev == null ? 0 : snapshot.rev,
    mode: snapshot.mode,
    snapshot: clone(snapshot),
    checkpoint: clone(checkpoint),
    result: clone(checkpoint?.result ?? null),
    identity: checkpoint?.result ? {
      runId: save.run.id,
      step: save.run.step,
      branch: save.run.branch,
      attempt: checkpoint.encounter.attempt,
      checkpointId: checkpoint.id,
      resultId: checkpoint.result.resultId,
    } : null,
    focus: extra.focus === undefined ? null : extra.focus,
    branch: save?.run?.branch ?? 0,
    step: save?.run?.step ?? 0,
  };
}

export function attachPresenter(runtime, extra = {}) {
  const view = extra.view ?? createRecordingView();
  const results = [];
  const presenter = createExpeditionCombatPresenter({
    runtime,
    view,
    onResult: extra.onResult ?? ((payload) => { results.push(payload); }),
    clock: extra.clock,
    enemyDelayMs: extra.enemyDelayMs ?? 0,
    animationMs: extra.animationMs ?? 0,
    autoEnemy: extra.autoEnemy,
    reducedMotion: extra.reducedMotion ?? true,
  });
  const session = { runtime, presenter, view, results };
  live.push(session);
  return session;
}

export async function openPresentedCamp(save, extra = {}) {
  const loaded = await loadedRuntime(save ?? fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya'],
    homes: { cat: 1, pigeon: 0, otter: 0 },
  }), extra);
  const results = [];
  const view = extra.view ?? createRecordingView();
  const presenter = createExpeditionCombatPresenter({
    runtime: loaded.runtime,
    view,
    onResult: extra.onResult ?? ((payload) => { results.push(payload); }),
    enemyDelayMs: extra.enemyDelayMs ?? 0,
    animationMs: extra.animationMs ?? 0,
    reducedMotion: true,
    clock: extra.clock,
  });
  const combat = createCombatPresentationAdapter((payload) => presenter.present(payload));
  const session = await openExpeditionCamp(null, {
    ...loaded,
    runtime: loaded.runtime,
    combat,
    startingFocus: extra.startingFocus === undefined ? 1 : extra.startingFocus,
    random: extra.random,
  });
  const wrapped = { ...session, presenter, view, results, combat };
  live.push(wrapped);
  return wrapped;
}

export function actorOf(runtime) {
  const checkpoint = runtime.getState().save.run.checkpoint;
  return checkpoint.combatants.find((unit) => unit.slot === checkpoint.actorSlot);
}

async function drainMicrotasks(times = 12) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

export async function flushClock(clock, ms = 0) {
  if (clock) {
    await clock.advance(ms);
    await drainMicrotasks();
    await clock.advance(800);
    await drainMicrotasks();
  } else {
    await new Promise((resolve) => setTimeout(resolve, ms + 12));
  }
}

export async function waitForPartyTurn(presenter, runtime, clock, limit = 16) {
  for (let i = 0; i < limit; i++) {
    if (runtime.getState().mode !== 'resume') return;
    await flushClock(clock, 0);
    await presenter.whenIdle();
    if (actorOf(runtime)?.side === 'party' && !presenter.getState().processing && !presenter.getState().animating) {
      return;
    }
  }
}

export async function driveUntil(presenter, runtime, predicate, clock, limit = 40) {
  for (let i = 0; i < limit; i++) {
    if (predicate()) return;
    await flushClock(clock, 0);
    await presenter.whenIdle();
    if (predicate()) return;
    const state = runtime.getState();
    if (state.mode === 'settle') return;
    const actor = actorOf(runtime);
    if (actor?.side === 'party' && !presenter.getState().processing && !presenter.getState().animating) {
      const model = presenter.getViewModel();
      const action = model?.skillAffordable && actor.focus >= 2 ? model.special.name : 'Strike';
      await presenter.chooseAction(action);
    }
  }
  throw new Error('presenter drive did not finish');
}

export async function winThroughPresenter(presenter, runtime, clock) {
  presenter.present(handoffFromRuntime(runtime, 'start', { focus: 1 }));
  await driveUntil(presenter, runtime, () => runtime.getState().mode === 'settle', clock);
  await presenter.continueResult();
}
