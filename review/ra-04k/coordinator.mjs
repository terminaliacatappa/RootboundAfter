// RA-04K recovery presentation coordinator.
// Reads approved RA-04F presentation state. Never writes storage, never
// invents Focus, never auto-retries an uncertain mutation, never steals a writer.

import { mapRuntimePresentation, SCREENS } from '../ra-04f/presentation.mjs';
import {
  ACTION_LABELS,
  PLAYER_COPY,
  RECOVERY_MODES,
  assertPlayerCopySafe,
} from './copy.mjs';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function readStatusOf(state) {
  return state?.read?.status ?? null;
}

function reasonOf(state) {
  return state?.reason ?? state?.read?.reason ?? state?.acquire?.reason ?? '';
}

function isInaccessible(state) {
  const readStatus = readStatusOf(state);
  if (readStatus === 'inaccessible') return true;
  const reason = reasonOf(state);
  return reason === 'storage-unavailable'
    || reason === 'storage-inaccessible'
    || reason === 'security-error'
    || reason === 'get-item-threw';
}

function isLocksUnavailable(state, presentation, storeStatus) {
  if (presentation?.writer === 'unsupported' || state?.writer === 'unsupported') return true;
  if (storeStatus?.locksSupported === false) return true;
  const reason = reasonOf(state);
  return reason === 'web-locks-unavailable' || state?.acquire?.reason === 'web-locks-unavailable';
}

function overlayKind(mode) {
  switch (mode) {
    case RECOVERY_MODES.CONFIRMED_SAVE_FAILURE:
    case RECOVERY_MODES.UNCERTAIN_SAVE:
    case RECOVERY_MODES.MALFORMED_SAVE:
    case RECOVERY_MODES.INACCESSIBLE_STORAGE:
    case RECOVERY_MODES.FUTURE_SAVE:
    case RECOVERY_MODES.SUSPENDED:
    case RECOVERY_MODES.UNLOADED:
      return 'overlay';
    case RECOVERY_MODES.WRITER_CONFLICT:
    case RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE:
    case RECOVERY_MODES.FIRST_CAMP:
    case RECOVERY_MODES.INTERRUPTED_ENCOUNTER:
    case RECOVERY_MODES.RESUMABLE_BATTLE:
    case RECOVERY_MODES.PENDING_RESULT:
    case RECOVERY_MODES.COMPLETED_REPORT:
      return 'banner';
    default:
      return 'hidden';
  }
}

function actionsFor(mode) {
  switch (mode) {
    case RECOVERY_MODES.FIRST_CAMP:
      return ['open-camp', 'invite', 'manage-party'];
    case RECOVERY_MODES.IDLE_CAMP:
      return ['manage-party', 'depart', 'camp-economy'];
    case RECOVERY_MODES.ACTIVE_EXPEDITION:
      return ['visit-stop', 'start-battle', 'retreat'];
    case RECOVERY_MODES.INTERRUPTED_ENCOUNTER:
      return ['retry-encounter'];
    case RECOVERY_MODES.RESUMABLE_BATTLE:
      return ['resume-battle'];
    case RECOVERY_MODES.PENDING_RESULT:
      return ['acknowledge-result'];
    case RECOVERY_MODES.COMPLETED_REPORT:
      return ['view-report', 'dismiss-report'];
    case RECOVERY_MODES.CONFIRMED_SAVE_FAILURE:
      return ['retry-save'];
    case RECOVERY_MODES.UNCERTAIN_SAVE:
      return ['reload'];
    case RECOVERY_MODES.WRITER_CONFLICT:
      return ['reacquire'];
    case RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE:
      return ['reread'];
    case RECOVERY_MODES.INACCESSIBLE_STORAGE:
    case RECOVERY_MODES.MALFORMED_SAVE:
    case RECOVERY_MODES.FUTURE_SAVE:
      return ['reread'];
    case RECOVERY_MODES.SUSPENDED:
    case RECOVERY_MODES.UNLOADED:
      return [];
    default:
      return [];
  }
}

