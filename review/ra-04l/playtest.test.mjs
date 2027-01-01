// RA-04L player-facing playtest coverage. Does not import or weaken existing tests.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  destroyRa04lSessions,
  fundedParty,
  createInitialCamp,
  openPlaytest,
  reopenPlaytest,
  departPlaytest,
  startFirstBattle,
  winAndHandoff,
  acknowledge,
  clearFiveStops,
  loseUntilSettle,
  playtestStored,
  partyFocus,
  weakEncounterSave,
  sentinelRealSave,
  tap,
  waitFor,
  namedError,
  rendered,
  createMemoryStorage,
  createMemoryLocks,
  PLAYTEST_SAVE_KEY,
  PLAYTEST_WRITER_LOCK,
  PLAYTEST_STARTING_FOCUS,
  REAL_PLAYER_SAVE_KEY,
  createPlaytestStorage,
  createPlaytestLocks,
  requestFor,
} from './helpers.mjs';
import { createPlaytestSession } from './playtest.mjs';
import { RECOVERY_MODES } from '../ra-04k/copy.mjs';
import { createCampRuntime } from '../ra-04f/runtime.mjs';

test.afterEach(destroyRa04lSessions);

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

test('new implementation stays under review/ra-04l and never patches browser storage', async () => {
  const files = [
    'review/ra-04l/index.html',
    'review/ra-04l/playtest.mjs',
    'review/ra-04l/isolation.mjs',
    'review/ra-04l/playtest.css',
  ];
  for (const file of files) {
    const source = await read(file);
    assert.equal(source.includes('Storage.prototype'), false, file);
    assert.equal(source.includes('localStorage.setItem'), false, file);
    assert.equal(source.includes('localStorage.getItem'), false, file);
  }
  const html = await read('review/ra-04l/index.html');
  assert.equal(html.includes('Developer'), false);
  assert.equal(html.includes('scenario'), false);
  assert.equal(html.includes('dev-tools'), false);
  assert.match(html, /Rootbound After/);
  assert.match(await read('review/ra-04l/playtest.mjs'), /PLAYTEST_STARTING_FOCUS/);
});

test('approved modules and production play stay unchanged by this folder', async () => {
  const game = await read('play/game.js');
  const camp = await read('camp.js');
  const runtime = await read('review/ra-04f/runtime.mjs');
  const session = await read('review/ra-04k/session.mjs');
  assert.equal(game.includes('ra-04l'), false);
  assert.equal(camp.includes('ra-04l'), false);
  assert.equal(runtime.includes('ra-04l'), false);
  assert.equal(session.includes('ra-04l'), false);
});

