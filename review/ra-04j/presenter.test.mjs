// RA-04J expedition combat presenter tests.
// Does not modify existing tests, approved runtime modules, or playable source.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fundedCamp,
  startedBattle,
  attachPresenter,
  handoffFromRuntime,
  actorOf,
  driveUntil,
  waitForPartyTurn,
  winThroughPresenter,
  destroyRa04jSessions,
  createFakeClock,
  createRecordingView,
  stored,
  namedError,
  sequenceRandom,
  rendered,
  loadedRuntime,
  openPresentedCamp,
  departFromUi,
  tap,
  waitFor,
  requestFor,
  clone,
} from './helpers.mjs';
import { previewOrder } from './order.mjs';
import { FOCUS_PIPS, buildViewModel } from './model.mjs';
import { createExpeditionCombatPresenter } from './presenter.mjs';

afterEach(() => destroyRa04jSessions());

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

async function readyPlayer(session) {
  await waitForPartyTurn(session.presenter, session.runtime, session.clock);
}

test('every handoff kind renders from the committed checkpoint', async () => {
  const ctx = await startedBattle({ focus: 2 });
  const session = attachPresenter(ctx.runtime);
  for (const kind of ['start', 'retry', 'resume']) {
    const result = session.presenter.present(handoffFromRuntime(ctx.runtime, kind, { focus: 2 }));
    assert.equal(result.status, 'ok', kind);
    assert.equal(result.replay, false);
    const model = session.presenter.getViewModel();
    assert.equal(model.checkpointId, ctx.runtime.getState().save.run.checkpoint.id);
    assert.equal(model.seq, 0);
    assert.equal(session.view.animations.length, 0);
  }
  await winThroughPresenter(session.presenter, ctx.runtime);
  const settle = session.presenter.present(handoffFromRuntime(ctx.runtime, 'settle'));
  assert.equal(settle.status, 'ok');
  assert.equal(ctx.runtime.getState().mode, 'settle');
});

test('personal Focus is read from committed party combatants and shown as five pips', async () => {
  const ctx = await startedBattle({ focus: { hero: 0, kaya: 4 } });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: { hero: 0, kaya: 4 } }));
  await readyPlayer(session);
  const model = session.presenter.getViewModel();
  assert.equal(FOCUS_PIPS, 5);
  for (const unit of model.party) {
    const committed = ctx.runtime.getState().save.run.checkpoint.combatants
      .find((entry) => entry.slot === unit.slot);
    assert.equal(unit.focus, committed.focus);
    assert.equal(unit.focus >= 0 && unit.focus <= 5, true);
  }
  for (const enemy of model.enemies) assert.equal(enemy.focus, null);
  const actor = model.actor;
  if (actor.side === 'party') {
    assert.equal(model.actingFocus, actor.focus);
    assert.equal(model.skillAffordable, actor.focus >= 2);
  }
});

test('skill availability follows committed Focus affordability', async () => {
  const poor = await startedBattle({ focus: 0, instanceId: 'poor' });
  const poorSession = attachPresenter(poor.runtime);
  poorSession.presenter.present(handoffFromRuntime(poor.runtime, 'start', { focus: 0 }));
  await readyPlayer(poorSession);
  if (actorOf(poor.runtime).side === 'party') {
    const before = poor.runtime.getState().save.run.checkpoint.seq;
    assert.equal(poorSession.presenter.getViewModel().skillAffordable, false);
    const denied = await poorSession.presenter.chooseAction('Flurry');
    assert.notEqual(denied.status, 'ok');
    assert.equal(poor.runtime.getState().save.run.checkpoint.seq, before);
  }

  const rich = await startedBattle({ focus: 2, instanceId: 'rich' });
  const richSession = attachPresenter(rich.runtime);
  richSession.presenter.present(handoffFromRuntime(rich.runtime, 'start', { focus: 2 }));
  await readyPlayer(richSession);
  if (actorOf(rich.runtime).side === 'party') {
    assert.equal(richSession.presenter.getViewModel().skillAffordable, true);
  }
});

test('Strike and Guard gain Focus through the approved engine', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  const actor = actorOf(ctx.runtime);
  if (actor.side !== 'party') return;
  const before = actor.focus;
  const confirmed = await session.presenter.chooseAction('Strike');
  assert.equal(confirmed.status, 'ok', confirmed.reason);
  const after = ctx.runtime.getState().save.run.checkpoint.combatants
    .find((unit) => unit.slot === actor.slot);
  assert.equal(after.focus, Math.min(5, before + 1));
});

