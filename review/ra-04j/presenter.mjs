// RA-04J expedition combat presenter.
// Renders committed checkpoints. Sends intents through the approved runtime.
// Persist first, animate second. Never settles, awards loot, or writes storage.

import { COMBAT_HANDOFF_KINDS } from '../ra-04i/adapter.mjs';
import {
  actionNeedsTarget,
  buildViewModel,
  clone,
  defaultTargetSlot,
} from './model.mjs';
import { createBattleView } from './view.mjs';

function defaultClock() {
  return {
    now: () => (typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now()),
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  };
}

function prefersReducedMotion(win) {
  try {
    return win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  } catch {
    return false;
  }
}

function tokensOf(snapshot, checkpoint) {
  return {
    generation: snapshot.generation,
    rev: snapshot.rev == null ? 0 : snapshot.rev,
    checkpointId: checkpoint?.id,
    seq: checkpoint?.seq,
    actorSlot: checkpoint?.actorSlot,
  };
}

function sameTokens(a, b) {
  return a && b
    && a.generation === b.generation
    && a.rev === b.rev
    && a.checkpointId === b.checkpointId
    && a.seq === b.seq
    && (a.actorSlot ?? null) === (b.actorSlot ?? null);
}

export function createExpeditionCombatPresenter({
  runtime,
  root = null,
  view = null,
  document: doc = globalThis.document,
  window: win = globalThis.window,
  onResult = null,
  onFailure = null,
  background = null,
  reducedMotion,
  clock,
  enemyDelayMs = 400,
  animationMs = 800,
  autoEnemy = true,
} = {}) {
  if (!runtime || typeof runtime.confirmPlayerAction !== 'function') {
    throw new TypeError('approved camp runtime is required');
  }

  const timer = clock ?? defaultClock();
  const motionReduced = reducedMotion ?? prefersReducedMotion(win);
  const enemyWait = motionReduced ? 0 : enemyDelayMs;
  const animWait = motionReduced ? 0 : animationMs;

  let battleView = view;
  if (!battleView && root) {
    battleView = createBattleView({
      root,
      document: doc,
      window: win,
      background,
      reducedMotion: motionReduced,
    });
  }

  let destroyed = false;
  let processing = false;
  let animating = false;
  let locked = false;
  let targetSlot = null;
  let rendered = null;
  let viewModel = null;
  let lastPayload = null;
  let enemyTicket = null;
  let animationTicket = null;
  let handedResultId = null;
  let resultNotified = false;
  let pendingRetry = null;
  const timeouts = new Set();
  const waiters = new Map();
  const trace = [];
  const idleWaiters = [];

  function record(entry) {
    trace.push({ at: timer.now(), ...entry });
  }

  function later(fn, ms) {
    const id = timer.setTimeout(() => {
      timeouts.delete(id);
      waiters.delete(id);
      if (!destroyed) fn();
    }, ms);
    timeouts.add(id);
    return id;
  }

  function wait(ms) {
    return new Promise((resolve) => {
      const id = later(resolve, ms);
      waiters.set(id, resolve);
    });
  }

  function clearTimers() {
    for (const id of timeouts) timer.clearTimeout(id);
    for (const resolve of waiters.values()) resolve();
    timeouts.clear();
    waiters.clear();
    enemyTicket = null;
    animationTicket = null;
  }

  function notifyIdle() {
    if (processing || animating) return;
    while (idleWaiters.length) idleWaiters.shift()();
  }

  function whenIdle() {
    if (!processing && !animating) return Promise.resolve(getState());
    return new Promise((resolve) => idleWaiters.push(() => resolve(getState())));
  }

  function liveSnapshot() {
    return runtime.getCommittedSnapshot();
  }

  function runtimeStatus() {
    return typeof runtime.getRuntimeStatus === 'function' ? runtime.getRuntimeStatus() : {};
  }

  function presentationOf(snapshot) {
    return snapshot?.presentation
      ?? (typeof runtime.getPresentation === 'function' ? runtime.getPresentation() : null);
  }

  function isSuspended(snapshot = liveSnapshot()) {
    const status = runtimeStatus();
    return status.suspended === true || snapshot?.suspended === true
      || presentationOf(snapshot)?.screen === 'suspended';
  }

  function isStalePayload(payload, snapshot) {
    if (!payload) return true;
    if (payload.generation !== snapshot.generation) return true;
    if (payload.rev !== (snapshot.rev == null ? 0 : snapshot.rev)) return true;
    return false;
  }

  function currentCheckpoint(snapshot = liveSnapshot()) {
    return snapshot?.save?.run?.checkpoint ?? null;
  }

  function captureRendered(snapshot = liveSnapshot()) {
    const checkpoint = currentCheckpoint(snapshot);
    rendered = tokensOf(snapshot, checkpoint);
    return rendered;
  }

  function renderFromCommitted(extras = {}) {
    const snapshot = liveSnapshot();
    const checkpoint = extras.checkpoint ?? currentCheckpoint(snapshot);
    captureRendered(snapshot);
    viewModel = buildViewModel(snapshot, {
      checkpoint,
      targetSlot,
      result: checkpoint?.result ?? extras.result ?? null,
    });
    targetSlot = viewModel.targetSlot;
    const actorEnemy = viewModel.actor?.side === 'enemy';
    const recovery = extras.recovery ?? recoveryState(snapshot);
    battleView?.render(viewModel, {
      locked: locked || processing || animating || actorEnemy || viewModel.phase === 'result' || !!recovery,
      heading: extras.heading,
      message: extras.message,
      enemyMessage: extras.enemyMessage,
      recovery,
      keepVisualHp: extras.keepVisualHp === true,
    });
    return viewModel;
  }

  function recoveryState(snapshot) {
    const presentation = presentationOf(snapshot);
    if (!presentation) return null;
    if (presentation.reloadRequired || presentation.screen === 'uncertain-save-outcome') {
      return {
        message: 'Save outcome is uncertain. Reload to restore the committed battle.',
        reload: true,
        tokens: rendered,
      };
    }
    if (presentation.retrySaveAllowed || presentation.screen === 'confirmed-save-failure') {
      return {
        message: 'Save unavailable. The last committed battle is still shown.',
        retry: true,
        tokens: rendered,
      };
    }
    if (presentation.readOnly || presentation.screen === 'read-only-writer-conflict') {
      return {
        message: 'This battle is read-only.',
        tokens: rendered,
      };
    }
    if (isSuspended(snapshot)) {
      return {
        message: 'Session suspended.',
        tokens: rendered,
      };
    }
    return null;
  }

  function hideBattle() {
    battleView?.pause?.();
    if (root) root.hidden = true;
  }

  function showBattle() {
    if (root) root.hidden = false;
  }

  async function notifyResult(checkpoint, snapshot) {
    const resultId = checkpoint?.result?.resultId ?? null;
    if (resultNotified && handedResultId === resultId) return;
    resultNotified = true;
    handedResultId = resultId;
    locked = true;
    clearTimers();
    record({ type: 'result-handoff', resultId, outcome: checkpoint?.result?.outcome ?? null });
    if (typeof onResult === 'function') {
      await onResult({
        kind: 'settle',
        generation: snapshot.generation,
        rev: snapshot.rev,
        checkpoint: clone(checkpoint),
        result: clone(checkpoint?.result ?? null),
        identity: checkpoint?.result ? {
          runId: snapshot.save?.run?.id,
          step: snapshot.save?.run?.step,
          branch: snapshot.save?.run?.branch,
          attempt: checkpoint.encounter?.attempt,
          checkpointId: checkpoint.id,
          resultId: checkpoint.result.resultId,
        } : null,
      });
    }
  }

  async function finishAnimation(afterModel, events, beforeUnits) {
    const ticket = {};
    animationTicket = ticket;
    animating = true;
    locked = true;
    record({ type: 'animate', events: clone(events ?? []), seq: afterModel?.seq ?? null });
    battleView?.playEvents(events ?? [], beforeUnits, afterModel);
    if (animWait > 0) {
      await wait(animWait);
    }
    if (destroyed || animationTicket !== ticket) {
      notifyIdle();
      return false;
    }
    const live = liveSnapshot();
    if (isSuspended(live) || !sameTokens(afterModel, tokensOf(live, currentCheckpoint(live)))) {
      processing = false;
      battleView?.settleVisuals(buildViewModel(liveSnapshot(), { targetSlot }));
      animating = false;
      notifyIdle();
      return false;
    }
    battleView?.settleVisuals(afterModel);
    animating = false;
    return true;
  }

  async function afterSuccessfulConfirm(result, beforeUnits) {
    const snapshot = liveSnapshot();
    const checkpoint = currentCheckpoint(snapshot);
    const events = Array.isArray(result?.events) ? result.events : [];
    record({
      type: 'commit',
      seq: checkpoint?.seq ?? null,
      checkpointId: checkpoint?.id ?? null,
      events: clone(events),
    });
    if (isSuspended(snapshot) || result.generation !== snapshot.generation || result.rev !== snapshot.rev) {
      processing = false;
      notifyIdle();
      return;
    }
    const afterModel = buildViewModel(snapshot, { checkpoint, targetSlot });
    const animated = await finishAnimation(afterModel, events, beforeUnits);
    if (!animated || destroyed) return;
    if (checkpoint?.phase === 'result' || snapshot.mode === 'settle') {
      renderFromCommitted({
        heading: checkpoint.result?.outcome === 'victory' ? 'Victory' : 'Defeat',
        message: checkpoint.result?.outcome === 'victory'
          ? 'The path ahead is clear.'
          : 'Your party can no longer fight.',
      });
      processing = false;
      notifyIdle();
      return;
    }
    locked = false;
    processing = false;
    renderFromCommitted();
    scheduleEnemyIfNeeded();
    notifyIdle();
  }

  function handleConfirmFailure(result, previousModel) {
    processing = false;
    locked = false;
    const snapshot = liveSnapshot();
    record({ type: 'confirm-failed', status: result?.status ?? null, reason: result?.reason ?? null });
    if (result?.status === 'halted' || presentationOf(snapshot)?.reloadRequired) {
      locked = true;
      renderFromCommitted({
        heading: 'Reload required',
        message: 'The save outcome is uncertain. Reload to continue.',
      });
    } else if (result?.status === 'paused' || presentationOf(snapshot)?.retrySaveAllowed) {
      pendingRetry = previousModel;
      renderFromCommitted({
        heading: 'Save unavailable',
        message: 'The previous committed battle is unchanged. Retry save to continue.',
      });
    } else if (result?.status === 'stale' || result?.reason === 'runtime-suspended') {
      renderFromCommitted();
    } else {
      renderFromCommitted({
        heading: 'Action not committed',
        message: result?.reason ?? 'The battle is unchanged.',
      });
    }
    if (typeof onFailure === 'function') onFailure(result);
    notifyIdle();
  }

  function scheduleEnemyIfNeeded() {
    if (!autoEnemy || destroyed || processing || animating) return;
    const snapshot = liveSnapshot();
    if (recoveryState(snapshot) || snapshot.mode !== 'resume') return;
    const checkpoint = currentCheckpoint(snapshot);
    if (!checkpoint || checkpoint.phase !== 'turn') return;
    const actor = checkpoint.combatants.find((unit) => unit.slot === checkpoint.actorSlot);
    if (!actor || actor.side !== 'enemy') return;
    const ticketTokens = tokensOf(snapshot, checkpoint);
    if (enemyTicket && sameTokens(enemyTicket.tokens, ticketTokens)) return;
    const ticket = { tokens: ticketTokens };
    enemyTicket = ticket;
    locked = true;
    const prepared = runtime.prepareEnemyIntent({
      generation: ticketTokens.generation,
      rev: ticketTokens.rev,
    });
    const intent = prepared.intent;
    const preview = buildViewModel(snapshot, { checkpoint, targetSlot });
    const target = intent?.targetSlot != null
      ? preview.units.find((unit) => unit.slot === intent.targetSlot)
      : null;
    const enemyMessage = intent
      ? (intent.action === 'Regrow'
        ? 'Regrow / Healing the Unrooted'
        : intent.action === 'Upheaval'
          ? 'Upheaval / All allies targeted'
          : `${intent.action}${target ? ` → ${target.name}` : ''}`)
      : `${actor.kind} is acting.`;
    renderFromCommitted({ enemyMessage });
    record({ type: 'enemy-scheduled', ...ticketTokens });
    later(() => {
      if (destroyed || enemyTicket !== ticket) return;
      enemyTicket = null;
      void runEnemyTurn(ticket);
    }, enemyWait);
  }

  async function runEnemyTurn(ticket) {
    if (destroyed || processing || animating) return;
    const snapshot = liveSnapshot();
    if (isSuspended(snapshot)) return;
    const checkpoint = currentCheckpoint(snapshot);
    const liveTokens = tokensOf(snapshot, checkpoint);
    if (!sameTokens(ticket.tokens, liveTokens)) {
      record({ type: 'enemy-stale', scheduled: ticket.tokens, live: liveTokens });
      return;
    }
    if (snapshot.mode !== 'resume' || checkpoint?.phase !== 'turn') return;
    processing = true;
    locked = true;
    const beforeUnits = clone(checkpoint.combatants);
    const prepared = runtime.prepareEnemyIntent({
      generation: ticket.tokens.generation,
      rev: ticket.tokens.rev,
    });
    record({ type: 'enemy-prepare', status: prepared.status, intent: clone(prepared.intent) });
    if (prepared.status !== 'ok' || !prepared.intent) {
      processing = false;
      handleConfirmFailure(prepared, viewModel);
      return;
    }
    const intent = prepared.intent;
    if (intent.checkpointId !== ticket.tokens.checkpointId || intent.seq !== ticket.tokens.seq
      || intent.actorSlot !== ticket.tokens.actorSlot) {
      processing = false;
      record({ type: 'enemy-intent-mismatch', intent: clone(intent) });
      renderFromCommitted();
      notifyIdle();
      return;
    }
    const confirmed = await runtime.confirmEnemyAction({
      generation: ticket.tokens.generation,
      rev: ticket.tokens.rev,
      checkpointId: ticket.tokens.checkpointId,
      seq: ticket.tokens.seq,
      actorSlot: ticket.tokens.actorSlot,
      action: intent.action,
      ...(intent.targetSlot !== undefined ? { targetSlot: intent.targetSlot } : {}),
    });
    record({ type: 'enemy-confirm', status: confirmed.status, reason: confirmed.reason ?? null });
    if (destroyed) return;
    if (confirmed.status !== 'ok') {
      handleConfirmFailure(confirmed, viewModel);
      return;
    }
    await afterSuccessfulConfirm(confirmed, beforeUnits);
  }

  async function submitPlayerAction(control) {
    if (destroyed || processing || animating || locked) {
      record({ type: 'player-ignored', reason: destroyed ? 'destroyed' : 'busy' });
      return { status: 'rejected', reason: 'busy' };
    }
    const snapshot = liveSnapshot();
    if (isSuspended(snapshot)) return { status: 'rejected', reason: 'runtime-suspended' };
    const checkpoint = currentCheckpoint(snapshot);
    if (!checkpoint || checkpoint.phase !== 'turn') {
      return { status: 'rejected', reason: 'phase-not-turn' };
    }
    const captured = {
      generation: control?.generation,
      rev: control?.rev,
      checkpointId: control?.checkpointId,
      seq: control?.seq,
      actorSlot: control?.actorSlot,
    };
    if (captured.generation === undefined || captured.rev === undefined
      || captured.checkpointId === undefined || captured.seq === undefined
      || captured.actorSlot === undefined) {
      return { status: 'invalid', reason: 'rendered-tokens-required' };
    }
    const action = control.action;
    const chosenTarget = actionNeedsTarget(action)
      ? (control.targetSlot ?? targetSlot)
      : undefined;
    processing = true;
    locked = true;
    renderFromCommitted();
    const beforeUnits = clone(checkpoint.combatants);
    const payload = {
      generation: captured.generation,
      rev: captured.rev,
      checkpointId: captured.checkpointId,
      seq: captured.seq,
      actorSlot: captured.actorSlot,
      action,
    };
    if (chosenTarget !== undefined && chosenTarget !== null) payload.targetSlot = chosenTarget;
    record({ type: 'player-confirm', payload: clone(payload) });
    const confirmed = await runtime.confirmPlayerAction(payload);
    record({ type: 'player-result', status: confirmed.status, reason: confirmed.reason ?? null });
    if (destroyed) return confirmed;
    if (confirmed.status !== 'ok') {
      handleConfirmFailure(confirmed, viewModel);
      return confirmed;
    }
    await afterSuccessfulConfirm(confirmed, beforeUnits);
    return confirmed;
  }

  function selectTarget(slot, control = rendered) {
    if (destroyed || processing || animating || locked) return viewModel;
    const snapshot = liveSnapshot();
    const checkpoint = currentCheckpoint(snapshot);
    if (recoveryState(snapshot) || !sameTokens(control, tokensOf(snapshot, checkpoint))) return viewModel;
    const next = defaultTargetSlot(checkpoint?.combatants, slot);
    if (next == null) return viewModel;
    targetSlot = next;
    record({ type: 'target', slot: next, tokens: clone(control) });
    return renderFromCommitted();
  }

  async function continueResult(control = rendered) {
    const snapshot = liveSnapshot();
    const checkpoint = currentCheckpoint(snapshot);
    if (destroyed || processing || animating || isSuspended(snapshot)
        || !sameTokens(control, tokensOf(snapshot, checkpoint))
        || checkpoint?.phase !== 'result' || snapshot.mode !== 'settle') return;
    hideBattle();
    await notifyResult(checkpoint, snapshot);
  }

  async function retrySave(control = rendered) {
    if (destroyed) return { status: 'rejected', reason: 'destroyed' };
    if (!control || control.generation === undefined || control.rev === undefined) {
      return { status: 'invalid', reason: 'rendered-tokens-required' };
    }
    const result = await runtime.retrySave({
      generation: control.generation,
      rev: control.rev,
    });
    record({ type: 'retry-save', status: result.status });
    if (result.status === 'ok' && !destroyed) {
      pendingRetry = null;
      locked = false;
      renderFromCommitted();
      scheduleEnemyIfNeeded();
    } else {
      renderFromCommitted();
    }
    return result;
  }

  async function reload(control = rendered) {
    if (destroyed || !sameTokens(control, rendered) || !sameTokens(control, tokensOf(liveSnapshot(), currentCheckpoint()))) return {status:'stale'};
    clearTimers();
    const loader = typeof runtime.reload === 'function' ? runtime.reload : runtime.load;
    const result = await loader.call(runtime);
    record({ type: 'reload', status: result.status, mode: result.mode });
    locked = true;
    clearTimers();
    if (destroyed || isSuspended()) return result;
    const snap = liveSnapshot();
    if (snap.mode === 'resume' || snap.mode === 'settle') {
      present({kind:snap.mode, generation:snap.generation, rev:snap.rev});
    } else {
      hideBattle();
      onFailure?.(result);
    }
    return result;
  }

  function presentSettle(payload, snapshot) {
    const checkpoint = currentCheckpoint(snapshot);
    captureRendered(snapshot);
    locked = true;
    clearTimers();
    processing = false;
    animating = false;
    showBattle();
    lastPayload = clone(payload);
    viewModel = buildViewModel(snapshot, {
      checkpoint,
      result: checkpoint.result,
    });
    battleView?.render(viewModel, {
      locked: true,
      heading: viewModel.result?.outcome === 'victory' ? 'Victory' : 'Defeat',
      message: 'Battle result saved.',
    });
    record({ type: 'present', kind: 'settle', resultId: checkpoint?.result?.resultId ?? null });
    if (resultNotified && handedResultId === (checkpoint?.result?.resultId ?? null)) {
      hideBattle();
      return { status: 'ok', replay: false, handoff: false };
    }
    void continueResult();
    return { status: 'ok', replay: false, handoff: true };
  }

  function presentCombat(payload, snapshot) {
    const checkpoint = currentCheckpoint(snapshot);
    if (!checkpoint) return { status: 'invalid', reason: 'checkpoint-missing' };
    lastPayload = clone(payload);
    resultNotified = false;
    handedResultId = null;
    processing = false;
    animating = false;
    locked = checkpoint.phase === 'result';
    targetSlot = defaultTargetSlot(checkpoint.combatants, targetSlot);
    showBattle();
    clearTimers();
    renderFromCommitted({
      checkpoint,
      heading: payload.kind === 'resume' ? 'Battle restored' : 'Expedition battle',
      message: payload.kind === 'resume'
        ? 'Pick up where you left off.'
        : 'Choose an action.',
    });
    record({
      type: 'present',
      kind: payload.kind,
      checkpointId: checkpoint.id,
      seq: checkpoint.seq,
      replay: false,
    });
    if (checkpoint.phase === 'result' || snapshot.mode === 'settle') {
      void continueResult();
      return { status: 'ok', replay: false };
    }
    scheduleEnemyIfNeeded();
    return { status: 'ok', replay: false };
  }

  function present(payload) {
    if (destroyed) return { status: 'rejected', reason: 'destroyed' };
    if (!payload || !COMBAT_HANDOFF_KINDS.includes(payload.kind)) {
      return { status: 'invalid', reason: 'combat-handoff-kind-invalid' };
    }
    const snapshot = liveSnapshot();
    if (isStalePayload(payload, snapshot)) {
      record({ type: 'present-stale', kind: payload.kind });
      return { status: 'stale', reason: 'session-invalid' };
    }
    if (isSuspended(snapshot)) {
      record({ type: 'present-suspended', kind: payload.kind });
      return { status: 'rejected', reason: 'runtime-suspended' };
    }
    const cp = currentCheckpoint(snapshot);
    const settling = payload.kind === 'settle';
    if (!cp || snapshot.mode !== (settling ? 'settle' : 'resume')
        || cp.phase !== (settling ? 'result' : 'turn')) return {status:'invalid', reason:'phase-mismatch'};
    if (payload.checkpoint && (payload.checkpoint.id !== cp.id || payload.checkpoint.seq !== cp.seq))
      return {status:'stale',reason:'checkpoint-mismatch'};
    if (processing || animating) {
      clearTimers();
      processing = animating = false;
      notifyIdle();
    }
    if (settling) return presentSettle(payload, snapshot);
    return presentCombat(payload, snapshot);
  }

  function syncLifecycle() {
    if (destroyed) return getState();
    const snapshot = liveSnapshot();
    if (isSuspended(snapshot)) {
      clearTimers();
      animating = false;
      processing = false;
      locked = true;
      battleView?.settleVisuals(buildViewModel(snapshot, { targetSlot }));
      battleView?.pause?.();
      notifyIdle();
      record({ type: 'suspended' });
      return getState();
    }
    if (rendered && rendered.generation !== snapshot.generation) {
      if (snapshot.mode === 'resume' || snapshot.mode === 'settle') {
        present({ kind: snapshot.mode, generation: snapshot.generation, rev: snapshot.rev });
      } else {
        hideBattle();
        onFailure?.(snapshot);
      }
    } else if (presentationOf(snapshot)?.reloadRequired || presentationOf(snapshot)?.retrySaveAllowed) {
      renderFromCommitted();
    }
    return getState();
  }

  function destroy() {
    destroyed = true;
    processing = false;
    animating = false;
    locked = true;
    clearTimers();
    battleView?.destroy();
    record({ type: 'destroy' });
    notifyIdle();
  }

  function getState() {
    return {
      destroyed,
      processing,
      animating,
      locked,
      targetSlot,
      rendered: clone(rendered),
      viewModel: clone(viewModel),
      lastPayload: clone(lastPayload),
      handedResultId,
      resultNotified,
      pendingRetry: pendingRetry != null,
    };
  }

  battleView?.setHandlers({
    onAction: (control) => { void submitPlayerAction(control); },
    onTarget: (slot, control) => { selectTarget(slot, control); },
    onContinue: (control) => { void continueResult(control); },
    onRetry: (control) => { void retrySave(control); },
    onReload: (control) => { void reload(control); },
  });

  return {
    present,
    destroy,
    whenIdle,
    syncLifecycle,
    selectTarget,
    chooseAction: (action, extra = {}) => submitPlayerAction({
      ...(extra.tokens ?? rendered),
      action,
      targetSlot: extra.targetSlot ?? targetSlot,
    }),
    continueResult,
    retrySave,
    reload,
    getState,
    getViewModel: () => clone(viewModel),
    getRenderedTokens: () => clone(rendered),
    getTrace: () => clone(trace),
  };
}

export { COMBAT_HANDOFF_KINDS };