function recoveryControls(mode) {
  return actionsFor(mode)
    .filter((id) => ACTION_LABELS[id])
    .map((id) => ({ id, label: ACTION_LABELS[id] }));
}

function modeFromPresentation(state, presentation) {
  const screen = presentation?.screen;
  if (screen === SCREENS.SUSPENDED || state?.suspended === true) return RECOVERY_MODES.SUSPENDED;
  if (screen === SCREENS.UNLOADED) return RECOVERY_MODES.UNLOADED;
  if (screen === SCREENS.UNCERTAIN_SAVE || presentation?.reloadRequired) return RECOVERY_MODES.UNCERTAIN_SAVE;
  if (screen === SCREENS.CONFIRMED_SAVE_FAILURE || presentation?.retrySaveAllowed) {
    return RECOVERY_MODES.CONFIRMED_SAVE_FAILURE;
  }
  if (screen === SCREENS.UNSUPPORTED_FUTURE || state?.mode === 'future') return RECOVERY_MODES.FUTURE_SAVE;
  if (screen === SCREENS.MALFORMED_OR_INACCESSIBLE || (state?.mode === 'blocked' && isInaccessible(state))) {
    return isInaccessible(state) ? RECOVERY_MODES.INACCESSIBLE_STORAGE : RECOVERY_MODES.MALFORMED_SAVE;
  }
  if (state?.mode === 'blocked' && isInaccessible(state)) return RECOVERY_MODES.INACCESSIBLE_STORAGE;
  if (state?.mode === 'blocked' && (readStatusOf(state) === 'malformed' || readStatusOf(state) === 'invalid')) {
    return RECOVERY_MODES.MALFORMED_SAVE;
  }
  if (screen === SCREENS.READ_ONLY_WRITER || presentation?.readOnly) {
    return isLocksUnavailable(state, presentation, null)
      ? RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE
      : RECOVERY_MODES.WRITER_CONFLICT;
  }
  if (screen === SCREENS.FIRST_CAMP || state?.status === 'missing') return RECOVERY_MODES.FIRST_CAMP;
  if (screen === SCREENS.RETRY_ENCOUNTER || state?.mode === 'retry') return RECOVERY_MODES.INTERRUPTED_ENCOUNTER;
  if (screen === SCREENS.RESUME_ENCOUNTER || state?.mode === 'resume') return RECOVERY_MODES.RESUMABLE_BATTLE;
  if (screen === SCREENS.PENDING_SETTLEMENT || state?.mode === 'settle') return RECOVERY_MODES.PENDING_RESULT;
  if (state?.save?.report && !state?.save?.run) return RECOVERY_MODES.COMPLETED_REPORT;
  if (screen === SCREENS.ROUTE || state?.mode === 'route') return RECOVERY_MODES.ACTIVE_EXPEDITION;
  if (screen === SCREENS.IDLE_CAMP || state?.mode === 'idle') return RECOVERY_MODES.IDLE_CAMP;
  return RECOVERY_MODES.IDLE_CAMP;
}

/**
 * Map a runtime snapshot plus RA-04F presentation onto a player recovery record.
 */
