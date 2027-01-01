// RA-04I expedition UI runtime integration tests.
// Does not modify existing tests, approved runtime modules, or battle.js.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fundedCamp,
  createInitialCamp,
  openLegacyCamp,
  openExpeditionCamp,
  openGuardedCamp,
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
  destroyRa04iSessions,
  departFromUi,
  winCurrentBattle,
  acknowledgeFromUi,
  routeButtons,
  playBattle,
  requestFor,
  sequenceRandom,
} from './helpers.mjs';

afterEach(() => destroyRa04iSessions());

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

function clickEnabled(session, act) {
  const button = session.root.button(act);
  if (!button) throw new Error(`missing ${act}`);
  session.root.dispatch('click', {
    target: { ...button, disabled: false, closest: () => button, dataset: button.dataset, getAttribute: button.getAttribute },
  });
}

test('default createCamp still departs through the legacy itinerary writer', async () => {
  const session = await openLegacyCamp(fundedCamp());
  session.camp.open('expedition');
  await tap(session, 'depart');
  const saved = JSON.parse(session.localStorage.getItem('rootboundAfter.camp.v1'));
  assert.equal(saved.count, 1);
  assert.equal(saved.run.step, 0);
  assert.equal(saved.run.pending, false);
  session.camp.destroy();
});

test('first injected expedition departure uses runtime.depart and shows the committed route', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]) });
  session.camp.open('expedition');
  assert.match(session.root.text(), /Set out/);
  await tap(session, 'depart');
  await waitFor(() => stored(session.storage).run);
  const save = stored(session.storage);
  assert.equal(save.count, 1);
  assert.equal(save.run.step, 0);
  assert.equal(save.run.pending, false);
  assert.equal(save.run.id, undefined);
  assert.deepEqual(save.run.party.map((member) => member.id), ['hero']);
  assert.match(session.root.text(), /The salt trail/);
  assert.match(session.root.text(), /Old footpath|Sea wall/);
  assert.equal(session.localStorage.writes.length, 0);
  session.camp.destroy();
});

test('failed departure does not show a route or reroll the itinerary', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0.1, 0.2, 0.3, 0.4]) });
  session.camp.open('expedition');
  session.storage.failSet = namedError('QuotaExceededError', 'quota');
  await tap(session, 'depart');
  await waitFor(() => session.root.innerHTML.includes('Save unavailable'));
  assert.equal(stored(session.storage).run, null);
  assert.equal(session.root.innerHTML.includes('Old footpath'), false);
  session.storage.failSet = null;
  await tap(session, 'retrysave');
  await waitFor(() => session.runtime.getState().paused === false);
  assert.equal(stored(session.storage).run, null);
  await tap(session, 'depart');
  await waitFor(() => stored(session.storage).run);
  const first = clone(stored(session.storage).run.stops);
  session.camp.destroy();

  const again = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0.1, 0.2, 0.3, 0.4]) });
  await departFromUi(again);
  assert.deepEqual(stored(again.storage).run.stops, first);
});

test('both non-combat route branches visit through visitRouteStop', async () => {
  const left = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(left);
  await tap(left, 'route:0:0');
  await winCurrentBattle(left);
  await acknowledgeFromUi(left);
  const beforeLeft = clone(stored(left.storage));
  assert.equal(beforeLeft.run.step, 1);
  await tap(left, 'route:1:0');
  await waitFor(() => stored(left.storage).run.step === 2);
  const afterLeft = stored(left.storage);
  assert.equal(Object.values(afterLeft.run.bag).some((amount) => amount > 0), true);
  left.camp.destroy();

  const right = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(right);
  await tap(right, 'route:0:0');
  await winCurrentBattle(right);
  await acknowledgeFromUi(right);
  await tap(right, 'route:1:1');
  await waitFor(() => stored(right.storage).run.step === 2);
  const afterRight = stored(right.storage);
  assert.equal(afterRight.run.bonus.includes('+2 speed'), true);
  assert.equal(afterRight.run.party[0].speed, beforeLeft.run.party[0].speed + 2);
});

