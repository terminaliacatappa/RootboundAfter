// Rootbound After - RA-04F camp runtime adapter and lifecycle coordination.
// Owns one save store, one recovery controller, approved camp builders and
// commands, and one authoritative committed snapshot. Does not activate the
// playable game, register listeners on import, or touch storage except
// through RA-03F. Never defaults Focus or replaces stale caller tokens.

import { createSaveStore } from '../ra-03f/storage.mjs';
import { createRecoveryController } from '../ra-03f/recovery-controller.mjs';
import { createCampBuilders, createInitialCamp } from '../ra-04e/camp.mjs';
import { createCampCommands } from '../ra-04e/commands.mjs';
import { mapRuntimePresentation } from './presentation.mjs';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function bindHero(hero) {
  if (!isPlainObject(hero)) return undefined;
  if (isPlainObject(hero.design)) return { name: hero.name, design: hero.design };
  // play/game.js profile stores the design as `d`.
  if (isPlainObject(hero.d)) return { name: hero.name, design: hero.d };
  return { name: hero.name };
}

function defaultRunIdFactory(instanceId) {
  let n = 0;
  return () => {
    n += 1;
    return `${instanceId}-run-${n}`;
  };
}

function actorSide(save) {
  const checkpoint = save?.run?.checkpoint;
  if (!isPlainObject(checkpoint) || !Array.isArray(checkpoint.combatants)) return null;
  const actor = checkpoint.combatants.find((unit) => unit && unit.slot === checkpoint.actorSlot);
  return actor?.side ?? null;
}

/**
 * @param {object} options
 * @param {{ getItem(key: string): string|null, setItem(key: string, value: string): void }} options.storage
 * @param {object|null} [options.locks]
 * @param {string} options.instanceId
 * @param {() => string} [options.createRunId]
 * @param {{ name?: string, design?: object, d?: object }} [options.hero]
 * @param {() => number} [options.now]
 * @param {() => number} [options.random]
 * @param {() => Promise<string>|string} [options.chooseBird]
 */
