// Independent RA-04F checks. Does not import approved test files.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialCamp } from '../ra-04e/camp.mjs';
import { mapRuntimePresentation, SCREENS } from './presentation.mjs';
import {
  loadedRuntime,
  runtimeHarness,
  rendered,
  fundedCamp,
  stored,
  SAVE_KEY,
} from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('production runtime files never touch localStorage or playable globals', async () => {
  const runtime = await readFile(join(root, 'review/ra-04f/runtime.mjs'), 'utf8');
  const presentation = await readFile(join(root, 'review/ra-04f/presentation.mjs'), 'utf8');
  for (const source of [runtime, presentation]) {
    assert.equal(source.includes('localStorage'), false);
    assert.equal(source.includes('window.'), false);
    assert.equal(source.includes('document.'), false);
    assert.equal(source.includes('helpers.mjs'), false);
  }
  assert.equal(runtime.includes('createSaveStore'), true);
  assert.equal(runtime.includes('../ra-03f/storage.mjs'), true);
});

test('playable source and approved modules stay unchanged by this folder', async () => {
  const game = await readFile(join(root, 'play/game.js'), 'utf8');
  const camp = await readFile(join(root, 'camp.js'), 'utf8');
  const boot = await readFile(join(root, 'play/boot-modules.mjs'), 'utf8');
  assert.equal(game.includes('ra-04f'), false);
  assert.equal(camp.includes('ra-04f'), false);
  assert.equal(boot.includes('ra-04f'), false);
});

test('first ordinary mutation creates the initial camp once', async () => {
  const { runtime, storage } = await loadedRuntime(null);
  assert.equal(storage.getItem(SAVE_KEY), null);
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  assert.equal(invited.save.rev, 1);
  assert.deepEqual(invited.save.wallet, {
    ...createInitialCamp().wallet,
    seed: createInitialCamp().wallet.seed - 1,
  });
  assert.equal(stored(storage).units.kaya.level, 1);
});

test('party toggle, collect-all and pigeon housing keep approved economy rules', async () => {
  let now = 0;
  const save = fundedCamp({
    homes: { cat: 1, pigeon: 1, otter: 0 },
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: { resource: 'fibre', ends: 0 } },
      guava: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya'],
  });
  const { runtime } = await loadedRuntime(save, { now: () => now });
  const collected = await runtime.collectAllJobs(rendered(runtime));
  assert.equal(collected.status, 'ok', collected.reason);
  assert.equal(collected.save.wallet.fibre, 22);
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'fern' }));
  assert.equal(invited.status, 'rejected');
  const toggled = await runtime.togglePartyMember(rendered(runtime, { id: 'kaya' }));
  assert.equal(toggled.status, 'ok', toggled.reason);
  assert.deepEqual(toggled.save.party, ['hero']);
  assert.equal(toggled.save.units.guava.level, 1);
});

test('presentation mapper covers every required recovery screen', () => {
  const cases = [
    [{ status: 'missing', read: { status: 'missing' } }, SCREENS.FIRST_CAMP],
    [{ status: 'ok', mode: 'idle' }, SCREENS.IDLE_CAMP],
    [{ status: 'ok', mode: 'route' }, SCREENS.ROUTE],
    [{ status: 'retry', mode: 'retry' }, SCREENS.RETRY_ENCOUNTER],
    [{ status: 'ok', mode: 'resume' }, SCREENS.RESUME_ENCOUNTER],
    [{ status: 'ok', mode: 'settle' }, SCREENS.PENDING_SETTLEMENT],
    [{ status: 'ok', mode: 'idle', writer: 'readonly' }, SCREENS.READ_ONLY_WRITER],
    [{ status: 'paused', paused: true, mode: 'idle' }, SCREENS.CONFIRMED_SAVE_FAILURE],
    [{ status: 'halted', halted: true, mode: 'idle' }, SCREENS.UNCERTAIN_SAVE],
    [{ status: 'blocked', mode: 'blocked', read: { status: 'malformed' } }, SCREENS.MALFORMED_OR_INACCESSIBLE],
    [{ status: 'future', mode: 'future' }, SCREENS.UNSUPPORTED_FUTURE],
  ];
  for (const [state, screen] of cases) {
    const mapped = mapRuntimePresentation(state, { storeStatus: { canWrite: state.writer !== 'readonly' } });
    assert.equal(mapped.screen, screen, `${screen} mapped as ${mapped.screen}`);
    assert.equal(mapped.replayCommittedWork, false);
    assert.equal(mapped.autoSettle, false);
  }
});

test('stale bird choice after a later revision does not overwrite birdForm', async () => {
  let release;
  const pendingChoice = new Promise((resolve) => { release = resolve; });
  const { runtime, storage } = await loadedRuntime(fundedCamp());
  const tokens = rendered(runtime);
  const choosing = runtime.chooseBirdAppearance({ ...tokens, choose: () => pendingChoice });
  const invited = await runtime.inviteResident(rendered(runtime, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  release('hornbill');
  const stale = await choosing;
  assert.equal(stale.status, 'stale');
  assert.equal(stored(storage).birdForm, undefined);
  assert.equal(stored(storage).units.kaya.level, 1);
});

test('runtime does not start itself on construction', async () => {
  const { runtime, locks } = runtimeHarness(fundedCamp());
  assert.equal(runtime.getState().status, 'unloaded');
  assert.equal(locks.held.size, 0);
  assert.equal(runtime.getRuntimeStatus().attached, false);
});
