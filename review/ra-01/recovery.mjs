// Rootbound After - RA-01 legacy save recovery adapter.
// Pure, dependency-free. Never mutates inputs, touches storage,
// runs combat, awards rewards, or fabricates missing state.

const PHASE_TO_MODE = Object.freeze({ turn: 'resume', result: 'settle' });

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidCheckpoint(checkpoint, runId) {
  return (
    isPlainObject(checkpoint) &&
    typeof checkpoint.version === 'number' &&
    checkpoint.version === 1 &&
    isNonBlankString(checkpoint.id) &&
    isNonBlankString(checkpoint.runId) &&
    checkpoint.runId === runId &&
    (checkpoint.phase === 'turn' || checkpoint.phase === 'result')
  );
}

export function recoveryMode(run) {
  if (run === undefined || run === null) return 'idle';
  if (run.pending !== true) return 'route';
  const checkpoint = run.checkpoint;
  if (!isValidCheckpoint(checkpoint, run.id)) return 'retry';
  return PHASE_TO_MODE[checkpoint.phase];
}