export function mapRecoveryPresentation(state = {}, extras = {}) {
  const source = isPlainObject(state) ? state : {};
  const presentation = extras.presentation
    ?? source.presentation
    ?? mapRuntimePresentation(source, {
      storeStatus: extras.storeStatus ?? null,
      restoring: extras.restoring === true,
      attached: extras.attached === true,
      suspended: extras.suspended === true || source.suspended === true,
    });

  let mode = modeFromPresentation(source, presentation);
  if ((mode === RECOVERY_MODES.WRITER_CONFLICT || presentation.screen === SCREENS.READ_ONLY_WRITER)
    && isLocksUnavailable(source, presentation, extras.storeStatus)) {
    mode = RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE;
  }
  if (presentation.screen === SCREENS.MALFORMED_OR_INACCESSIBLE) {
    mode = isInaccessible(source) ? RECOVERY_MODES.INACCESSIBLE_STORAGE : RECOVERY_MODES.MALFORMED_SAVE;
  }

  const copy = PLAYER_COPY[mode];
  const text = `${copy.title}. ${copy.body}`;
  assertPlayerCopySafe(text);
  for (const action of recoveryControls(mode)) assertPlayerCopySafe(action.label);

  const mutationsPaused = mode === RECOVERY_MODES.CONFIRMED_SAVE_FAILURE
    || mode === RECOVERY_MODES.UNCERTAIN_SAVE
    || mode === RECOVERY_MODES.WRITER_CONFLICT
    || mode === RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE
    || mode === RECOVERY_MODES.MALFORMED_SAVE
    || mode === RECOVERY_MODES.INACCESSIBLE_STORAGE
    || mode === RECOVERY_MODES.FUTURE_SAVE
    || mode === RECOVERY_MODES.SUSPENDED
    || mode === RECOVERY_MODES.UNLOADED;

  return {
    mode,
    screen: presentation.screen,
    gameplayScreen: presentation.gameplayScreen,
    title: copy.title,
    body: copy.body,
    text,
    surface: overlayKind(mode),
    actions: actionsFor(mode),
    controls: recoveryControls(mode),
    mutationsPaused,
    readOnly: presentation.readOnly === true || mutationsPaused,
    retrySaveAllowed: mode === RECOVERY_MODES.CONFIRMED_SAVE_FAILURE,
    reloadRequired: mode === RECOVERY_MODES.UNCERTAIN_SAVE,
    reacquireAllowed: mode === RECOVERY_MODES.WRITER_CONFLICT,
    autoRetry: false,
    autoSettle: false,
    autoRestartEncounter: false,
    replayCommittedWork: false,
    showUncommittedRewards: false,
    destructiveResetOffered: false,
    stealWriter: false,
    presentation: clone(presentation),
  };
}