test('non-combat healing and boosts come from the committed snapshot', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await winCurrentBattle(session);
  await acknowledgeFromUi(session);
  const hurt = stored(session.storage).run.party[0].hp;
  assert.equal(hurt < stored(session.storage).run.party[0].maxHp, true);
  await tap(session, 'route:1:1');
  await waitFor(() => stored(session.storage).run.step === 2);
  const healed = stored(session.storage).run.party[0];
  assert.equal(healed.hp > hurt, true);
  assert.equal(healed.hp <= healed.maxHp, true);
  assert.match(session.root.text(), /\+2 speed/);
  session.camp.destroy();
});

test('stale and duplicate expedition controls cannot write twice', async () => {
  const session = await openExpeditionCamp(fundedCamp());
  session.camp.open('expedition');
  const stale = session.root.button('depart');
  session.root.dispatch('click', { target: stale });
  session.root.dispatch('click', { target: stale });
  await waitFor(() => stored(session.storage).run);
  assert.equal(stored(session.storage).count, 1);
  const rev = stored(session.storage).rev;
  session.root.dispatch('click', { target: stale });
  await flush();
  assert.equal(stored(session.storage).rev, rev);

  await session.runtime.visitRouteStop({ ...session.runtime.tokens(), step: 0, branch: 0 }).catch(() => {});
  const visit = routeButtons(session)[0];
  await session.runtime.startBattle({ ...session.runtime.tokens(), branch: 0, step: 0, focus: 1 });
  session.root.dispatch('click', { target: visit });
  await flush();
  assert.equal(stored(session.storage).run.pending, true);
  session.camp.destroy();
});

test('combat handoff starts runtime battle and never launches legacy resolution', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 2 });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await waitFor(() => session.runtime.getState().mode === 'resume');
  const save = stored(session.storage);
  assert.equal(save.run.pending, true);
  assert.equal(typeof save.run.id, 'string');
  assert.equal(save.run.checkpoint.combatants.some((unit) => unit.side === 'party' && unit.focus === 2), true);
  assert.equal(session.battles.length, 0);
  assert.equal(session.combat.calls.length, 1);
  assert.equal(session.combat.calls[0].kind, 'start');
  assert.equal(session.combat.calls[0].checkpoint.id, save.run.checkpoint.id);
  assert.equal(session.camp.getCombatHandoff().kind, 'start');
  assert.match(session.root.text(), /Battle saved/);
  session.camp.destroy();
});

test('missing starting Focus keeps combat guarded and does not invent a default', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: null });
  await departFromUi(session);
  const battle = routeButtons(session).find((entry) => entry.textContent.includes('Battle') || true);
  assert.equal(routeButtons(session).every((entry) => entry.disabled), true);
  clickEnabled(session, routeButtons(session)[0].dataset.cp);
  await flush();
  assert.equal(stored(session.storage).run.pending, false);
  assert.equal(session.combat.calls.length, 0);
  assert.match(session.root.text(), /Starting Focus must be supplied/);
  session.camp.destroy();
});

test('legacy interrupted encounter requires a deliberate branch retry', async () => {
  const session = await openExpeditionCamp(fundedCamp());
  await session.runtime.depart(session.runtime.tokens());
  const pending = stored(session.storage);
  pending.run.pending = true;
  session.camp.destroy();
  const retry = await openExpeditionCamp(pending, { startingFocus: 1 });
  retry.camp.open('expedition');
  assert.match(retry.root.text(), /Encounter interrupted/);
  assert.equal(stored(retry.storage).run.pending, true);
  assert.equal(retry.runtime.getState().mode, 'retry');
  const retries = retry.root.buttons().filter((entry) => String(entry.dataset.cp).startsWith('retry:'));
  assert.equal(retries.length >= 1, true);
  await tap(retry, retries[0].dataset.cp);
  await waitFor(() => retry.runtime.getState().mode === 'resume');
  assert.equal(stored(retry.storage).run.pending, true);
  assert.equal(typeof stored(retry.storage).run.id, 'string');
  assert.equal(retry.combat.calls[0].kind, 'retry');
  retry.camp.destroy();
});

test('resume presents the committed checkpoint without restarting combat', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
  await departFromUi(session);
  await tap(session, 'route:0:1');
  await waitFor(() => session.runtime.getState().mode === 'resume');
  const checkpoint = clone(stored(session.storage).run.checkpoint);
  session.camp.open('expedition');
  assert.match(session.root.text(), /Resume encounter/);
  assert.doesNotMatch(session.root.text(), /Try this encounter again/);
  assert.equal(session.combat.calls.length, 1);
  await tap(session, 'resume');
  await flush();
  assert.equal(session.combat.calls.length, 2);
  assert.equal(session.combat.calls[1].kind, 'resume');
  assert.equal(stored(session.storage).run.checkpoint.id, checkpoint.id);
  assert.equal(stored(session.storage).run.checkpoint.seq, checkpoint.seq);
  session.camp.destroy();
});