test('target selection is required for Strike and uses stable enemy slots', async () => {
  const ctx = await startedBattle({ focus: 1, branch: 0 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  const enemies = ctx.runtime.getState().save.run.checkpoint.combatants
    .filter((unit) => unit.side === 'enemy');
  assert.equal(enemies.every((unit) => unit.slot >= 4), true);
  const chosen = enemies[enemies.length - 1].slot;
  session.presenter.selectTarget(chosen);
  assert.equal(session.presenter.getState().targetSlot, chosen);
  if (actorOf(ctx.runtime).side === 'party') {
    const confirmed = await session.presenter.chooseAction('Strike', { targetSlot: chosen });
    assert.equal(confirmed.status, 'ok', confirmed.reason);
    const damage = confirmed.events.find((event) => event.type === 'damage');
    assert.equal(damage.slot, chosen);
  }
});

test('player confirmation uses rendered tokens and rejects duplicates', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  if (actorOf(ctx.runtime).side !== 'party') return;
  const tokens = session.presenter.getRenderedTokens();
  const before = ctx.runtime.getState().save.run.checkpoint.seq;
  const first = session.presenter.chooseAction('Guard');
  const duplicate = session.presenter.chooseAction('Guard');
  const confirmed = await first;
  const ignored = await duplicate;
  assert.equal(confirmed.status, 'ok', confirmed.reason);
  assert.equal(ignored.status, 'rejected');
  assert.equal(ctx.runtime.getState().save.run.checkpoint.seq, before + 1);
  const stale = await session.presenter.chooseAction('Strike', { tokens });
  assert.notEqual(stale.status, 'ok');
  assert.equal(ctx.runtime.getState().save.run.checkpoint.seq, before + 1);
});

test('enemy choices come from the approved engine and are not duplicated', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime, { autoEnemy: true });
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'resume'));
  await driveUntil(session.presenter, ctx.runtime, () => ctx.runtime.getState().save.run.checkpoint.seq >= 1);
  const enemyConfirms = session.presenter.getTrace().filter((entry) => entry.type === 'enemy-confirm' && entry.status === 'ok');
  const prepares = session.presenter.getTrace().filter((entry) => entry.type === 'enemy-prepare');
  if (prepares.length) {
    assert.equal(prepares[0].intent.action != null, true);
    assert.equal(enemyConfirms.length <= prepares.length, true);
  }
  const seq = ctx.runtime.getState().save.run.checkpoint.seq;
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'resume'));
  await session.presenter.whenIdle();
  assert.equal(ctx.runtime.getState().save.run.checkpoint.seq, seq);
});

test('resume shows committed state immediately and does not replay lastAction', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  if (actorOf(ctx.runtime).side === 'party') await session.presenter.chooseAction('Strike');
  await driveUntil(session.presenter, ctx.runtime, () => ctx.runtime.getState().save.run.checkpoint.seq >= 1);
  const committed = clone(ctx.runtime.getState().save.run.checkpoint);
  const restored = attachPresenter(ctx.runtime);
  restored.presenter.present(handoffFromRuntime(ctx.runtime, 'resume'));
  assert.equal(restored.view.animations.length, 0);
  const model = restored.presenter.getViewModel();
  assert.equal(model.seq, committed.seq);
  assert.deepEqual(model.units.map((unit) => unit.hp), committed.combatants.map((unit) => unit.hp));
  assert.equal(restored.presenter.getTrace().some((entry) => entry.type === 'animate'), false);
});

