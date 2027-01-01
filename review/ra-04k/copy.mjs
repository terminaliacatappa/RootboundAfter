// RA-04K player-facing recovery copy.
// Warm, plain language. No status codes, revision numbers, checkpoint IDs,
// or developer terms. Functional only; no new story or lore.

export const RECOVERY_MODES = Object.freeze({
  UNLOADED: 'unloaded',
  FIRST_CAMP: 'first-camp',
  IDLE_CAMP: 'idle-camp',
  ACTIVE_EXPEDITION: 'active-expedition',
  INTERRUPTED_ENCOUNTER: 'interrupted-encounter',
  RESUMABLE_BATTLE: 'resumable-battle',
  PENDING_RESULT: 'pending-result',
  COMPLETED_REPORT: 'completed-report',
  CONFIRMED_SAVE_FAILURE: 'confirmed-save-failure',
  UNCERTAIN_SAVE: 'uncertain-save',
  WRITER_CONFLICT: 'writer-conflict',
  WEB_LOCKS_UNAVAILABLE: 'web-locks-unavailable',
  INACCESSIBLE_STORAGE: 'inaccessible-storage',
  MALFORMED_SAVE: 'malformed-save',
  FUTURE_SAVE: 'future-save',
  SUSPENDED: 'suspended',
});

export const PLAYER_COPY = Object.freeze({
  [RECOVERY_MODES.UNLOADED]: Object.freeze({
    title: 'Opening the park',
    body: 'Loading the last saved progress.',
  }),
  [RECOVERY_MODES.FIRST_CAMP]: Object.freeze({
    title: 'Welcome to the park',
    body: 'Your camp is ready. Nothing has been saved yet. Invite a companion when you are ready.',
  }),
  [RECOVERY_MODES.IDLE_CAMP]: Object.freeze({
    title: 'Park ledger',
    body: 'The park is quiet. Manage your party, then set out when you are ready.',
  }),
  [RECOVERY_MODES.ACTIVE_EXPEDITION]: Object.freeze({
    title: 'On the trail',
    body: 'Your expedition is underway. Choose the next stop when you are ready.',
  }),
  [RECOVERY_MODES.INTERRUPTED_ENCOUNTER]: Object.freeze({
    title: 'Encounter interrupted',
    body: 'This fight did not finish. Try the encounter again when you are ready. It will not start on its own.',
  }),
  [RECOVERY_MODES.RESUMABLE_BATTLE]: Object.freeze({
    title: 'Battle saved',
    body: 'Your battle was saved. Resume when you are ready. The fight will not restart by itself.',
  }),
  [RECOVERY_MODES.PENDING_RESULT]: Object.freeze({
    title: 'Battle result saved',
    body: 'The battle is over. Continue when you are ready so the result can be applied.',
  }),
  [RECOVERY_MODES.COMPLETED_REPORT]: Object.freeze({
    title: 'Expedition complete',
    body: 'The party has returned. Review the report when you are ready.',
  }),
  [RECOVERY_MODES.CONFIRMED_SAVE_FAILURE]: Object.freeze({
    title: 'Could not save',
    body: 'The park could not be saved. Your last saved progress is still here, and nothing new was kept. Try saving again.',
  }),
  [RECOVERY_MODES.UNCERTAIN_SAVE]: Object.freeze({
    title: 'Save needs a reload',
    body: 'It is unclear whether the last change was saved. Reload to restore the last confirmed progress. The unfinished change will not be tried again on its own.',
  }),
  [RECOVERY_MODES.WRITER_CONFLICT]: Object.freeze({
    title: 'Another session is open',
    body: 'Another session is using this park. This one can look, but it cannot make changes. Close the other session, then try again.',
  }),
  [RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE]: Object.freeze({
    title: 'Changes are paused',
    body: 'This browser cannot keep the park safe for writing. You can look, but changes stay paused.',
  }),
  [RECOVERY_MODES.INACCESSIBLE_STORAGE]: Object.freeze({
    title: 'Save cannot be opened',
    body: 'The park save cannot be opened right now. Nothing was changed. Try again when the browser allows it.',
  }),
  [RECOVERY_MODES.MALFORMED_SAVE]: Object.freeze({
    title: 'Save could not be read',
    body: 'The park save could not be read. It has been left as it is. Nothing was replaced.',
  }),
  [RECOVERY_MODES.FUTURE_SAVE]: Object.freeze({
    title: 'Save is from a newer version',
    body: 'This park was saved by a newer version of the game. It has been left as it is. Nothing was replaced.',
  }),
  [RECOVERY_MODES.SUSPENDED]: Object.freeze({
    title: 'Park paused',
    body: 'The park is paused while this page is in the background. Return to continue from the last saved progress.',
  }),
});

export const ACTION_LABELS = Object.freeze({
  'retry-save': 'Try saving again',
  reload: 'Reload',
  reacquire: 'Try again',
  reread: 'Try again',
});

const FORBIDDEN = [
  /\brev(?:ision)?\b/i,
  /\bgeneration\b/i,
  /\bcheckpoint\b/i,
  /\bwriter\b/i,
  /\block(?:s)?\b/i,
  /\bhalted\b/i,
  /\bmalformed\b/i,
  /\bstatus\b/i,
  /\bra-0\d/i,
  /\bweb locks\b/i,
  /\breadonly\b/i,
];

export function playerTextOf(mode) {
  const copy = PLAYER_COPY[mode];
  if (!copy) return null;
  return `${copy.title}. ${copy.body}`;
}

export function assertPlayerCopySafe(text) {
  const value = String(text ?? '');
  for (const pattern of FORBIDDEN) {
    if (pattern.test(value)) {
      throw new Error(`player copy contains developer language: ${pattern}`);
    }
  }
  return true;
}

export function allPlayerCopy() {
  return Object.values(PLAYER_COPY).flatMap((entry) => [entry.title, entry.body, `${entry.title}. ${entry.body}`])
    .concat(Object.values(ACTION_LABELS));
}
