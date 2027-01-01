// RA-04K recovery mapping and available actions.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mapRuntimePresentation } from '../ra-04f/presentation.mjs';
import { mapRecoveryPresentation } from './coordinator.mjs';
import {
  ACTION_LABELS,
  PLAYER_COPY,
  RECOVERY_MODES,
  allPlayerCopy,
  assertPlayerCopySafe,
} from './copy.mjs';
import {
  destroyRa04kSessions,
  fundedParty,
  legacyInterruptedSave,
  openSession,
  recordOf,
  SAVE_KEY,
} from './helpers.mjs';

test.afterEach(destroyRa04kSessions);

const MODE_CASES = [
  [{ status: 'unloaded' }, RECOVERY_MODES.UNLOADED],
  [{ status: 'missing', read: { status: 'missing' } }, RECOVERY_MODES.FIRST_CAMP],
  [{ status: 'ok', mode: 'idle', save: fundedParty() }, RECOVERY_MODES.IDLE_CAMP],
  [{ status: 'ok', mode: 'route', save: { ...fundedParty(), run: { step: 0 } } }, RECOVERY_MODES.ACTIVE_EXPEDITION],
  [{ status: 'retry', mode: 'retry' }, RECOVERY_MODES.INTERRUPTED_ENCOUNTER],
  [{ status: 'ok', mode: 'resume' }, RECOVERY_MODES.RESUMABLE_BATTLE],
  [{ status: 'ok', mode: 'settle' }, RECOVERY_MODES.PENDING_RESULT],
  [{ status: 'ok', mode: 'idle', save: { ...fundedParty(), report: { result: 'Clear', loot: {}, steps: 5 } } }, RECOVERY_MODES.COMPLETED_REPORT],
  [{ status: 'paused', paused: true, mode: 'idle' }, RECOVERY_MODES.CONFIRMED_SAVE_FAILURE],
  [{ status: 'halted', halted: true, mode: 'idle' }, RECOVERY_MODES.UNCERTAIN_SAVE],
  [{ status: 'ok', mode: 'idle', writer: 'readonly' }, RECOVERY_MODES.WRITER_CONFLICT],
  [{ status: 'ok', mode: 'idle', writer: 'unsupported' }, RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE],
  [{ status: 'blocked', mode: 'blocked', read: { status: 'inaccessible', reason: 'security-error' }, reason: 'security-error' }, RECOVERY_MODES.INACCESSIBLE_STORAGE],
  [{ status: 'blocked', mode: 'blocked', read: { status: 'malformed', reason: 'malformed-json' }, reason: 'malformed-json' }, RECOVERY_MODES.MALFORMED_SAVE],
  [{ status: 'future', mode: 'future' }, RECOVERY_MODES.FUTURE_SAVE],
  [{ status: 'suspended', suspended: true }, RECOVERY_MODES.SUSPENDED],
];

const EXPECTED_ACTIONS = {
  [RECOVERY_MODES.UNLOADED]: [],
  [RECOVERY_MODES.FIRST_CAMP]: ['open-camp', 'invite', 'manage-party'],
  [RECOVERY_MODES.IDLE_CAMP]: ['manage-party', 'depart', 'camp-economy'],
  [RECOVERY_MODES.ACTIVE_EXPEDITION]: ['visit-stop', 'start-battle', 'retreat'],
  [RECOVERY_MODES.INTERRUPTED_ENCOUNTER]: ['retry-encounter'],
  [RECOVERY_MODES.RESUMABLE_BATTLE]: ['resume-battle'],
  [RECOVERY_MODES.PENDING_RESULT]: ['acknowledge-result'],
  [RECOVERY_MODES.COMPLETED_REPORT]: ['view-report', 'dismiss-report'],
  [RECOVERY_MODES.CONFIRMED_SAVE_FAILURE]: ['retry-save'],
  [RECOVERY_MODES.UNCERTAIN_SAVE]: ['reload'],
  [RECOVERY_MODES.WRITER_CONFLICT]: ['reacquire'],
  [RECOVERY_MODES.WEB_LOCKS_UNAVAILABLE]: ['reread'],
  [RECOVERY_MODES.INACCESSIBLE_STORAGE]: ['reread'],
  [RECOVERY_MODES.MALFORMED_SAVE]: ['reread'],
  [RECOVERY_MODES.FUTURE_SAVE]: ['reread'],
  [RECOVERY_MODES.SUSPENDED]: [],
};

test('player copy stays warm and free of developer terms', () => {
  for (const text of allPlayerCopy()) assertPlayerCopySafe(text);
  for (const mode of Object.values(RECOVERY_MODES)) {
    assert.ok(PLAYER_COPY[mode], mode);
  }
  assert.equal(ACTION_LABELS['retry-save'], 'Try saving again');
});

test('every recovery mode maps from RA-04F presentation with the correct actions', () => {
  for (const [state, mode] of MODE_CASES) {
    const presentation = mapRuntimePresentation(state, {
      storeStatus: {
        canWrite: state.writer !== 'readonly' && state.writer !== 'unsupported',
        locksSupported: state.writer !== 'unsupported',
      },
      suspended: state.suspended === true || state.status === 'suspended',
    });
    const mapped = mapRecoveryPresentation({ ...state, presentation }, { presentation });
    assert.equal(mapped.mode, mode, `${mode} mapped as ${mapped.mode} from ${presentation.screen}`);
    assert.deepEqual(mapped.actions, EXPECTED_ACTIONS[mode]);
    assert.equal(mapped.autoRetry, false);
    assert.equal(mapped.autoSettle, false);
    assert.equal(mapped.autoRestartEncounter, false);
    assert.equal(mapped.replayCommittedWork, false);
    assert.equal(mapped.showUncommittedRewards, false);
    assert.equal(mapped.destructiveResetOffered, false);
    assert.equal(mapped.stealWriter, false);
    assertPlayerCopySafe(mapped.text);
  }
});

test('live runtime snapshots cover first camp, idle, report and interrupted encounter', async () => {
  const missing = await openSession(null);
  assert.equal(recordOf(missing).mode, RECOVERY_MODES.FIRST_CAMP);

  const idle = await openSession(fundedParty());
  assert.equal(recordOf(idle).mode, RECOVERY_MODES.IDLE_CAMP);

  const report = await openSession({
    ...fundedParty(),
    report: { result: 'Clear', loot: { seed: 1 }, steps: 5 },
  });
  assert.equal(recordOf(report).mode, RECOVERY_MODES.COMPLETED_REPORT);

  const interrupted = await openSession(legacyInterruptedSave());
  assert.equal(interrupted.runtime.getState().mode, 'retry');
  assert.equal(recordOf(interrupted).mode, RECOVERY_MODES.INTERRUPTED_ENCOUNTER);
  assert.deepEqual(recordOf(interrupted).actions, ['retry-encounter']);
});

test('coordinator render records every live recovery overlay without writing storage', async () => {
  const session = await openSession(fundedParty());
  const before = session.storage.getItem(SAVE_KEY);
  session.coordinator.render();
  assert.equal(session.recoveryView.renders.length > 0, true);
  assert.equal(session.storage.getItem(SAVE_KEY), before);
});