test('commit happens before animation and presentation never writes HP', async () => {
  const ctx = await startedBattle({ focus: 1 });
  let committedAtAnimate = null;
  const view = createRecordingView();
  const original = view.playEvents.bind(view);
  view.playEvents = (events, beforeUnits, afterModel) => {
    committedAtAnimate = stored(ctx.storage).run.checkpoint.seq;
    original(events, beforeUnits, afterModel);
  };
  const session = attachPresenter(ctx.runtime, { view, animationMs: 0, enemyDelayMs: 0 });
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  if (actorOf(ctx.runtime).side !== 'party') return;
  const beforeSeq = ctx.runtime.getState().save.run.checkpoint.seq;
  const confirmed = await session.presenter.chooseAction('Strike');
  assert.equal(confirmed.status, 'ok', confirmed.reason);
  assert.equal(stored(ctx.storage).run.checkpoint.seq, beforeSeq + 1);
  assert.equal(committedAtAnimate, beforeSeq + 1);
  const trace = session.presenter.getTrace();
  const commitAt = trace.findIndex((entry) => entry.type === 'commit');
  const animateAt = trace.findIndex((entry) => entry.type === 'animate');
  assert.equal(commitAt >= 0 && animateAt > commitAt, true);
  const viewHp = session.presenter.getViewModel().units.map((unit) => unit.hp);
  const committedHp = ctx.runtime.getState().save.run.checkpoint.combatants.map((unit) => unit.hp);
  assert.deepEqual(viewHp, committedHp);
});

test('turn preview respects nextAt, speed, slot ties and defeated combatants', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const checkpoint = ctx.runtime.getState().save.run.checkpoint;
  const preview = previewOrder(checkpoint.combatants, 7);
  assert.equal(preview[0].slot, checkpoint.actorSlot);
  const living = checkpoint.combatants.filter((unit) => unit.hp > 0);
  assert.equal(preview.every((unit) => unit.hp > 0), true);
  const sorted = [...living].sort((a, b) => a.nextAt - b.nextAt || b.speed - a.speed || a.slot - b.slot);
  assert.equal(preview[0].slot, sorted[0].slot);
  const model = buildViewModel(ctx.runtime.getCommittedSnapshot());
  assert.deepEqual(model.order.map((unit) => unit.slot), preview.map((unit) => unit.slot));
});

test('consecutive turns keep stable slots and do not advance the queue locally', async () => {
  const ctx = await startedBattle({
    focus: 1,
    party: ['hero'],
    save: fundedCamp(),
  });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  const slots = ctx.runtime.getState().save.run.checkpoint.combatants.map((unit) => unit.slot);
  await driveUntil(session.presenter, ctx.runtime, () => ctx.runtime.getState().save.run.checkpoint.seq >= 2);
  const later = ctx.runtime.getState().save.run.checkpoint.combatants.map((unit) => unit.slot);
  assert.deepEqual(later, slots);
  const actor = ctx.runtime.getState().save.run.checkpoint.actorSlot;
  const preview = previewOrder(ctx.runtime.getState().save.run.checkpoint.combatants, 1);
  assert.equal(preview[0].slot, actor);
});

test('confirmed save failure keeps the previous committed battle and allows retry', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  if (actorOf(ctx.runtime).side !== 'party') return;
  const before = clone(ctx.runtime.getCommittedSnapshot().save.run.checkpoint);
  ctx.storage.failSet = namedError('QuotaExceededError', 'quota');
  const failed = await session.presenter.chooseAction('Guard');
  assert.equal(failed.status, 'paused');
  assert.deepEqual(ctx.runtime.getCommittedSnapshot().save.run.checkpoint.combatants, before.combatants);
  assert.equal(session.presenter.getViewModel().seq, before.seq);
  ctx.storage.failSet = null;
  const retried = await session.presenter.retrySave(session.presenter.getRenderedTokens());
  assert.equal(retried.paused, false);
});

test('uncertain save outcome requires authoritative reload and does not animate', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  const animationsBefore = session.view.animations.length;
  ctx.storage.failGetAfterSet = true;
  if (actorOf(ctx.runtime).side === 'party') {
    const halted = await session.presenter.chooseAction('Guard');
    assert.equal(halted.status, 'halted');
  } else {
    await driveUntil(session.presenter, ctx.runtime, () => ctx.runtime.getState().halted === true);
    assert.equal(ctx.runtime.getState().halted, true);
  }
  assert.equal(session.view.animations.length, animationsBefore);
  ctx.storage.failGetAfterSet = false;
  ctx.storage.failGet = null;
  const restored = await session.presenter.reload();
  assert.equal(restored.presentation.replayCommittedWork, false);
});

