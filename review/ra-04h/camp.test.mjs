// RA-04H camp UI persistence tests. Does not modify existing tests or approved modules.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fundedCamp,
  createInitialCamp,
  openLegacyCamp,
  openInjectedCamp,
  loadedRuntime,
  tap,
  flush,
  waitFor,
  stored,
  SAVE_KEY,
  createMemoryStorage,
  createMemoryLocks,
  namedError,
  clone,
  destroyLiveSessions,
} from './helpers.mjs';

afterEach(() => destroyLiveSessions());

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

test('default createCamp still loads and writes the legacy camp key', async () => {
  const session = await openLegacyCamp(null);
  session.camp.open('cat');
  assert.match(session.root.text(), /Cat shelter/);
  await tap(session, 'invite:kaya');
  const saved = JSON.parse(session.localStorage.getItem('rootboundAfter.camp.v1'));
  assert.equal(saved.units.kaya.level, 1);
  assert.equal(session.localStorage.writes.length > 0, true);
  session.camp.destroy();
});

test('legacy default still clears pending combat when opening an interrupted expedition', async () => {
  const save = {
    ...createInitialCamp(),
    party: ['hero'],
    count: 1,
    run: {
      step: 0,
      pending: true,
      party: [{ id: 'hero', name: 'Freddie', species: 'cat', hp: 20, maxHp: 36, attack: 10, defense: 2, speed: 14 }],
      bag: {},
      bonus: [],
      stops: [[{ name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 3, wood: 2, shell: 1 } }]],
    },
  };
  const session = await openLegacyCamp(save);
  session.camp.open('expedition');
  assert.match(session.root.innerHTML, /Interrupted battle/);
  await tap(session, 'back');
  const saved = JSON.parse(session.localStorage.getItem('rootboundAfter.camp.v1'));
  assert.equal(saved.run.pending, false);
  session.camp.destroy();
});

test('injected camp renders from the committed snapshot and does not write on open', async () => {
  const session = await openInjectedCamp(fundedCamp({ wins: 2 }));
  session.camp.open('camp');
  assert.match(session.root.text(), /Coastal park/);
  assert.match(session.root.innerHTML, /data-gen="/);
  assert.equal(session.localStorage.writes.length, 0);
  assert.equal(stored(session.storage).wins, 2);
  session.camp.destroy();
});

test('injected housing, invite, party, training, jobs, craft and collect use durable commits', async () => {
  const session = await openInjectedCamp(fundedCamp());
  session.camp.open('pigeon');
  await tap(session, 'build:pigeon');
  await waitFor(() => stored(session.storage).homes.pigeon === 1);
  assert.match(session.root.innerHTML, /More beds are ready/);

  session.camp.open('cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => stored(session.storage).units.kaya);
  assert.equal(stored(session.storage).wallet.seed, 19);

  session.camp.open('party');
  await tap(session, 'party:kaya');
  await waitFor(() => stored(session.storage).party.includes('kaya') === false);

  session.camp.open('roster');
  await tap(session, 'unit:hero');
  await tap(session, 'train:hero');
  await waitFor(() => stored(session.storage).units.hero.level === 2);

  session.camp.open('roster');
  await tap(session, 'unit:kaya');
  await tap(session, 'job:kaya:wood');
  await waitFor(() => stored(session.storage).units.kaya.job?.resource === 'wood');
  assert.equal(stored(session.storage).units.kaya.job.ends > Date.now(), true);

  const ready = stored(session.storage);
  ready.units.kaya.job.ends = 0;
  session.camp.destroy();
  const collectSession = await openInjectedCamp(ready);
  collectSession.camp.open('roster');
  await tap(collectSession, 'unit:kaya');
  await tap(collectSession, 'collect:kaya');
  await waitFor(() => stored(collectSession.storage).units.kaya.job == null);
  assert.equal(stored(collectSession.storage).wallet.wood, 19);

  collectSession.camp.open('craft');
  await tap(collectSession, 'craft:hero');
  await tap(collectSession, 'item:scarf');
  await waitFor(() => stored(collectSession.storage).units.hero.cosmetic === 'scarf');
  assert.equal(session.localStorage.writes.length, 0);
  assert.equal(collectSession.localStorage.writes.length, 0);
});

test('collect-all writes once after jobs are ready', async () => {
  const save = fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: { resource: 'fibre', ends: 0 } },
      pip: { level: 1, equipment: null, cosmetic: null, items: [], job: { resource: 'seed', ends: 0 } },
    },
    party: ['hero'],
    homes: { cat: 1, pigeon: 0, otter: 0 },
  });
  const session = await openInjectedCamp(save, { now: () => 10 });
  session.camp.open('camp');
  await tap(session, 'collectall');
  await waitFor(() => stored(session.storage).units.kaya.job == null);
  assert.equal(stored(session.storage).wallet.fibre, 22);
  assert.equal(stored(session.storage).wallet.seed, 22);
  session.camp.destroy();
});