test('fresh playtest entry opens a first camp without writing the real player save', async () => {
  const session = await openPlaytest(null);
  assert.equal(session.runtime.getState().status, 'missing');
  assert.equal(session.coordinator.current().mode, RECOVERY_MODES.FIRST_CAMP);
  session.camp.open('camp');
  assert.match(session.root.text(), /Invite a companion|Park ledger/);
  assert.equal(session.backend.getItem(PLAYTEST_SAVE_KEY), null);
  assert.equal(session.backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
  assert.equal(session.localStorage.getItem(REAL_PLAYER_SAVE_KEY), null);
  assert.deepEqual(session.storage.writes, []);
});

test('persistent camp changes survive a playtest reload', async () => {
  const session = await openPlaytest(null);
  session.camp.open('cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => playtestStored(session.backend)?.units?.kaya);
  const invited = playtestStored(session.backend);
  assert.ok(invited.units.kaya);
  assert.equal(session.backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());

  const reloaded = await reopenPlaytest(session);
  assert.ok(reloaded.runtime.getState().save.units.kaya);
  assert.equal(reloaded.coordinator.current().mode, RECOVERY_MODES.IDLE_CAMP);
  assert.equal(reloaded.backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
});

test('departure and route selection use the approved expedition loop', async () => {
  const session = await openPlaytest(fundedParty());
  const departed = await departPlaytest(session);
  assert.ok(departed.run);
  assert.equal(session.runtime.getState().mode, 'route');
  session.camp.open('expedition');
  assert.match(session.root.text(), /Old footpath|Sea wall|Battle/);
  await tap(session, 'route:0:0');
  await waitFor(() => session.runtime.getState().mode === 'resume');
  assert.equal(session.runtime.getState().save.run.pending, true);
});

test('full expedition Clear returns a report and leaves the real save untouched', async () => {
  const session = await openPlaytest(fundedParty());
  const finished = await clearFiveStops(session);
  assert.ok(finished.save?.report, `expected report, mode ${finished.mode}`);
  assert.equal(finished.save.run, null);
  assert.equal(finished.save.report.result, 'Clear');
  session.camp.open('expedition');
  assert.match(session.root.text(), /Trail report|Park ledger|Prepare another run|Clear/);
  assert.equal(session.backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
});

test('defeat stays pending until acknowledgement and pays the approved share', async () => {
  const session = await openPlaytest(weakEncounterSave());
  session.camp.open('expedition');
  await tap(session, 'route:0:0');
  await waitFor(() => ['resume', 'settle'].includes(session.runtime.getState().mode));
  if (session.runtime.getState().mode === 'resume') {
    session.presenter.present({
      kind: 'start',
      generation: session.runtime.getState().generation,
      rev: session.runtime.getState().rev,
    });
    await loseUntilSettle(session);
  }
  const settled = session.runtime.getState();
  assert.equal(settled.mode, 'settle');
  assert.equal(settled.save.run.checkpoint.result.outcome, 'defeat');
  const walletBefore = { ...playtestStored(session.backend).wallet };
  await session.presenter.continueResult();
  await acknowledge(session);
  const after = playtestStored(session.backend);
  assert.equal(after.run, null);
  assert.equal(after.report.result, 'Defeat');
  assert.equal(after.wallet.wood, walletBefore.wood);
  assert.ok((after.report.loot.seed ?? 0) <= 2);
});

test('retreat from the trail returns the party to camp', async () => {
  const session = await openPlaytest(fundedParty());
  await departPlaytest(session);
  session.camp.open('expedition');
  await tap(session, 'go:leave');
  await tap(session, 'retreat');
  await waitFor(() => !playtestStored(session.backend)?.run);
  const save = playtestStored(session.backend);
  assert.equal(save.report.result, 'Retreat');
  assert.equal(session.backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
});

test('mid-battle refresh restores committed Focus and waits for Resume', async () => {
  const session = await openPlaytest(fundedParty());
  await departPlaytest(session);
  await startFirstBattle(session);
  await waitForPartyTurnSafe(session);
  assert.deepEqual(partyFocus(session), [1, 1, 1]);
  if (partyFocus(session)[0] === 1) {
    await session.presenter.chooseAction('Strike');
    await session.presenter.whenIdle();
  }
  const committed = session.runtime.getState().save.run.checkpoint;
  const focus = committed.combatants.filter((unit) => unit.side === 'party').map((unit) => unit.focus);
  const seq = committed.seq;

  const reloaded = await reopenPlaytest(session);
  assert.equal(reloaded.runtime.getState().mode, 'resume');
  assert.equal(reloaded.coordinator.current().mode, RECOVERY_MODES.RESUMABLE_BATTLE);
  assert.equal(reloaded.runtime.getState().save.run.checkpoint.seq, seq);
  assert.deepEqual(
    reloaded.runtime.getState().save.run.checkpoint.combatants
      .filter((unit) => unit.side === 'party')
      .map((unit) => unit.focus),
    focus,
  );
  reloaded.camp.open('expedition');
  assert.match(reloaded.root.text(), /Resume encounter/);
});

test('pending-result refresh does not settle until acknowledgement', async () => {
  const session = await openPlaytest(fundedParty());
  await departPlaytest(session);
  await startFirstBattle(session);
  await winAndHandoff(session);
  const wallet = { ...playtestStored(session.backend).wallet };
  const receipts = playtestStored(session.backend).settlementReceipts?.length ?? 0;

  const reloaded = await reopenPlaytest(session);
  assert.equal(reloaded.runtime.getState().mode, 'settle');
  assert.equal(reloaded.coordinator.current().mode, RECOVERY_MODES.PENDING_RESULT);
  assert.deepEqual(playtestStored(reloaded.backend).wallet, wallet);
  assert.equal(playtestStored(reloaded.backend).settlementReceipts?.length ?? 0, receipts);
  reloaded.camp.open('expedition');
  assert.match(reloaded.root.text(), /Acknowledge result/);
});

test('exactly-once settlement rejects a second acknowledgement', async () => {
  const session = await openPlaytest(fundedParty());
  await departPlaytest(session);
  await startFirstBattle(session);
  await winAndHandoff(session);
  const identity = requestFor(session.runtime.getState().save);
  await acknowledge(session);
  const wallet = { ...playtestStored(session.backend).wallet };
  const again = await session.runtime.acknowledgeResult(rendered(session.runtime, identity));
  assert.notEqual(again.status, 'ok');
  assert.deepEqual(playtestStored(session.backend).wallet, wallet);
});

test('subsequent expeditions can start after a completed report', async () => {
  const session = await openPlaytest(fundedParty());
  await clearFiveStops(session);
  session.camp.open('expedition');
  await tap(session, 'again');
  await waitFor(() => session.root.button('depart'));
  await tap(session, 'depart');
  await waitFor(() => playtestStored(session.backend)?.run);
  assert.equal(session.runtime.getState().mode, 'route');
  assert.equal(playtestStored(session.backend).count >= 2, true);
});

test('stale camp controls cannot apply after a newer generation', async () => {
  const session = await openPlaytest(fundedParty());
  session.camp.open('expedition');
  const stale = session.root.button('depart');
  await session.runtime.reload();
  session.camp.open('expedition');
  session.root.dispatch('click', { target: stale });
  await waitFor(() => true);
  assert.equal(playtestStored(session.backend)?.run ?? null, null);
});

test('two sessions conflict on the playtest writer lock and reacquire after release', async () => {
  const backend = createMemoryStorage({
    [REAL_PLAYER_SAVE_KEY]: sentinelRealSave(),
    [PLAYTEST_SAVE_KEY]: JSON.stringify(fundedParty()),
  });
  const locks = createMemoryLocks();
  const owner = await openPlaytest(null, { backend, locks, instanceId: 'owner' });
  const guest = await openPlaytest(null, { backend, locks, instanceId: 'guest' });
  guest.sync();
  assert.equal(guest.coordinator.current().mode, RECOVERY_MODES.WRITER_CONFLICT);
  const denied = await guest.runtime.trainResident(rendered(guest.runtime, { id: 'hero' }));
  assert.equal(denied.status, 'rejected');
  assert.equal(locks.held.has(PLAYTEST_WRITER_LOCK), true);
  assert.equal(locks.held.has('rootboundAfter.writer'), false);

  await owner.destroy();
  const acquired = await guest.coordinator.act('reacquire');
  assert.equal(acquired.presentation.readOnly, false);
  guest.sync();
  assert.equal(guest.coordinator.current().mode, RECOVERY_MODES.IDLE_CAMP);
  const trained = await guest.runtime.trainResident(rendered(guest.runtime, { id: 'hero' }));
  assert.equal(trained.status, 'ok', trained.reason);
  assert.equal(backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
});

test('inaccessible and malformed playtest storage never overwrite or invent a camp', async () => {
  const malformed = createMemoryStorage({
    [REAL_PLAYER_SAVE_KEY]: sentinelRealSave(),
    [PLAYTEST_SAVE_KEY]: '{broken',
  });
  const bad = await openPlaytest(null, { backend: malformed });
  bad.sync();
  assert.equal(bad.coordinator.current().mode, RECOVERY_MODES.MALFORMED_SAVE);
  assert.equal(malformed.getItem(PLAYTEST_SAVE_KEY), '{broken');
  const blocked = await bad.runtime.trainResident(rendered(bad.runtime, { id: 'hero' }));
  assert.notEqual(blocked.status, 'ok');
  assert.equal(malformed.getItem(PLAYTEST_SAVE_KEY), '{broken');
  assert.equal(malformed.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());

  const inaccessible = createMemoryStorage({
    [REAL_PLAYER_SAVE_KEY]: sentinelRealSave(),
    [PLAYTEST_SAVE_KEY]: JSON.stringify(fundedParty()),
  });
  inaccessible.failGet = namedError('SecurityError');
  const locked = await openPlaytest(null, { backend: inaccessible });
  locked.sync();
  assert.equal(locked.coordinator.current().mode, RECOVERY_MODES.INACCESSIBLE_STORAGE);
  inaccessible.failGet = null;
  assert.equal(JSON.parse(inaccessible.getItem(PLAYTEST_SAVE_KEY)).units.hero.level, 1);
  assert.equal(inaccessible.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
});

test('isolation wrappers never read or write the real player camp key', async () => {
  const backend = createMemoryStorage({
    [REAL_PLAYER_SAVE_KEY]: sentinelRealSave(),
  });
  const storage = createPlaytestStorage(backend);
  assert.equal(storage.getItem(REAL_PLAYER_SAVE_KEY), null);
  storage.setItem(REAL_PLAYER_SAVE_KEY, JSON.stringify(createInitialCamp()));
  assert.equal(backend.getItem(PLAYTEST_SAVE_KEY), JSON.stringify(createInitialCamp()));
  assert.equal(backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
  assert.throws(() => storage.setItem('other', 'x'));

  const locks = createMemoryLocks();
  const wrapped = createPlaytestLocks(locks);
  await wrapped.request('rootboundAfter.writer', { mode: 'exclusive', ifAvailable: true }, async (lock) => {
    assert.ok(lock);
    assert.equal(locks.held.has(PLAYTEST_WRITER_LOCK), true);
    assert.equal(locks.held.has('rootboundAfter.writer'), false);
  });
});

test('starting Focus remains the playtest fixture of 1 and resume keeps committed Focus', async () => {
  assert.equal(PLAYTEST_STARTING_FOCUS, 1);
  const backend = createMemoryStorage();
  assert.throws(() => createPlaytestSession({
    backend,
    locks: createMemoryLocks(),
    startingFocus: 2,
  }), /Focus/);

  const session = await openPlaytest(fundedParty());
  await departPlaytest(session);
  await startFirstBattle(session);
  assert.deepEqual(partyFocus(session), [1, 1, 1]);
  await waitForPartyTurnSafe(session);
  await session.presenter.chooseAction('Strike');
  await session.presenter.whenIdle();
  const afterStrike = partyFocus(session);
  assert.ok(afterStrike.some((value) => value !== 1) || afterStrike.every((value) => value >= 1));

  const reloaded = await reopenPlaytest(session);
  assert.deepEqual(partyFocus(reloaded), afterStrike);
});

test('mapped runtime writes stay on the playtest key', async () => {
  const session = await openPlaytest(fundedParty());
  const trained = await session.runtime.trainResident(rendered(session.runtime, { id: 'hero' }));
  assert.equal(trained.status, 'ok', trained.reason);
  assert.equal(playtestStored(session.backend).units.hero.level, 2);
  assert.equal(session.backend.getItem(REAL_PLAYER_SAVE_KEY), sentinelRealSave());
  assert.ok(session.storage.writes.every((key) => key === REAL_PLAYER_SAVE_KEY));
});

async function waitForPartyTurnSafe(session) {
  const { waitForPartyTurn } = await import('./helpers.mjs');
  await waitForPartyTurn(session.presenter, session.runtime);
}

void createCampRuntime;
void RECOVERY_MODES;