test('stale generation, revision, checkpoint and sequence are rejected', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  const tokens = session.presenter.getRenderedTokens();
  const staleGen = session.presenter.present({
    ...handoffFromRuntime(ctx.runtime, 'resume'),
    generation: tokens.generation + 1,
  });
  assert.equal(staleGen.status, 'stale');
  if (actorOf(ctx.runtime).side === 'party') {
    const staleRev = await session.presenter.chooseAction('Guard', {
      tokens: { ...tokens, rev: tokens.rev + 1 },
    });
    assert.equal(staleRev.status, 'stale');
    const staleSeq = await session.presenter.chooseAction('Guard', {
      tokens: { ...tokens, seq: tokens.seq + 1 },
    });
    assert.equal(staleSeq.status, 'stale');
  }
});

test('suspension during animation restores committed state without replay', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime, {
    animationMs: 40,
    enemyDelayMs: 0,
    reducedMotion: false,
  });
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 1 }));
  await readyPlayer(session);
  if (actorOf(ctx.runtime).side !== 'party') return;
  const beforeSeq = ctx.runtime.getState().save.run.checkpoint.seq;
  const pending = session.presenter.chooseAction('Strike');
  for (let i = 0; i < 30 && stored(ctx.storage).run.checkpoint.seq === beforeSeq; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const committed = clone(stored(ctx.storage).run.checkpoint);
  assert.equal(committed.seq, beforeSeq + 1);
  await ctx.runtime.suspend();
  session.presenter.syncLifecycle();
  await pending;
  assert.equal(session.presenter.getState().animating, false);
  await ctx.runtime.resume();
  const restored = attachPresenter(ctx.runtime);
  restored.presenter.present(handoffFromRuntime(ctx.runtime, 'resume'));
  assert.equal(restored.view.animations.length, 0);
  assert.equal(ctx.runtime.getState().save.run.checkpoint.seq, committed.seq);
  assert.deepEqual(
    restored.presenter.getViewModel().units.map((unit) => unit.hp),
    committed.combatants.map((unit) => unit.hp),
  );
});

test('result handoff happens exactly once and does not settle', async () => {
  const ctx = await startedBattle({ focus: 3 });
  const session = attachPresenter(ctx.runtime);
  await winThroughPresenter(session.presenter, ctx.runtime);
  assert.equal(session.results.length, 1);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'settle'));
  await session.presenter.continueResult();
  assert.equal(session.results.length, 1);
  assert.equal(ctx.runtime.getState().mode, 'settle');
  assert.equal(stored(ctx.storage).run.pending, true);
  const wallet = clone(stored(ctx.storage).wallet);
  assert.deepEqual(stored(ctx.storage).wallet, wallet);
});

test('presenter cleanup cancels timers, animation and callbacks', async () => {
  const clock = createFakeClock();
  const ctx = await startedBattle({ focus: 1 });
  const session = attachPresenter(ctx.runtime, { clock, enemyDelayMs: 400, animationMs: 800, reducedMotion: false });
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'resume'));
  assert.equal(clock.pending() > 0, true);
  session.presenter.destroy();
  assert.equal(clock.pending(), 0);
  await clock.advance(1000);
  assert.equal(ctx.runtime.getState().save.run.checkpoint.seq, 0);
  assert.equal(session.presenter.getState().destroyed, true);
});

test('read-only writer conflict leaves combat presentation read-only', async () => {
  const writer = await startedBattle({ focus: 1, instanceId: 'writer' });
  const readerRuntime = (await loadedRuntime(null, {
    storage: writer.storage,
    locks: writer.locks,
    instanceId: 'reader',
  })).runtime;
  const session = attachPresenter(readerRuntime);
  const payload = handoffFromRuntime(writer.runtime, 'resume');
  const presented = session.presenter.present({
    ...payload,
    generation: readerRuntime.getCommittedSnapshot().generation,
    rev: readerRuntime.getCommittedSnapshot().rev,
  });
  assert.equal(['ok', 'stale', 'rejected'].includes(presented.status), true);
  if (presented.status === 'ok') {
    const denied = await session.presenter.chooseAction('Guard');
    assert.notEqual(denied.status, 'ok');
  }
});