test('pending result acknowledgement uses the rendered identity and pays once', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await winCurrentBattle(session);
  const pending = stored(session.storage);
  assert.equal(session.runtime.getState().mode, 'settle');
  assert.match(session.root.text(), /Acknowledge result/);
  const wallet = clone(pending.wallet);
  await tap(session, 'ack');
  await waitFor(() => session.runtime.getState().mode === 'route');
  assert.equal(stored(session.storage).run.step, 1);
  const after = stored(session.storage);
  const duplicate = await session.runtime.acknowledgeResult({
    ...session.runtime.tokens(),
    ...requestFor(pending),
  });
  assert.notEqual(duplicate.status, 'ok');
  assert.equal(stored(session.storage).run.step, 1);
  assert.deepEqual(stored(session.storage).wallet, after.wallet);
  assert.notDeepEqual(after.run.bag, {});
  assert.deepEqual(wallet, pending.wallet);
  session.camp.destroy();
});

test('intermediate victory restores the committed route after acknowledgement', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await winCurrentBattle(session);
  await acknowledgeFromUi(session);
  assert.equal(stored(session.storage).run.step, 1);
  assert.equal(stored(session.storage).report, null);
  assert.match(session.root.text(), /stop 2 of 5/);
  session.camp.destroy();
});

test('final victory writes a Clear report through settlement only', async () => {
  const session = await openExpeditionCamp(fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      pip: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya', 'pip'],
    homes: { cat: 2, pigeon: 0, otter: 0 },
  }), { startingFocus: 3 });
  await departFromUi(session);
  for (let guard = 0; guard < 8 && stored(session.storage).run; guard += 1) {
    const state = session.runtime.getState();
    if (state.mode === 'route') {
      const fork = state.save.run.stops[state.save.run.step];
      const branch = fork.findIndex((stop) => !stop.enemies);
      session.camp.open('expedition');
      if (branch >= 0) await tap(session, `route:${state.save.run.step}:${branch}`);
      else await tap(session, `route:${state.save.run.step}:0`);
      await flush();
    }
    if (session.runtime.getState().mode === 'resume') await winCurrentBattle(session);
    if (session.runtime.getState().mode === 'settle') await acknowledgeFromUi(session);
  }
  const save = stored(session.storage);
  assert.equal(save.run, null);
  assert.equal(save.report.result, 'Clear');
  assert.equal(save.wins, 1);
  assert.match(session.root.text(), /Trail cleared/);
  session.camp.destroy();
});

test('defeat acknowledgement writes a Defeat report once', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 0, random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(session);
  for (let guard = 0; guard < 10 && session.runtime.getState().mode !== 'settle'; guard += 1) {
    const state = session.runtime.getState();
    if (state.mode === 'route') {
      const fork = state.save.run.stops[state.save.run.step];
      const combat = fork.findIndex((stop) => stop.enemies);
      session.camp.open('expedition');
      if (combat >= 0) await tap(session, `route:${state.save.run.step}:${combat}`);
      else await tap(session, `route:${state.save.run.step}:0`);
      await flush();
    }
    if (session.runtime.getState().mode === 'resume') {
      await playBattle(session.runtime);
      session.camp.open('expedition');
    }
    if (session.runtime.getState().mode === 'settle' && stored(session.storage).run?.checkpoint?.result?.outcome === 'victory') {
      await acknowledgeFromUi(session);
    }
  }
  assert.equal(session.runtime.getState().mode, 'settle');
  assert.equal(stored(session.storage).run.checkpoint.result.outcome, 'defeat');
  const pending = stored(session.storage);
  await tap(session, 'ack');
  await waitFor(() => stored(session.storage).report?.result === 'Defeat');
  assert.equal(stored(session.storage).run, null);
  const paid = clone(stored(session.storage).wallet);
  const duplicate = await session.runtime.acknowledgeResult({
    ...session.runtime.tokens(),
    ...requestFor(pending),
  });
  assert.notEqual(duplicate.status, 'ok');
  assert.deepEqual(stored(session.storage).wallet, paid);
  session.camp.destroy();
});