export function createRecoveryCoordinator({
  runtime,
  view = null,
  camp = null,
  presenter = null,
  onChange = null,
} = {}) {
  if (!runtime || typeof runtime.getState !== 'function') {
    throw new TypeError('approved camp runtime is required');
  }

  let destroyed = false;
  let epoch = 0;
  let rendered = null;
  let lastRecord = null;
  let campRef = camp;
  let presenterRef = presenter;
  let busy = false;
  let syncing = false;

  function liveState() {
    return runtime.getState();
  }

  function tokens() {
    const state = liveState();
    return {
      generation: state.generation,
      rev: state.rev == null ? 0 : state.rev,
    };
  }

  function currentRecord() {
    const state = liveState();
    const status = typeof runtime.getRuntimeStatus === 'function' ? runtime.getRuntimeStatus() : {};
    return mapRecoveryPresentation(state, {
      presentation: state.presentation ?? runtime.getPresentation?.(),
      storeStatus: status.writer ?? null,
      restoring: status.restoring === true,
      attached: status.attached === true,
      suspended: status.suspended === true || state.suspended === true,
    });
  }

  function render(record = currentRecord()) {
    lastRecord = record;
    rendered = tokens();
    view?.render(record);
    if (typeof onChange === 'function') onChange(clone(record));
    return record;
  }

  function battleVisible() {
    if (!presenterRef || typeof presenterRef.getState !== 'function') return false;
    const presenterState = presenterRef.getState();
    const mode = liveState().mode;
    return presenterState
      && presenterState.destroyed !== true
      && presenterState.rendered != null
      && (mode === 'resume' || mode === 'settle');
  }

  async function restoreCombatIfNeeded() {
    if (!presenterRef || typeof presenterRef.syncLifecycle !== 'function') return;
    presenterRef.syncLifecycle();
    const state = liveState();
    if (state.suspended || state.presentation?.screen === 'suspended') return;
    if (state.mode === 'resume' || state.mode === 'settle') {
      const presenterState = presenterRef.getState();
      if (!presenterState.rendered
        || presenterState.rendered.generation !== state.generation
        || presenterState.rendered.rev !== (state.rev == null ? 0 : state.rev)) {
        presenterRef.present({
          kind: state.mode === 'settle' ? 'settle' : 'resume',
          generation: state.generation,
          rev: state.rev == null ? 0 : state.rev,
        });
      }
    }
  }

  function refreshCamp() {
    if (!campRef || typeof campRef.open !== 'function') return;
    const state = liveState();
    if (state.save?.report && !state.save?.run) campRef.open('expedition');
    else if (state.save?.run) campRef.open('expedition');
    else campRef.open('camp');
  }

  function syncLifecycle() {
    if (destroyed) return lastRecord;
    if (syncing) return lastRecord ?? currentRecord();
    syncing = true;
    epoch += 1;
    try {
      presenterRef?.syncLifecycle?.();
      const record = render();
      if (record.mode !== RECOVERY_MODES.SUSPENDED && record.mode !== RECOVERY_MODES.UNLOADED) {
        if (!battleVisible()) refreshCamp();
      }
      return record;
    } finally {
      syncing = false;
    }
  }

  async function act(actionId, control = rendered) {
    if (destroyed) return { status: 'rejected', reason: 'destroyed' };
    if (busy) return { status: 'rejected', reason: 'busy' };
    const record = currentRecord();
    if (!record.actions.includes(actionId) && !record.controls.some((entry) => entry.id === actionId)) {
      return { status: 'rejected', reason: 'action-unavailable' };
    }
    const capturedEpoch = epoch;
    busy = true;
    try {
      if (actionId === 'retry-save') {
        if (record.mode !== RECOVERY_MODES.CONFIRMED_SAVE_FAILURE) {
          return { status: 'rejected', reason: 'retry-not-allowed' };
        }
        const stamp = control ?? tokens();
        const result = presenterRef && battleVisible()
          ? await presenterRef.retrySave(presenterRef.getRenderedTokens?.() ?? stamp)
          : await runtime.retrySave({ generation: stamp.generation, rev: stamp.rev });
        if (capturedEpoch !== epoch || destroyed) return { status: 'stale', reason: 'session-invalid' };
        await restoreCombatIfNeeded();
        refreshCamp();
        render();
        return result;
      }
      if (actionId === 'reload' || actionId === 'reacquire' || actionId === 'reread') {
        if (actionId === 'reload' && record.mode !== RECOVERY_MODES.UNCERTAIN_SAVE
          && record.mode !== RECOVERY_MODES.INACCESSIBLE_STORAGE
          && record.mode !== RECOVERY_MODES.MALFORMED_SAVE
          && record.mode !== RECOVERY_MODES.FUTURE_SAVE) {
          // Uncertain outcome must use reload. Other reread actions are separate.
        }
        if (record.autoRetry) return { status: 'rejected', reason: 'auto-retry-forbidden' };
        const loader = typeof runtime.reload === 'function' ? runtime.reload : runtime.load;
        const result = await loader.call(runtime);
        if (capturedEpoch !== epoch || destroyed) return { status: 'stale', reason: 'session-invalid' };
        await restoreCombatIfNeeded();
        refreshCamp();
        render();
        return result;
      }
      return { status: 'rejected', reason: 'action-not-coordinator-owned' };
    } finally {
      busy = false;
    }
  }

  function bind({ camp: nextCamp, presenter: nextPresenter } = {}) {
    if (nextCamp) campRef = nextCamp;
    if (nextPresenter) presenterRef = nextPresenter;
    return getState();
  }

  function destroy() {
    destroyed = true;
    epoch += 1;
    view?.destroy?.();
    lastRecord = null;
    rendered = null;
  }

  function getState() {
    return {
      destroyed,
      busy,
      syncing,
      epoch,
      rendered: clone(rendered),
      record: clone(lastRecord),
    };
  }

  view?.setHandlers?.({
    onAction: (actionId, control) => { void act(actionId, control); },
  });

  return {
    map: mapRecoveryPresentation,
    current: currentRecord,
    render,
    sync: syncLifecycle,
    syncLifecycle,
    act,
    bind,
    destroy,
    getState,
    getRecord: () => clone(lastRecord ?? currentRecord()),
  };
}

export { RECOVERY_MODES, PLAYER_COPY, SCREENS };
