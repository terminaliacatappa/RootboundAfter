// Rootbound After - RA-04F UI-independent recovery presentation.
// Maps controller status onto existing camp and expedition screens.
// Never writes storage, never replays committed work, never invents Focus.

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const SCREENS = Object.freeze({
  UNLOADED: 'unloaded',
  SUSPENDED: 'suspended',
  FIRST_CAMP: 'first-camp',
  IDLE_CAMP: 'idle-camp',
  ROUTE: 'route',
  RETRY_ENCOUNTER: 'retry-encounter',
  RESUME_ENCOUNTER: 'resume-encounter',
  PENDING_SETTLEMENT: 'pending-settlement',
  READ_ONLY_WRITER: 'read-only-writer-conflict',
  CONFIRMED_SAVE_FAILURE: 'confirmed-save-failure',
  UNCERTAIN_SAVE: 'uncertain-save-outcome',
  MALFORMED_OR_INACCESSIBLE: 'malformed-or-inaccessible-save',
  UNSUPPORTED_FUTURE: 'unsupported-future-save',
});

function writerOf(state, storeStatus) {
  return state?.writer ?? storeStatus?.writer ?? null;
}

function readStatusOf(state) {
  return state?.read?.status ?? null;
}

function isWriterConflict(state, storeStatus) {
  const writer = writerOf(state, storeStatus);
  if (writer === 'readonly' || writer === 'unsupported') return true;
  if (state?.reason === 'writer-conflict' || state?.reason === 'web-locks-unavailable') return true;
  if (state?.acquire?.reason === 'writer-conflict' || state?.acquire?.reason === 'web-locks-unavailable') {
    return true;
  }
  return storeStatus?.locksSupported === false;
}

function isMalformedOrInaccessible(state) {
  const readStatus = readStatusOf(state);
  if (readStatus === 'malformed' || readStatus === 'invalid' || readStatus === 'inaccessible') return true;
  const reason = state?.reason ?? state?.read?.reason ?? '';
  return reason === 'malformed-json'
    || reason === 'raw-not-string'
    || reason === 'camp-structure-invalid'
    || reason === 'save-not-object'
    || reason === 'rev-invalid'
    || reason === 'storage-unavailable'
    || reason === 'storage-inaccessible'
    || reason === 'security-error'
    || reason === 'get-item-threw';
}

function gameplayScreen(state) {
  if (state?.status === 'missing' || readStatusOf(state) === 'missing') return SCREENS.FIRST_CAMP;
  switch (state?.mode) {
    case 'idle': return SCREENS.IDLE_CAMP;
    case 'route': return SCREENS.ROUTE;
    case 'retry': return SCREENS.RETRY_ENCOUNTER;
    case 'resume': return SCREENS.RESUME_ENCOUNTER;
    case 'settle': return SCREENS.PENDING_SETTLEMENT;
    case 'future': return SCREENS.UNSUPPORTED_FUTURE;
    case 'blocked':
      return isMalformedOrInaccessible(state) ? SCREENS.MALFORMED_OR_INACCESSIBLE : SCREENS.READ_ONLY_WRITER;
    default:
      return state?.status === 'unloaded' ? SCREENS.UNLOADED : SCREENS.IDLE_CAMP;
  }
}

/**
 * Map a runtime/controller snapshot onto a presentation record.
 * Failure and recovery screens take priority over gameplay screens.
 * `events` from a just-committed confirm may be shown once by the caller;
 * this mapper always reports replayCommittedWork: false.
 */
export function mapRuntimePresentation(state = {}, extras = {}) {
  const storeStatus = extras.storeStatus ?? null;
  const restoring = extras.restoring === true;
  const attached = extras.attached === true;
  const suspended = extras.suspended === true || state.status === 'suspended';
  const writer = writerOf(state, storeStatus);
  const canWrite = storeStatus?.canWrite === true && !state.paused && !state.halted && !restoring && !suspended;

  let screen = gameplayScreen(state);
  let pause = false;
  let reloadRequired = false;
  let retrySaveAllowed = false;
  let readOnly = false;
  let writable = canWrite;

  if (suspended) {
    screen = SCREENS.SUSPENDED;
    writable = false;
  } else if (state.status === 'unloaded' && !restoring) {
    screen = SCREENS.UNLOADED;
    writable = false;
  } else if (state.halted || state.status === 'halted') {
    screen = SCREENS.UNCERTAIN_SAVE;
    reloadRequired = true;
    pause = true;
    writable = false;
  } else if (state.paused || state.status === 'paused') {
    screen = SCREENS.CONFIRMED_SAVE_FAILURE;
    retrySaveAllowed = true;
    pause = true;
    writable = false;
  } else if (state.mode === 'future' || state.status === 'future' || readStatusOf(state) === 'future') {
    screen = SCREENS.UNSUPPORTED_FUTURE;
    readOnly = true;
    writable = false;
  } else if (isMalformedOrInaccessible(state) || (state.mode === 'blocked' && isMalformedOrInaccessible(state))) {
    screen = SCREENS.MALFORMED_OR_INACCESSIBLE;
    readOnly = true;
    writable = false;
  } else if (state.mode === 'blocked' || isWriterConflict(state, storeStatus)) {
    if (isMalformedOrInaccessible(state)) {
      screen = SCREENS.MALFORMED_OR_INACCESSIBLE;
    } else if (isWriterConflict(state, storeStatus) || state.reason === 'writer-conflict') {
      screen = SCREENS.READ_ONLY_WRITER;
    } else {
      screen = SCREENS.MALFORMED_OR_INACCESSIBLE;
    }
    readOnly = true;
    writable = false;
  } else if (isWriterConflict(state, storeStatus) && state.status !== 'missing') {
    screen = SCREENS.READ_ONLY_WRITER;
    readOnly = true;
    writable = false;
  }

  if (isWriterConflict(state, storeStatus) && screen !== SCREENS.UNCERTAIN_SAVE
    && screen !== SCREENS.CONFIRMED_SAVE_FAILURE
    && screen !== SCREENS.UNSUPPORTED_FUTURE
    && screen !== SCREENS.MALFORMED_OR_INACCESSIBLE
    && screen !== SCREENS.SUSPENDED
    && screen !== SCREENS.UNLOADED) {
    // A readable save on a second instance stays visible and read-only.
    if (state.status === 'missing' || state.mode === 'idle' || state.mode === 'route'
      || state.mode === 'retry' || state.mode === 'resume' || state.mode === 'settle'
      || state.status === 'ok' || state.status === 'retry') {
      screen = SCREENS.READ_ONLY_WRITER;
    }
    readOnly = true;
    writable = false;
  }

  const mode = state.mode ?? null;
  return {
    screen,
    mode,
    status: state.status ?? null,
    reason: state.reason ?? null,
    generation: state.generation,
    rev: state.rev ?? null,
    paused: state.paused === true,
    halted: state.halted === true,
    writer,
    pause,
    reloadRequired,
    retrySaveAllowed,
    readOnly,
    writable,
    restoring,
    attached,
    replayCommittedWork: false,
    animateCommittedEvents: false,
    autoSettle: false,
    autoRetry: false,
    gameplayScreen: gameplayScreen(state),
  };
}

export function presentationFromController(controller, extras = {}) {
  const state = typeof controller?.getState === 'function' ? controller.getState() : {};
  return mapRuntimePresentation(isPlainObject(state) ? state : {}, extras);
}

export { SCREENS };
