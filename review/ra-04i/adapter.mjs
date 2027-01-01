// RA-04I combat presentation boundary for RA-04J.
// Receives committed combat snapshots only. Does not render battle.js,
// invent Focus, settle results, or write storage.

export const COMBAT_HANDOFF_KINDS = Object.freeze(['start', 'retry', 'resume', 'settle']);

/**
 * Contract for RA-04J:
 *
 * combat.present({
 *   kind: 'start' | 'retry' | 'resume' | 'settle',
 *   generation,          // committed runtime generation
 *   rev,                 // committed save revision
 *   mode,                // resume or settle after a successful start/retry
 *   snapshot,            // clone of runtime.getCommittedSnapshot()
 *   checkpoint,          // committed run.checkpoint, or null
 *   result,              // committed checkpoint.result when kind is settle
 *   identity,            // { runId, step, branch, attempt, checkpointId, resultId } or null
 *   focus,               // starting Focus used for start/retry; null for resume/settle
 *   branch,
 *   step,
 * })
 *
 * RA-04J must:
 * - render from the committed checkpoint
 * - send intents through runtime.confirmPlayerAction / prepareEnemyIntent / confirmEnemyAction
 * - never call window.startBattle for expeditions
 * - never clear run.pending
 * - never acknowledge or settle locally
 * - ignore a payload whose generation or revision is no longer current
 *
 * Starting Focus is supplied by the camp caller through startingFocus.
 * Resume uses Focus already stored on the committed checkpoint.
 */
export function createCombatPresentationAdapter(present) {
  if (typeof present !== 'function') {
    throw new TypeError('present callback is required');
  }
  return {
    present(payload) {
      if (!payload || !COMBAT_HANDOFF_KINDS.includes(payload.kind)) {
        throw new Error('combat-handoff-kind-invalid');
      }
      if (payload.generation === undefined || payload.rev === undefined) {
        throw new Error('combat-handoff-tokens-required');
      }
      return present(payload);
    },
  };
}