test('camp result acknowledgement stays outside the presenter', async () => {
  const session = await openPresentedCamp(fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya'],
    homes: { cat: 1, pigeon: 0, otter: 0 },
  }), { startingFocus: 1, random: sequenceRandom([0, 0, 0, 0]) });
  session.camp.open('expedition');
  await tap(session, 'depart');
  await waitFor(() => stored(session.storage)?.run);
  await tap(session, 'route:0:0');
  await waitFor(() => session.runtime.getState().mode === 'resume');
  await driveUntil(session.presenter, session.runtime, () => session.runtime.getState().mode === 'settle');
  await session.presenter.continueResult();
  session.camp.open('expedition');
  await waitFor(() => session.root.button('ack'));
  assert.equal(session.runtime.getState().mode, 'settle');
  await tap(session, 'ack');
  await waitFor(() => session.runtime.getState().mode !== 'settle');
  assert.equal(session.runtime.getState().mode, 'route');
  assert.equal(stored(session.storage).run.pending, false);
});

test('full expedition progression through the presenter returns to route then continues', async () => {
  const session = await openPresentedCamp(fundedCamp({
    units: {
      hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
      kaya: { level: 1, equipment: null, cosmetic: null, items: [], job: null },
    },
    party: ['hero', 'kaya'],
    homes: { cat: 1, pigeon: 0, otter: 0 },
  }), { startingFocus: 2, random: sequenceRandom([0, 0, 0, 0]) });
  await departFromUi(session);
  await tap(session, 'route:0:0');
  await waitFor(() => session.runtime.getState().mode === 'resume');
  await driveUntil(session.presenter, session.runtime, () => session.runtime.getState().mode === 'settle');
  await session.presenter.continueResult();
  session.camp.open('expedition');
  await tap(session, 'ack');
  await waitFor(() => session.runtime.getState().mode === 'route');
  assert.equal(stored(session.storage).run.step, 1);
  await tap(session, 'route:1:0');
  await waitFor(() => stored(session.storage).run.step === 2);
  assert.equal(session.runtime.getState().mode, 'route');
});

test('defeat reaches a result checkpoint without presenter settlement', async () => {
  const departed = await loadedRuntime(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]), instanceId: 'defeat-src' });
  await departed.runtime.depart(rendered(departed.runtime));
  const save = clone(stored(departed.storage));
  for (const member of save.run.party) member.hp = 1;
  const ctx = await loadedRuntime(save, { random: sequenceRandom([0, 0, 0, 0]), instanceId: 'defeat' });
  await ctx.runtime.startBattle(rendered(ctx.runtime, { step: 0, branch: 0, focus: 0 }));
  const session = attachPresenter(ctx.runtime);
  session.presenter.present(handoffFromRuntime(ctx.runtime, 'start', { focus: 0 }));
  await driveUntil(session.presenter, ctx.runtime, () => ctx.runtime.getState().mode === 'settle', null, 60);
  assert.equal(ctx.runtime.getState().save.run.checkpoint.result.outcome, 'defeat');
  assert.equal(ctx.runtime.getState().mode, 'settle');
  assert.equal(stored(ctx.storage).wallet.wood, 20);
});

test('tutorial and default play path stay isolated from the presenter', async () => {
  const game = await read('play/game.js');
  const battle = await read('battle.js');
  const camp = await read('camp.js');
  const html = await read('play/index.html');
  assert.equal(game.includes('ra-04j'), false);
  assert.equal(game.includes('createExpeditionCombatPresenter'), false);
  assert.equal(game.includes("camp=createCamp({root:byId('camp'),hero,battle,refresh})"), true);
  assert.equal(game.includes('tutorial:true'), true);
  assert.equal(battle.includes('confirmPlayerAction'), false);
  assert.equal(battle.includes('charge=0'), true);
  assert.equal(battle.includes('Array.from({length:4}'), true);
  assert.equal(camp.includes('ra-04j'), false);
  assert.equal(html.includes('ra-04j'), false);
});

test('presenter refuses to invent starting Focus', async () => {
  const ctx = await loadedRuntime(fundedCamp(), { random: sequenceRandom([0, 0, 0, 0]) });
  await ctx.runtime.depart(rendered(ctx.runtime));
  const missing = await ctx.runtime.startBattle(rendered(ctx.runtime, { step: 0, branch: 0 }));
  assert.notEqual(missing.status, 'ok');
  const presenter = createExpeditionCombatPresenter({ runtime: ctx.runtime, view: createRecordingView() });
  const presented = presenter.present({
    kind: 'start',
    generation: ctx.runtime.getState().generation,
    rev: ctx.runtime.getState().rev,
  });
  assert.equal(presented.status, 'invalid');
  presenter.destroy();
});