test('confirmed retreat pays half the pack and pending combat hides retreat', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1, random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(session);
  await tap(session, 'go:leave');
  assert.match(session.root.text(), /Leave the trail/);
  await tap(session, 'retreat');
  await waitFor(() => stored(session.storage).report?.result === 'Retreat');
  assert.equal(stored(session.storage).run, null);
  session.camp.destroy();

  const combat = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
  await departFromUi(combat);
  await tap(combat, 'route:0:0');
  await waitFor(() => combat.runtime.getState().mode === 'resume');
  combat.camp.open('expedition');
  assert.equal(combat.root.button('go:leave'), null);
  const denied = await combat.runtime.retreat(combat.runtime.tokens());
  assert.notEqual(denied.status, 'ok');
  combat.camp.destroy();
});

test('retreat after loot keeps half of each material rounded down', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1, random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await winCurrentBattle(session);
  await acknowledgeFromUi(session);
  await tap(session, 'route:1:0');
  await waitFor(() => stored(session.storage).run.step === 2);
  const bag = clone(stored(session.storage).run.bag);
  const wallet = clone(stored(session.storage).wallet);
  await tap(session, 'go:leave');
  await tap(session, 'retreat');
  await waitFor(() => stored(session.storage).report?.result === 'Retreat');
  const report = stored(session.storage).report;
  for (const [key, amount] of Object.entries(bag)) {
    assert.equal(report.loot[key] ?? 0, Math.floor(amount * 0.5));
    assert.equal(stored(session.storage).wallet[key], wallet[key] + Math.floor(amount * 0.5));
  }
  session.camp.destroy();
});

test('report dismissal through Close, Back, Park ledger and Prepare another run', async () => {
  async function settledReport() {
    const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
    await departFromUi(session);
    await tap(session, 'go:leave');
    await tap(session, 'retreat');
    await waitFor(() => stored(session.storage).report);
    session.camp.open('expedition');
    return session;
  }

  const closeSession = await settledReport();
  await tap(closeSession, 'close');
  await waitFor(() => stored(closeSession.storage).report == null);
  assert.equal(closeSession.root.hidden, true);
  closeSession.camp.destroy();

  const backSession = await settledReport();
  await tap(backSession, 'back');
  await waitFor(() => stored(backSession.storage).report == null);
  assert.match(backSession.root.text(), /Coastal park/);
  backSession.camp.destroy();

  const ledger = await settledReport();
  await tap(ledger, 'go:camp');
  await waitFor(() => stored(ledger.storage).report == null);
  assert.match(ledger.root.text(), /Coastal park/);
  ledger.camp.destroy();

  const again = await settledReport();
  await tap(again, 'again');
  await waitFor(() => stored(again.storage).report == null);
  assert.equal(stored(again.storage).run, null);
  assert.match(again.root.text(), /Set out/);
  again.camp.destroy();
});

test('reload during an expedition restores the committed route', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]) });
  const departed = await departFromUi(session);
  const stops = clone(departed.run.stops);
  session.camp.destroy();
  await session.runtime.suspend();
  const restored = await loadedRuntime(null, { storage: session.storage, locks: session.locks, instanceId: 'reload' });
  const again = await openExpeditionCamp(null, { runtime: restored.runtime, storage: restored.storage, locks: restored.locks });
  again.camp.open('expedition');
  assert.deepEqual(stored(again.storage).run.stops, stops);
  assert.match(again.root.text(), /Run 1 · stop 1 of 5/);
  again.camp.destroy();
});

test('suspension and stale callbacks cannot mutate the expedition', async () => {
  const session = await openExpeditionCamp(fundedCamp());
  await departFromUi(session);
  const stale = routeButtons(session)[0];
  await session.runtime.suspend();
  session.camp.open('expedition');
  session.root.dispatch('click', { target: stale });
  await flush();
  assert.equal(stored(session.storage).run.pending, false);
  assert.equal(stored(session.storage).run.step, 0);
  session.camp.destroy();
});