test('successful outcomes appear only after the durable commit', async () => {
  const session = await openInjectedCamp(fundedCamp());
  const original = session.runtime.inviteResident.bind(session.runtime);
  let release;
  session.runtime.inviteResident = (input) => new Promise((resolve) => {
    release = async () => resolve(await original(input));
  });
  session.camp.open('cat');
  const pending = tap(session, 'invite:kaya');
  await flush();
  assert.equal(session.root.innerHTML.includes('Kaya joined'), false);
  assert.equal(stored(session.storage).units.kaya, undefined);
  await release();
  await pending;
  await waitFor(() => session.root.innerHTML.includes('Kaya joined'));
  assert.equal(stored(session.storage).units.kaya.level, 1);
  session.camp.destroy();
});

test('rejected economy actions restore the snapshot and hide uncommitted rewards', async () => {
  const session = await openInjectedCamp(createInitialCamp());
  session.camp.open('cat');
  const expand = session.root.button('build:cat');
  assert.equal(expand.disabled, true);
  session.root.dispatch('click', { target: { ...expand, disabled: false, closest: () => expand, dataset: expand.dataset } });
  await flush();
  assert.equal(stored(session.storage).homes.cat, 1);
  assert.equal(session.root.innerHTML.includes('More beds are ready'), false);
  session.camp.destroy();
});

test('confirmed save failure pauses play and requires a deliberate retry', async () => {
  const session = await openInjectedCamp(fundedCamp());
  session.storage.failSet = namedError('QuotaExceededError', 'quota');
  session.camp.open('cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => session.root.innerHTML.includes('Save unavailable'));
  assert.equal(stored(session.storage).units.kaya, undefined);
  assert.equal(session.root.innerHTML.includes('Kaya joined'), false);
  assert.ok(session.root.button('retrysave'));
  session.storage.failSet = null;
  await tap(session, 'retrysave');
  await waitFor(() => session.runtime.getState().paused === false);
  assert.equal(stored(session.storage).units.kaya, undefined);
  await tap(session, 'invite:kaya');
  await waitFor(() => stored(session.storage).units.kaya);
  session.camp.destroy();
});

test('uncertain writes require reload and do not keep uncommitted changes', async () => {
  const session = await openInjectedCamp(fundedCamp());
  session.storage.mismatchReadBack = true;
  session.camp.open('cat');
  await tap(session, 'invite:pip');
  await waitFor(() => session.runtime.getState().halted === true);
  assert.equal(session.root.innerHTML.includes('Pip joined'), false);
  assert.ok(session.root.button('reloadsave'));
  session.storage.mismatchReadBack = false;
  session.storage.setItem(SAVE_KEY, JSON.stringify(fundedCamp()));
  await tap(session, 'reloadsave');
  await waitFor(() => session.runtime.getState().halted === false);
  assert.equal(stored(session.storage).units.pip, undefined);
  session.camp.destroy();
});

test('duplicate taps cannot submit the same rendered control twice', async () => {
  const session = await openInjectedCamp(fundedCamp());
  session.camp.open('cat');
  const button = session.root.button('invite:kaya');
  session.root.dispatch('click', { target: button });
  session.root.dispatch('click', { target: button });
  await waitFor(() => stored(session.storage).units.kaya);
  assert.equal(stored(session.storage).rev, 2);
  session.camp.destroy();
});

test('stale rendered controls keep their original tokens', async () => {
  const session = await openInjectedCamp(fundedCamp());
  session.camp.open('cat');
  const stale = session.root.button('invite:pip');
  await session.runtime.inviteResident({ ...session.runtime.tokens(), id: 'kaya' });
  session.root.dispatch('click', { target: stale });
  await flush();
  assert.equal(stored(session.storage).units.pip, undefined);
  assert.equal(stored(session.storage).units.kaya.level, 1);
  session.camp.destroy();
});

test('jobs that are not ready cannot be collected', async () => {
  const session = await openInjectedCamp(fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: { resource: 'wood', ends: Date.now() + 60_000 } },
    },
    party: ['hero'],
  }));
  session.camp.open('roster');
  await tap(session, 'unit:kaya');
  const collect = session.root.button('collect:kaya');
  assert.equal(collect.disabled, true);
  session.camp.destroy();

  const readySession = await openInjectedCamp(fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: { resource: 'wood', ends: 0 } },
    },
    party: ['hero'],
  }));
  readySession.camp.open('roster');
  await tap(readySession, 'unit:kaya');
  await tap(readySession, 'collect:kaya');
  await waitFor(() => stored(readySession.storage).wallet.wood === 22);
});