export function createCampRuntime({
  arena,recordResidentEvents,
  storage,
  locks,
  instanceId,
  createRunId,
  hero,
  now,
  random,
  chooseBird,
} = {}) {
  if (!isNonBlankString(instanceId)) {
    throw new TypeError('instanceId is required');
  }
  if (createRunId !== undefined && typeof createRunId !== 'function') {
    throw new TypeError('createRunId must be a function');
  }
  if (chooseBird !== undefined && typeof chooseBird !== 'function') {
    throw new TypeError('chooseBird must be a function');
  }

  const store = createSaveStore({ storage, locks, instanceId, arena });
  const builders = createCampBuilders({ random, now, hero: bindHero(hero) });
  const commands = createCampCommands({ now: builders.now });
  const controller = createRecoveryController({
    arena,recordResidentEvents,
    store,
    createRunId: typeof createRunId === 'function' ? createRunId : defaultRunIdFactory(instanceId),
    createInitialCamp: builders.createInitialCamp,
    createPartySnapshot: builders.createPartySnapshot,
    createItinerary: builders.createItinerary,
    isEligiblePartyMember: builders.isEligiblePartyMember,
  });

  let committedSnapshot = null;
  let restoring = false;
  let suspended = false;
  let loadTask = null;
  let loadEpoch = 0;
  let lifecycleChain = Promise.resolve();
  let attached = false;
  let documentTarget = null;
  let windowTarget = null;
  let operationCount = 0;

  const hidden = () => documentTarget?.visibilityState === 'hidden';
  const onVisibility = () => hidden() ? suspend() : resume();
  const onPageHide = () => suspend();
  const onPageShow = () => hidden() ? suspend() : resume();

  function storeStatus() {
    return store.getStatus();
  }

  function liveState() {
    return controller.getState();
  }

  function presentationFor(state) {
    return mapRuntimePresentation(state, {
      storeStatus: storeStatus(),
      restoring,
      attached,
      suspended,
    });
  }

  function remember(result) {
    const live = liveState();
    committedSnapshot = {
      status: live.status,
      reason: live.reason,
      mode: live.mode,
      generation: live.generation,
      rev: live.rev,
      save: clone(live.save),
      events: [],
      intent: null,
      paused: live.paused === true,
      halted: live.halted === true,
      writer: live.writer ?? storeStatus().writer,
      read: clone(live.read),
    };
    return decorate(result ?? live);
  }

  function decorate(result) {
    const source = result && typeof result === 'object' ? result : liveState();
    const live = liveState();
    const merged = {
      status: source.status ?? live.status,
      reason: source.reason ?? null,
      mode: source.mode ?? live.mode,
      generation: source.generation ?? live.generation,
      save: source.save === undefined ? clone(live.save) : clone(source.save),
      events: Array.isArray(source.events) ? clone(source.events) : [],
      intent: source.intent == null ? null : clone(source.intent),
      paused: source.paused === true || live.paused === true,
      halted: source.halted === true || live.halted === true,
      writer: source.writer ?? live.writer ?? storeStatus().writer,
      rev: source.rev === undefined ? live.rev : source.rev,
      read: source.read === undefined ? clone(live.read) : clone(source.read),
    };
    if (source.acquire) merged.acquire = clone(source.acquire);
    merged.presentation = presentationFor(merged);
    merged.hero = clone(builders.hero);
    merged.restoring = restoring;
    merged.suspended = suspended;
    merged.attached = attached;
    return merged;
  }

  function reject(status, reason, extra = {}) {
    const live = liveState();
    return decorate({
      ...live,
      status,
      reason,
      events: [],
      intent: extra.intent ?? null,
      save: extra.keepSave === false ? null : live.save,
    });
  }

  function requireTokens(input, { combat = false, result = false } = {}) {
    if (!isPlainObject(input)) return reject('invalid', 'options-malformed');
    if (input.generation === undefined) return reject('invalid', 'generation-required');
    if (input.rev === undefined) return reject('invalid', 'revision-required');
    if (combat) {
      const checkpointId = input.checkpointId ?? input.baseCheckpointId;
      const seq = input.seq ?? input.baseSequence;
      if (checkpointId === undefined) return reject('invalid', 'checkpoint-id-required');
      if (seq === undefined) return reject('invalid', 'sequence-required');
    }
    const current = liveState();
    if (input.generation !== current.generation) return reject('stale', 'session-invalid');
    if (input.rev !== current.rev) return reject('stale', 'stale-revision');
    if (result) {
      for (const key of ['runId', 'step', 'branch', 'attempt', 'checkpointId', 'resultId']) {
        if (input[key] === undefined) return reject('invalid', 'result-identity-required');
      }
    }
    return null;
  }

  function writesBlocked() {
    if (restoring) return reject('rejected', 'restoration-in-progress');
    if (suspended) return reject('rejected', 'runtime-suspended');
    return null;
  }

  async function runMutation(work) {
    const blocked = writesBlocked();
    if (blocked) return blocked;
    operationCount += 1;
    try {
      const epoch = loadEpoch;
      const result = await work();
      if (epoch !== loadEpoch) return reject('stale', 'session-invalid');
      return remember(result);
    } finally {
      operationCount -= 1;
    }
  }

  function enqueueLifecycle(work) {
    const next = lifecycleChain.then(work, work);
    lifecycleChain = next.then(() => undefined, () => undefined);
    return next;
  }

  async function loadInternal(epoch) {
    restoring = true;
    suspended = false;
    try {
      const result = await controller.load();
      if (epoch !== loadEpoch) {
        return decorate({
          ...liveState(),
          status: 'stale',
          reason: 'session-invalid',
          events: [],
        });
      }
      restoring = false;
      return remember(result);
    } catch (error) {
      if (epoch === loadEpoch) restoring = false;
      throw error;
    }
  }

  async function load() {
    if (hidden() || suspended) return reject('rejected', 'runtime-suspended');
    if (loadTask) return loadTask;
    const epoch = ++loadEpoch;
    const task = loadInternal(epoch).finally(() => {
      if (loadTask === task) loadTask = null;
    });
    loadTask = task;
    return task;
  }

  function getState() {
    return decorate(liveState());
  }

  function getCommittedSnapshot() {
    if (!committedSnapshot) {
      return decorate({
        ...liveState(),
        events: [],
      });
    }
    return decorate({
      ...committedSnapshot,
      events: [],
    });
  }

  function getPresentation() {
    return presentationFor(getState());
  }

  function getHero() {
    return clone(builders.hero);
  }

  function tokens() {
    const state = liveState();
    return { generation: state.generation, rev: state.rev };
  }

  function economy(method) {
    return async (input = {}) => {
      const missing = requireTokens(input);
      if (missing) return missing;
      return runMutation(() => commands[method](controller, input));
    };
  }

  async function depart(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.departExpedition(input));
  }

  async function visitRouteStop(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.visitRouteStop(input));
  }

  async function retreat(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.retreatExpedition(input));
  }

  async function dismissReport(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.dismissExpeditionReport(input));
  }

  async function startBattle(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.startBattle(input));
  }

  async function retryBattle(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.retryBattle(input));
  }

  function staleCombatIntent(input) {
    const live = liveState();
    if (input.generation !== live.generation) return reject('stale', 'session-invalid');
    if (input.rev !== live.rev) return reject('stale', 'stale-revision');
    const checkpoint = live.save?.run?.checkpoint;
    const checkpointId = input.checkpointId ?? input.baseCheckpointId;
    const seq = input.seq ?? input.baseSequence;
    if (checkpoint && (checkpointId !== checkpoint.id || seq !== checkpoint.seq)) {
      return reject('stale', 'intent-stale');
    }
    return null;
  }

  async function confirmPlayerAction(input = {}) {
    const missing = requireTokens(input, { combat: true });
    if (missing) return missing;
    const blocked = writesBlocked();
    if (blocked) return blocked;
    const stale = staleCombatIntent(input);
    if (stale) return stale;
    if (actorSide(liveState().save) === 'enemy') {
      return reject('rejected', 'enemy-turn');
    }
    return runMutation(() => controller.confirmAction(input));
  }

  function prepareEnemyIntent(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    const blocked = writesBlocked();
    if (blocked) return blocked;
    const live = liveState();
    if (input.generation !== live.generation) return reject('stale', 'session-invalid');
    if (input.rev !== live.rev) return reject('stale', 'stale-revision');
    const prepared = controller.prepareEnemyIntent();
    if (prepared.status !== 'ok') return remember(prepared);
    const intent = {
      ...prepared.intent,
      generation: live.generation,
      rev: live.rev,
    };
    return decorate({ ...prepared, intent, rev: live.rev });
  }

  async function confirmEnemyAction(input = {}) {
    const missing = requireTokens(input, { combat: true });
    if (missing) return missing;
    const blocked = writesBlocked();
    if (blocked) return blocked;
    const stale = staleCombatIntent(input);
    if (stale) return stale;
    if (actorSide(liveState().save) !== 'enemy') {
      return reject('rejected', 'player-turn');
    }
    return runMutation(() => controller.confirmAction(input));
  }

  async function acknowledgeResult(input = {}) {
    const missing = requireTokens(input, { result: true });
    if (missing) return missing;
    return runMutation(() => controller.acknowledgeResult(input));
  }

  async function retrySave(input = {}) {
    if (liveState().halted) return reject('halted', 'reload-required');
    const missing = requireTokens(input);
    if (missing) return missing;
    return runMutation(() => controller.retrySave());
  }

  function suspend() {
    // Invalidate synchronously. The browser may freeze the page before
    // the next microtask. Only completion waits for earlier lifecycle work.
    suspended = true;
    restoring = false;
    const epoch = ++loadEpoch;
    loadTask = null;
    const release = controller.suspend();
    return enqueueLifecycle(async () => {
      const result = await release;
      return epoch === loadEpoch ? remember(result) : reject('stale', 'session-invalid');
    });
  }

  function resume() {
    if (hidden()) return suspend();
    const epoch = loadEpoch;
    restoring = true;
    return enqueueLifecycle(() => {
      if (epoch !== loadEpoch) return reject('stale', 'session-invalid');
      if (hidden()) {
        void suspend();
        return reject('rejected', 'runtime-suspended');
      }
      suspended = false;
      return load();
    });
  }

  function detachListeners() {
    if (documentTarget && typeof documentTarget.removeEventListener === 'function') {
      documentTarget.removeEventListener('visibilitychange', onVisibility);
    }
    if (windowTarget && typeof windowTarget.removeEventListener === 'function') {
      windowTarget.removeEventListener('pagehide', onPageHide);
      windowTarget.removeEventListener('pageshow', onPageShow);
    }
    documentTarget = null;
    windowTarget = null;
    attached = false;
  }

  function attach({ document: nextDocument, window: nextWindow } = {}) {
    if (!nextDocument || typeof nextDocument.addEventListener !== 'function'
      || typeof nextDocument.removeEventListener !== 'function') {
      throw new TypeError('document event target is required');
    }
    if (!nextWindow || typeof nextWindow.addEventListener !== 'function'
      || typeof nextWindow.removeEventListener !== 'function') {
      throw new TypeError('window event target is required');
    }
    if (attached && documentTarget === nextDocument && windowTarget === nextWindow) {
      return getState();
    }
    if (attached) detachListeners();
    documentTarget = nextDocument;
    windowTarget = nextWindow;
    documentTarget.addEventListener('visibilitychange', onVisibility);
    windowTarget.addEventListener('pagehide', onPageHide);
    windowTarget.addEventListener('pageshow', onPageShow);
    attached = true;
    if (hidden()) void suspend();
    return getState();
  }

  async function detach() {
    detachListeners();
    return suspend();
  }

  /**
   * Bird appearance stays outside the synchronous camp mutation.
   * Original generation and revision are preserved across the await.
   */
  async function chooseBirdAppearance(input = {}) {
    const missing = requireTokens(input);
    if (missing) return missing;
    const blocked = writesBlocked();
    if (blocked) return blocked;
    const { signal } = input;
    if (signal?.aborted) return reject('stale', 'bird-choice-cancelled');
    const captured = { generation: input.generation, rev: input.rev };
    const live = liveState();
    if (live.save?.birdForm) {
      return decorate({
        ...live,
        status: 'ok',
        reason: 'bird-already-met',
        plumage: live.save.birdForm,
        events: [],
      });
    }
    const chooser = typeof input.choose === 'function' ? input.choose : chooseBird;
    if (typeof chooser !== 'function') return reject('invalid', 'bird-choice-required');

    let plumage;
    try {
      plumage = await chooser();
    } catch {
      return reject('rejected', 'bird-choice-failed');
    }

    if (signal?.aborted) return reject('stale', 'bird-choice-cancelled');
    const after = liveState();
    if (after.generation !== captured.generation) {
      return reject('stale', 'session-invalid');
    }
    if (after.rev !== captured.rev) {
      return reject('stale', 'stale-revision');
    }
    if (suspended || restoring) {
      return reject('stale', suspended ? 'runtime-suspended' : 'restoration-in-progress');
    }
    return economy('meetBird')({ ...captured, plumage });
  }

  function getRuntimeStatus() {
    return {
      instanceId,
      attached,
      restoring,
      suspended,
      outstandingOperations: operationCount,
      loadInFlight: loadTask != null,
      writer: storeStatus(),
      generation: liveState().generation,
      rev: liveState().rev,
    };
  }

  return {
    load,
    reload: load,
    getState,
    getCommittedSnapshot,
    getPresentation,
    getHero,
    tokens,
    buildHousing: economy('buildHousing'),
    inviteResident: economy('inviteResident'),
    togglePartyMember: economy('togglePartyMember'),
    trainResident: economy('trainResident'),
    assignJob: economy('assignJob'),
    collectJob: economy('collectJob'),
    collectAllJobs: economy('collectAllJobs'),
    craftItem: economy('craftItem'),
    meetBird: economy('meetBird'),
    recruitBird: economy('recruitBird'),
    chooseBirdAppearance,
    depart,
    visitRouteStop,
    retreat,
    dismissReport,
    startBattle,
    retryBattle,
    confirmPlayerAction,
    prepareEnemyIntent,
    confirmEnemyAction,
    ...(arena?{async commitArena(input={}){
      const missing=requireTokens(input,{combat:true});
      return missing??runMutation(()=>controller.commitArena(input));
    }}:{}),
    acknowledgeResult,
    retrySave,
    suspend,
    resume,
    attach,
    detach,
    getRuntimeStatus,
    createInitialCamp,
  };
}

export { mapRuntimePresentation };