test('confirmed and uncertain save failures keep the previous expedition state', async () => {
  const session = await openExpeditionCamp(fundedCamp());
  await departFromUi(session);
  session.storage.failSet = namedError('QuotaExceededError', 'quota');
  await tap(session, 'route:0:0');
  await waitFor(() => session.root.innerHTML.includes('Save unavailable'));
  assert.equal(stored(session.storage).run.pending, false);
  session.storage.failSet = null;
  await tap(session, 'retrysave');
  await waitFor(() => session.runtime.getState().paused === false);
  assert.equal(stored(session.storage).run.pending, false);
  session.camp.destroy();

  const uncertain = await openExpeditionCamp(fundedCamp());
  await departFromUi(uncertain);
  uncertain.storage.mismatchReadBack = true;
  await tap(uncertain, 'route:0:0');
  await waitFor(() => uncertain.runtime.getState().halted === true);
  assert.ok(uncertain.root.button('reloadsave'));
  uncertain.camp.destroy();
});

test('injected expedition writes never touch the legacy camp key', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await winCurrentBattle(session);
  await acknowledgeFromUi(session);
  await tap(session, 'go:leave');
  await tap(session, 'retreat');
  await waitFor(() => stored(session.storage).report);
  await tap(session, 'again');
  await waitFor(() => stored(session.storage).report == null);
  assert.equal(session.localStorage.writes.length, 0);
  assert.equal(session.localStorage.getItem('rootboundAfter.camp.v1'), null);
  session.camp.destroy();
});

test('existing injected camp economy still commits through the runtime', async () => {
  const session = await openExpeditionCamp(fundedCamp());
  session.camp.open('cat');
  await tap(session, 'invite:kaya');
  await waitFor(() => stored(session.storage).units.kaya);
  assert.equal(stored(session.storage).wallet.seed, 19);
  assert.equal(session.localStorage.writes.length, 0);
  session.camp.destroy();
});

test('opening retry, resume or settle never retries or settles by itself', async () => {
  const retrySave = fundedCamp();
  const seed = await openExpeditionCamp(retrySave);
  await seed.runtime.depart(seed.runtime.tokens());
  const pending = stored(seed.storage);
  pending.run.pending = true;
  seed.camp.destroy();
  const retry = await openExpeditionCamp(pending, { startingFocus: 1 });
  const before = clone(stored(retry.storage));
  retry.camp.open('expedition');
  retry.camp.open('camp');
  retry.camp.open('expedition');
  assert.deepEqual(stored(retry.storage).run, before.run);
  retry.camp.destroy();

  const resume = await openExpeditionCamp(fundedCamp(), { startingFocus: 1 });
  await departFromUi(resume);
  await tap(resume, 'route:0:0');
  await waitFor(() => resume.runtime.getState().mode === 'resume');
  const checkpoint = clone(stored(resume.storage).run.checkpoint);
  resume.camp.open('camp');
  resume.camp.open('expedition');
  assert.equal(stored(resume.storage).run.checkpoint.id, checkpoint.id);
  assert.equal(stored(resume.storage).run.checkpoint.seq, checkpoint.seq);
  resume.camp.destroy();
});

test('read-only, malformed, future and narrow adapters keep expedition writes guarded', async () => {
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  const locks = createMemoryLocks();
  const writer = await loadedRuntime(null, { storage, locks, instanceId: 'writer' });
  const reader = await openExpeditionCamp(null, { storage, locks, instanceId: 'reader', startingFocus: 1 });
  reader.camp.open('expedition');
  assert.equal(reader.root.button('depart').disabled, true);
  reader.camp.destroy();
  await writer.runtime.suspend();

  const malformed = await openExpeditionCamp(null, { storage: createMemoryStorage({ [SAVE_KEY]: '{bad' }), startingFocus: 1 });
  malformed.camp.open('expedition');
  assert.match(malformed.root.innerHTML, /Save unavailable/);
  malformed.camp.destroy();

  const future = await openExpeditionCamp(fundedCamp({ run: { pending: true, checkpoint: { version: 9 } } }), { startingFocus: 1 });
  future.camp.open('expedition');
  assert.match(future.root.text(), /Save unavailable/);
  future.camp.destroy();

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
  };
  const narrow = await openGuardedCamp(null, { runtime: loaded.runtime, storage: loaded.storage, adapter });
  await loaded.runtime.depart(loaded.runtime.tokens());
  narrow.camp.open('expedition');
  assert.equal(routeButtons(narrow)[0].disabled, true);
});