test('bird meeting and recruitment commit through the runtime', async () => {
  const session = await openInjectedCamp(fundedCamp(), {
    chooseBird: async () => 'hornbill',
    BirdChoice: { choose: async () => 'hornbill' },
  });
  const met = await session.camp.meetBird();
  assert.equal(met.plumage, 'hornbill');
  assert.equal(stored(session.storage).birdForm, 'hornbill');
  const bird = await session.camp.recruitBird('Hornbill');
  assert.equal(bird.name, 'Hornbill');
  assert.equal(stored(session.storage).units.visitor.plumage, 'hornbill');
  assert.equal(session.localStorage.writes.length, 0);
  session.camp.destroy();
});

test('asynchronous bird choice interrupted by suspension does not write', async () => {
  let release;
  const choice = new Promise((resolve) => { release = resolve; });
  const session = await openInjectedCamp(fundedCamp(), {
    chooseBird: () => choice,
    BirdChoice: { choose: () => choice },
  });
  const pending = session.camp.meetBird();
  await flush();
  await session.runtime.suspend();
  release('oriole');
  await assert.rejects(pending);
  assert.equal(stored(session.storage).birdForm, undefined);
  session.camp.destroy();
});

test('unknown saved fields survive an injected economy write', async () => {
  const session = await openInjectedCamp(fundedCamp({ keepsake: 'shell-mark' }));
  session.camp.open('cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => stored(session.storage).units.kaya);
  assert.equal(stored(session.storage).keepsake, 'shell-mark');
  session.camp.destroy();
});

test('injected camp preserves an active expedition and never writes through legacy handlers', async () => {
  const session = await openInjectedCamp(fundedCamp());
  const departed = await session.runtime.depart(session.runtime.tokens());
  assert.equal(departed.status, 'ok', departed.reason);
  const before = clone(stored(session.storage));
  session.camp.open('expedition');
  assert.match(session.root.text(), /The salt trail/);
  const battle = session.root.buttons().find((entry) => String(entry.dataset.cp).startsWith('route:'));
  assert.equal(battle.disabled, true);
  session.root.dispatch('click', { target: { ...battle, disabled: false, closest: () => battle, dataset: battle.dataset } });
  await flush();
  await tap(session, 'go:leave');
  const retreat = session.root.button('retreat');
  assert.equal(retreat.disabled, true);
  session.root.dispatch('click', { target: { ...retreat, disabled: false, closest: () => retreat, dataset: retreat.dataset } });
  await flush();
  assert.deepEqual(stored(session.storage).run.stops, before.run.stops);
  assert.equal(stored(session.storage).run.step, before.run.step);
  assert.equal(stored(session.storage).rev, before.rev);
  assert.equal(session.camp.hasRun(), true);
  session.camp.destroy();
});

test('opening injected camp never clears pending combat', async () => {
  const session = await openInjectedCamp(fundedCamp());
  await session.runtime.depart(session.runtime.tokens());
  const started = await session.runtime.startBattle({ ...session.runtime.tokens(), branch: 0, focus: 1 });
  assert.equal(started.status, 'ok', started.reason);
  const before = clone(stored(session.storage));
  session.camp.open('expedition');
  assert.equal(stored(session.storage).run.pending, true);
  assert.equal(stored(session.storage).run.checkpoint.id, before.run.checkpoint.id);
  assert.equal(session.localStorage.writes.length, 0);
  session.camp.destroy();
});

test('missing injected save presents a first camp without writing', async () => {
  const session = await openInjectedCamp(null);
  session.camp.open('camp');
  assert.match(session.root.text(), /Invite a companion/);
  assert.equal(session.storage.getItem(SAVE_KEY), null);
  await tap(session, 'go:cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => stored(session.storage)?.units?.kaya);
  assert.equal(stored(session.storage).rev, 1);
  session.camp.destroy();
});

test('malformed and inaccessible saves stay blocked and untouched', async () => {
  const malformed = createMemoryStorage({ [SAVE_KEY]: '{bad' });
  const blocked = await openInjectedCamp(null, { storage: malformed });
  blocked.camp.open('camp');
  assert.match(blocked.root.innerHTML, /Save unavailable/);
  assert.equal(malformed.getItem(SAVE_KEY), '{bad');
  blocked.camp.destroy();

  const inaccessible = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  inaccessible.failGet = namedError('SecurityError', 'denied');
  const denied = await openInjectedCamp(null, { storage: inaccessible });
  denied.camp.open('camp');
  assert.match(denied.root.innerHTML, /Save unavailable/);
  denied.camp.destroy();
});

test('read-only injected sessions cannot mutate camp', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  const locks = createMemoryLocks();
  const writer = await loadedRuntime(null, { storage, locks, instanceId: 'writer' });
  const reader = await openInjectedCamp(null, { storage, locks, instanceId: 'reader' });
  reader.camp.open('cat');
  const invite = reader.root.button('invite:kaya');
  assert.equal(invite.disabled, true);
  reader.root.dispatch('click', { target: { ...invite, disabled: false, closest: () => invite, dataset: invite.dataset } });
  await flush();
  assert.equal(stored(storage).units.kaya, undefined);
  reader.camp.destroy();
  await writer.runtime.suspend();
});

test('report dismissal and departure stay guarded in injected mode', async () => {
  const save = fundedCamp({
    report: { result: 'Retreat', loot: { wood: 1 }, steps: 1 },
  });
  const session = await openInjectedCamp(save);
  session.camp.open('expedition');
  assert.match(session.root.text(), /Retreat/);
  await tap(session, 'go:camp');
  assert.equal(stored(session.storage).report.result, 'Retreat');
  session.camp.open('expedition');
  const again = session.root.button('again');
  assert.equal(again.disabled, true);
  session.camp.destroy();
});

test('a narrow adapter can stand in for the approved runtime', async () => {
  const loaded = await loadedRuntime(fundedCamp());
  const adapter = {
    getCommittedSnapshot: () => loaded.runtime.getCommittedSnapshot(),
    getPresentation: () => loaded.runtime.getPresentation(),
    buildHousing: (input) => loaded.runtime.buildHousing(input),
    inviteResident: (input) => loaded.runtime.inviteResident(input),
    togglePartyMember: (input) => loaded.runtime.togglePartyMember(input),
    trainResident: (input) => loaded.runtime.trainResident(input),
    assignJob: (input) => loaded.runtime.assignJob(input),
    collectJob: (input) => loaded.runtime.collectJob(input),
    collectAllJobs: (input) => loaded.runtime.collectAllJobs(input),
    craftItem: (input) => loaded.runtime.craftItem(input),
    meetBird: (input) => loaded.runtime.meetBird(input),
    recruitBird: (input) => loaded.runtime.recruitBird(input),
    retrySave: (input) => loaded.runtime.retrySave(input),
    chooseBirdAppearance: (input) => loaded.runtime.chooseBirdAppearance(input),
    reload: () => loaded.runtime.reload(),
    createInitialCamp: () => loaded.runtime.createInitialCamp(),
  };
  const session = await openInjectedCamp(null, { runtime: loaded.runtime, storage: loaded.storage, adapter });
  session.camp.open('cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => stored(loaded.storage).units.kaya);
  assert.equal(session.localStorage.writes.length, 0);
});

test('playable default path, tutorial, preview and RA-04G diagnostic stay unchanged', async () => {
  const game = await read('play/game.js');
  const camp = await read('camp.js');
  const html = await read('play/index.html');
  assert.equal(game.includes('camp=createCamp({root:byId(\'camp\'),hero,battle,refresh})'), true);
  assert.equal(game.includes('runtime:'), false);
  assert.equal(game.includes("if(preview){"), true);
  assert.equal(game.includes('tutorial:true'), true);
  assert.equal(camp.includes('ra-04f'), false);
  assert.equal(camp.includes('createCampRuntime'), false);
  assert.equal(html.includes('type="module"'), false);
  const notes = await read('review/ra-04g/notes.md');
  assert.equal(notes.includes('This screen is read-only') || notes.includes('read-only diagnostic'), true);
});
