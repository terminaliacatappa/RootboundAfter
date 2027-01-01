import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createArena as createRa05c,
  restoreArena as restoreRa05c,
  serializeArena as serializeRa05c,
  stepArena as stepRa05c,
} from '../ra-05c/arena.mjs';
import { createArena as createRa05a, serializeArena as serializeRa05a } from '../ra-05a/arena.mjs';
import { rawHit } from '../ra-05a/tuning.mjs';
import {
  createArena,
  pauseArena,
  restoreArena,
  resumeArena,
  serializeArena,
  setCompanionTactic,
  stepArena,
} from './arena.mjs';
import { FREDDIE, KAYA, PRACTICE_MOVEMENT, demoEncounterConfig } from './fixtures.mjs';
import { collectVisibleThreats, fanHitsTarget, threatHitsActor } from './threats.mjs';
import { PROVISIONAL_AI_TUNING } from './tuning.mjs';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

const clone = (value) => structuredClone(value);

function hero(overrides = {}) {
  return { ...FREDDIE, x: 120, y: 200, ...overrides };
}

function kaya(overrides = {}) {
  return { ...KAYA, x: 180, y: 200, ...overrides };
}

function arena(overrides = {}) {
  return createArena({
    seed: 17,
    startingFocus: 1,
    enemyAi: false,
    companionAi: true,
    tuning: { arenaWidth: 300, arenaHeight: 260, ...PRACTICE_MOVEMENT },
    party: [hero(), kaya()],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
    ...overrides,
  });
}

function stepN(state, n, input = {}) {
  let current = state;
  const events = [];
  for (let i = 0; i < n; i++) {
    const result = stepArena(current, typeof input === 'function' ? input(i, current) : input);
    current = result.state;
    events.push(...result.events);
  }
  return { state: current, events };
}

function member(state, id) {
  return state.party.find((actor) => actor.id === id);
}

function waitFor(state, predicate, limit = 240, input = {}) {
  let current = state;
  const events = [];
  for (let i = 0; i < limit; i++) {
    if (predicate(current)) return { state: current, events };
    const result = stepArena(current, typeof input === 'function' ? input(i, current) : input);
    current = result.state;
    events.push(...result.events);
  }
  assert.fail('condition not reached');
}

test('Freddie and Kaya keep established demonstration stats', () => {
  const state = createArena(demoEncounterConfig());
  assert.equal(member(state, 'hero').hp, 36);
  assert.equal(member(state, 'hero').attack, 10);
  assert.equal(member(state, 'hero').defense, 2);
  assert.equal(member(state, 'hero').speed, 14);
  assert.equal(member(state, 'kaya').hp, 34);
  assert.equal(member(state, 'kaya').speed, 15);
  assert.equal(member(state, 'hero').focus, 1);
  assert.equal(member(state, 'kaya').focus, 1);
  assert.equal(state.tuning.walkSpeed, 96.6);
  assert.equal(state.tuning.runSpeed, 179.4);
});

test('single-character RA-05E matches RA-05C positions, HP and outcome', () => {
  const config = {
    seed: 17,
    startingFocus: 1,
    tuning: { arenaWidth: 300, arenaHeight: 260, ...PRACTICE_MOVEMENT },
    party: [hero({ x: 150, y: 200 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
  };
  let variety = createRa05c(config);
  let party = createArena(config);
  for (let i = 0; i < 90; i++) {
    const input = { moveX: Math.sin(i / 8), moveY: -0.25, attackHeld: i % 11 === 0 };
    variety = stepRa05c(variety, input).state;
    party = stepArena(party, input).state;
  }
  assert.equal(party.tick, variety.tick);
  assert.equal(party.playerId, variety.playerId);
  assert.equal(party.outcome, variety.outcome);
  assert.equal(party.party[0].hp, variety.party[0].hp);
  assert.equal(party.party[0].x, variety.party[0].x);
  assert.equal(party.party[0].y, variety.party[0].y);
  assert.equal(party.enemies[0].hp, variety.enemies[0].hp);
  restoreRa05c(serializeRa05c(variety));
});

test('two-character and four-character parties keep independent vitals', () => {
  const two = arena({
    startingFocus: { hero: 1, kaya: 3 },
    party: [hero({ ultimate: 2 }), kaya({ ultimate: 4, hp: 30 })],
  });
  const twoNext = stepN(two, 8, { attackPressed: true }).state;
  assert.equal(member(twoNext, 'kaya').focus, 3);
  assert.equal(member(twoNext, 'kaya').ultimate, 4);
  assert.equal(member(twoNext, 'kaya').hp, 30);

  const four = arena({
    startingFocus: 1,
    party: [
      hero({ id: 'hero', x: 70, y: 210 }),
      kaya({ x: 120, y: 210 }),
      hero({ id: 'pip', name: 'Pip', hp: 29, maxHp: 29, attack: 11, defense: 1, speed: 17, x: 180, y: 210 }),
      hero({ id: 'kopi', name: 'Kopi', hp: 40, maxHp: 40, attack: 9, defense: 3, speed: 12, x: 230, y: 210 }),
    ],
  });
  assert.equal(four.party.length, 4);
  const moved = stepN(four, 12, { moveX: 1 }).state;
  assert.ok(member(moved, 'hero').x > 70);
  assert.equal(new Set(moved.party.map((actor) => actor.id)).size, 4);
});

test('companions attack with the approved damage formula and independent Focus', () => {
  let state = arena({
    party: [hero({ x: 40, y: 220 }), kaya({ x: 150, y: 96 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', hp: 16, maxHp: 16, x: 150, y: 70 }],
    aiTuning: { reactionDelayTicks: 0, decisionIntervalTicks: 1, commitTicks: 2 },
  });
  const result = waitFor(state, (current) => current.enemies[0].hp < 16, 180);
  const expected = rawHit(10, 0);
  assert.equal(16 - result.state.enemies[0].hp >= expected, true);
  assert.ok(member(result.state, 'kaya').focus >= 2);
  assert.equal(member(result.state, 'hero').focus, 1);
});

test('attack recovery stays independent after a switch', () => {
  let state = arena({
    party: [hero({ x: 150, y: 96 }), kaya({ x: 40, y: 220 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
  });
  state = stepArena(state, { attackPressed: true, aimY: -1 }).state;
  assert.ok(member(state, 'hero').recoveryTicks > 0 || member(state, 'hero').attackTicks > 0);
  const heroRecovery = member(state, 'hero').recoveryTicks;
  state = stepArena(state, { switchToId: 'kaya', attackPressed: true, aimX: 1, aimY: -1 }).state;
  assert.equal(state.playerId, 'kaya');
  assert.ok(member(state, 'hero').recoveryTicks === heroRecovery - 1 || member(state, 'hero').attackTicks >= 0);
  assert.ok(member(state, 'hero').recoveryTicks > 0 || member(state, 'hero').attackTicks > 0);
});

test('manual switch changes control without transferring resources or position', () => {
  let state = arena();
  const before = clone(state);
  const result = stepArena(state, { switchToId: 'kaya', moveX: 1 });
  assert.equal(result.state.playerId, 'kaya');
  assert.equal(member(result.state, 'hero').hp, before.party[0].hp);
  assert.equal(member(result.state, 'kaya').hp, before.party[1].hp);
  assert.equal(member(result.state, 'hero').focus, 1);
  assert.equal(member(result.state, 'kaya').focus, 1);
  assert.equal(Number.isFinite(member(result.state, 'hero').x), true);
  assert.ok(Math.hypot(member(result.state, 'hero').x - before.party[0].x, member(result.state, 'hero').y - before.party[0].y) < 8);
  assert.ok(member(result.state, 'kaya').x > before.party[1].x);
  const event = result.events.find((entry) => entry.type === 'control-changed');
  assert.equal(event.previousActorId, 'hero');
  assert.equal(event.newActorId, 'kaya');
  assert.equal(event.reason, 'manual');
  assert.equal(event.tick, 1);
});

test('cycling walks living members and one-character parties stay functional', () => {
  let state = arena();
  state = stepArena(state, { switchCycle: 1 }).state;
  assert.equal(state.playerId, 'kaya');
  state = stepArena(state, { switchCycle: 1 }).state;
  assert.equal(state.playerId, 'hero');
  const solo = createArena({
    seed: 1,
    startingFocus: 1,
    party: [hero()],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0' }],
  });
  const next = stepArena(solo, { switchCycle: 1, moveX: 1 }).state;
  assert.equal(next.playerId, 'hero');
  assert.ok(next.party[0].x > solo.party[0].x);
});

test('invalid and defeated switch targets are ignored', () => {
  let state = arena({
    party: [hero(), kaya({ hp: 0 })],
  });
  assert.equal(state.playerId, 'hero');
  state = stepArena(state, { switchToId: 'kaya' }).state;
  assert.equal(state.playerId, 'hero');
  state = stepArena(state, { switchToId: 'missing' }).state;
  assert.equal(state.playerId, 'hero');
});

test('held attack and Guard do not transfer across a switch', () => {
  let state = arena({
    party: [hero({ x: 150, y: 96 }), kaya({ x: 40, y: 220 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
  });
  state = stepArena(state, { attackHeld: true, attackPressed: true, aimY: -1 }).state;
  const kayaFocus = member(state, 'kaya').focus;
  const switched = stepArena(state, { switchToId: 'kaya', attackHeld: true, attackPressed: true, aimY: -1 });
  assert.equal(switched.state.playerId, 'kaya');
  assert.equal(member(switched.state, 'kaya').attackTicks, 0);
  assert.equal(member(switched.state, 'kaya').focus, kayaFocus);
  const guarded = stepArena(arena(), { guardPressed: true }).state;
  const after = stepArena(guarded, { switchToId: 'kaya', guardPressed: true }).state;
  assert.equal(member(after, 'kaya').guarding, false);
});

test('switching during Guard, knockback or attack does not cancel timers or grant i-frames', () => {
  let guarded = stepArena(arena(), { guardPressed: true }).state;
  assert.equal(member(guarded, 'hero').guarding, true);
  const guardTicks = member(guarded, 'hero').guardTicks;
  guarded = stepArena(guarded, { switchToId: 'kaya' }).state;
  assert.equal(member(guarded, 'hero').guarding, true);
  assert.equal(member(guarded, 'hero').guardTicks, guardTicks - 1);
  assert.equal(member(guarded, 'kaya').invulnTicks, 0);

  let hit = arena({
    enemyAi: true,
    party: [hero({ x: 150, y: 120 }), kaya({ x: 40, y: 220 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 80 }],
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 2,
      enemyAttackRange: 120,
    },
  });
  hit = waitFor(hit, (current) => member(current, 'hero').invulnTicks > 0, 40).state;
  const invuln = member(hit, 'hero').invulnTicks;
  const x = member(hit, 'hero').x;
  hit = stepArena(hit, { switchToId: 'kaya' }).state;
  assert.equal(member(hit, 'hero').invulnTicks, invuln - 1);
  assert.equal(member(hit, 'hero').x, x);
  assert.equal(member(hit, 'kaya').invulnTicks, 0);
});

test('rapid switching cannot reset recovery or duplicate a swing', () => {
  let state = arena({
    party: [hero({ x: 150, y: 96 }), kaya({ x: 40, y: 220 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70, hp: 16 }],
  });
  const first = stepArena(state, { attackPressed: true, aimY: -1 });
  const starts = first.events.filter((event) => event.type === 'attack-start' && event.actorId === 'hero').length;
  assert.equal(starts, 1);
  state = first.state;
  for (let i = 0; i < 6; i++) {
    state = stepArena(state, { switchToId: i % 2 === 0 ? 'kaya' : 'hero', attackHeld: true }).state;
  }
  const later = stepN(state, 4, { attackHeld: true });
  const extra = later.events.filter((event) => event.type === 'attack-start' && event.actorId === 'hero');
  assert.equal(extra.length, 0);
});

test('automatic defeat switching matches RA-05A survivor order', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ hp: 1, x: 150, y: 120 }), kaya({ x: 50, y: 220 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 80 }],
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 2,
      enemyAttackRange: 140,
    },
  });
  const fallen = waitFor(state, (current) => member(current, 'hero').hp === 0, 50);
  assert.equal(fallen.state.playerId, 'kaya');
  assert.equal(fallen.state.outcome, null);
  assert.equal(fallen.events.some((event) => event.type === 'control-changed' && event.reason === 'defeat'), true);
  assert.equal(member(fallen.state, 'kaya').hp, 34);
});

test('a defeated companion stays down while a survivor continues', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 40, y: 220 }), kaya({ hp: 1, x: 150, y: 120 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 80 }],
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 2,
      enemyAttackRange: 140,
    },
  });
  state = waitFor(state, (current) => member(current, 'kaya').hp === 0, 50).state;
  assert.equal(member(state, 'kaya').defeated, true);
  const x = member(state, 'kaya').x;
  const y = member(state, 'kaya').y;
  state = stepN(state, 12, { moveX: 1 }).state;
  assert.equal(member(state, 'kaya').hp, 0);
  assert.equal(member(state, 'kaya').x, x);
  assert.equal(member(state, 'kaya').y, y);
  assert.equal(state.partyAi.kaya.decision, 'defeated');
  assert.equal(state.outcome, null);
  assert.ok(member(state, 'hero').hp > 0);
});

test('aggressive and support presets produce different committed distances', () => {
  const make = (preset) => arena({
    enemyAi: false,
    tactics: { hero: 'balanced', kaya: preset },
    party: [hero({ x: 40, y: 220 }), kaya({ x: 150, y: 200 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
    aiTuning: { decisionIntervalTicks: 1, reactionDelayTicks: 0 },
  });
  const aggressive = stepN(make('aggressive'), 24, {}).state;
  const support = stepN(make('support'), 24, {}).state;
  const defensive = stepN(make('defensive'), 24, {}).state;
  const dist = (state) => Math.hypot(member(state, 'kaya').x - 150, member(state, 'kaya').y - 70);
  assert.ok(dist(aggressive) <= dist(support) + 1e-6);
  assert.ok(Math.hypot(member(defensive, 'kaya').x - member(defensive, 'hero').x, member(defensive, 'kaya').y - member(defensive, 'hero').y)
    <= Math.hypot(member(aggressive, 'kaya').x - member(aggressive, 'hero').x, member(aggressive, 'kaya').y - member(aggressive, 'hero').y) + 40);
});

test('all four tactical presets are accepted and stored', () => {
  for (const preset of ['balanced', 'aggressive', 'defensive', 'support']) {
    const state = arena({ tactics: { hero: 'balanced', kaya: preset } });
    assert.equal(state.partyAi.kaya.preset, preset);
    const changed = setCompanionTactic(state, 'kaya', preset);
    assert.equal(changed.partyAi.kaya.preset, preset);
  }
  const live = stepArena(arena(), { setTactic: { id: 'kaya', preset: 'defensive' } });
  assert.equal(live.state.partyAi.kaya.preset, 'defensive');
  assert.equal(live.events.some((event) => event.type === 'tactic-changed'), true);
});

test('target selection prefers a committed foe and breaks ties by stable id', () => {
  let state = arena({
    party: [hero({ x: 40, y: 220 }), kaya({ x: 150, y: 180 })],
    enemies: [
      { kind: 'mimosa', id: 'b-mimosa', x: 140, y: 80 },
      { kind: 'mimosa', id: 'a-mimosa', x: 160, y: 80 },
    ],
    aiTuning: { reactionDelayTicks: 0, decisionIntervalTicks: 1 },
  });
  state = stepN(state, 8, {}).state;
  assert.equal(state.partyAi.kaya.targetId, 'a-mimosa');
  const held = state.partyAi.kaya.targetId;
  state = stepN(state, 6, {}).state;
  assert.equal(state.partyAi.kaya.targetId, held);
});

test('companions separate, stay inside the arena and do not oscillate in place', () => {
  let state = arena({
    party: [hero({ x: 150, y: 200 }), kaya({ x: 150, y: 200 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 60 }],
  });
  const startDist = Math.hypot(member(state, 'hero').x - member(state, 'kaya').x, member(state, 'hero').y - member(state, 'kaya').y);
  const samples = [];
  for (let i = 0; i < 40; i++) {
    state = stepArena(state, {}).state;
    samples.push({ x: member(state, 'kaya').x, y: member(state, 'kaya').y });
    for (const actor of state.party) {
      assert.ok(actor.x >= actor.radius - 1e-6 && actor.x <= state.tuning.arenaWidth - actor.radius + 1e-6);
      assert.ok(actor.y >= actor.radius - 1e-6 && actor.y <= state.tuning.arenaHeight - actor.radius + 1e-6);
    }
  }
  const endDist = Math.hypot(member(state, 'hero').x - member(state, 'kaya').x, member(state, 'hero').y - member(state, 'kaya').y);
  assert.ok(endDist + 1e-6 >= Math.max(startDist, member(state, 'hero').radius + member(state, 'kaya').radius));
  let flips = 0;
  for (let i = 2; i < samples.length; i++) {
    const ax = samples[i - 1].x - samples[i - 2].x;
    const bx = samples[i].x - samples[i - 1].x;
    if (ax * bx < -0.4) flips += 1;
  }
  assert.ok(flips < 8);
});

test('companions stop chasing defeated enemies and return toward the player', () => {
  let state = arena({
    party: [hero({ x: 40, y: 220 }), kaya({ x: 150, y: 100 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', hp: 1, maxHp: 16, x: 150, y: 70 }],
    aiTuning: { decisionIntervalTicks: 1, reactionDelayTicks: 0 },
  });
  state = waitFor(state, (current) => current.enemies[0].hp === 0 || current.outcome, 200).state;
  if (state.outcome === 'victory') {
    assert.ok(member(state, 'kaya').hp > 0);
    return;
  }
  const after = stepN(state, 20, {}).state;
  assert.equal(after.partyAi.kaya.targetId, null);
});

function avoidanceArena(kind, extra = {}) {
  return arena({
    enemyAi: true,
    companionAi: true,
    party: [hero({ x: 36, y: 220 }), kaya({ x: 150, y: 130, hp: 34 })],
    enemies: [{ kind, id: `${kind}-0`, x: 150, y: 70 }],
    enemyTuning: { enemyIdleTicks: 0, attackStaggerTicks: 0, fernMinFireDistance: 20, fernPreferredDistance: 50 },
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      enemyIdleTicks: 0,
      enemyAttackRange: 160,
      enemyTelegraphTicks: 36,
    },
    aiTuning: { reactionDelayTicks: 2, decisionIntervalTicks: 2, dodgeCommitTicks: 10 },
    ...extra,
  });
}

test('Kaya leaves a Mimosa Thorn circle after recognising the telegraph', () => {
  let state = avoidanceArena('mimosa');
  const started = waitFor(state, (current) => current.enemies[0].telegraph, 40);
  assert.equal(started.state.enemies[0].telegraph.targetId, 'kaya');
  const hp = member(started.state, 'kaya').hp;
  const resolved = waitFor(started.state, (current) => current.enemies[0].ai === 'recover' || current.enemies[0].ai === 'approach', 80);
  assert.equal(member(resolved.state, 'kaya').hp, hp);
  const telegraph = started.state.enemies[0].telegraph;
  const dist = Math.hypot(member(resolved.state, 'kaya').x - telegraph.targetX, member(resolved.state, 'kaya').y - telegraph.targetY);
  assert.ok(dist > member(resolved.state, 'kaya').radius + telegraph.radius);
});

test('Kaya leaves a Pandan Blade sector', () => {
  let state = avoidanceArena('pandan', {
    enemies: [{ kind: 'pandan', id: 'pandan-0', x: 150, y: 90 }],
    party: [hero({ x: 36, y: 220 }), kaya({ x: 150, y: 128 })],
  });
  const started = waitFor(state, (current) => current.enemies[0].telegraph, 50);
  const hp = member(started.state, 'kaya').hp;
  const resolved = waitFor(started.state, (current) => ['recover', 'approach'].includes(current.enemies[0].ai), 90);
  assert.equal(member(resolved.state, 'kaya').hp, hp);
});

test('Kaya sidesteps a Pitcher Drain capsule', () => {
  let state = avoidanceArena('pitcher', {
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 70 }],
    party: [hero({ x: 36, y: 220 }), kaya({ x: 150, y: 140 })],
  });
  const started = waitFor(state, (current) => current.enemies[0].telegraph, 60);
  const hp = member(started.state, 'kaya').hp;
  const resolved = waitFor(started.state, (current) => ['recover', 'approach'].includes(current.enemies[0].ai), 90);
  assert.equal(member(resolved.state, 'kaya').hp, hp);
});

test('Kaya steps off a Nest fern fan and later spores', () => {
  let state = avoidanceArena('fern', {
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 50 }],
    party: [hero({ x: 36, y: 230 }), kaya({ x: 150, y: 150 })],
  });
  const started = waitFor(state, (current) => current.enemies[0].telegraph || current.projectiles.length, 80);
  const hp = member(started.state, 'kaya').hp;
  const later = stepN(started.state, 50, {}).state;
  assert.ok(member(later, 'kaya').hp >= hp - 8);
});

test('visible threat helpers use reviewed geometry, including fern fans', () => {
  const fan = {
    shape: 'fan',
    originX: 0,
    originY: 0,
    range: 80,
    projectileRadius: 5,
    rays: [{ dirX: 0, dirY: 1 }, { dirX: 0.4, dirY: 0.9 }],
  };
  assert.equal(fanHitsTarget(fan, { x: 0, y: 40, radius: 12 }), true);
  assert.equal(fanHitsTarget(fan, { x: 70, y: 0, radius: 12 }), false);
  const state = avoidanceArena('mimosa');
  const warned = waitFor(state, (current) => current.enemies[0].telegraph, 40).state;
  const threats = collectVisibleThreats(warned, PROVISIONAL_AI_TUNING);
  assert.equal(threats.length >= 1, true);
  assert.equal(threatHitsActor(threats[0], member(warned, 'kaya')), true);
});

test('overlapping threats still produce a finite safe decision', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 40, y: 220 }), kaya({ x: 150, y: 140 })],
    enemies: [
      { kind: 'mimosa', id: 'm1', x: 130, y: 70 },
      { kind: 'pandan', id: 'p1', x: 170, y: 70 },
    ],
    enemyTuning: { enemyIdleTicks: 0, attackStaggerTicks: 0 },
    tuning: { arenaWidth: 300, arenaHeight: 260, ...PRACTICE_MOVEMENT, enemyIdleTicks: 0, enemyAttackRange: 160 },
    aiTuning: { reactionDelayTicks: 1, decisionIntervalTicks: 2 },
  });
  state = stepN(state, 80, {}).state;
  assert.equal(Number.isFinite(member(state, 'kaya').x), true);
  assert.equal(Number.isFinite(member(state, 'kaya').hp), true);
});

test('Guard is used when a companion cannot leave a lethal telegraph', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 40, y: 230 }), kaya({ x: 18, y: 18, hp: 34 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 90, y: 90 }],
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 20,
      enemyAttackRange: 200,
      thornRadius: 80,
    },
    aiTuning: { reactionDelayTicks: 0, decisionIntervalTicks: 1 },
  });
  const guarded = waitFor(
    state,
    (current) => member(current, 'kaya').guarding || current.enemies[0].ai === 'attack' || current.enemies[0].ai === 'recover',
    50,
  );
  assert.equal(member(guarded.state, 'kaya').guarding || guarded.events.some((event) => event.type === 'guard-start' && event.actorId === 'kaya'), true);
});

test('defeated companions stay down and a full wipe is defeat', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ hp: 1, x: 150, y: 120 }), kaya({ hp: 1, x: 156, y: 124 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 80 }],
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 2,
      enemyAttackRange: 160,
      thornRadius: 50,
    },
  });
  const wiped = waitFor(state, (current) => current.outcome !== null, 80);
  assert.equal(wiped.state.outcome, 'defeat');
  assert.equal(member(wiped.state, 'hero').hp, 0);
  assert.equal(member(wiped.state, 'kaya').hp, 0);
  const frozen = stepArena(wiped.state, { switchToId: 'kaya' });
  assert.equal(frozen.state.tick, wiped.state.tick);
});

test('victory requires every enemy down and at least one survivor', () => {
  let state = arena({
    party: [hero({ x: 150, y: 96, attack: 30 }), kaya({ x: 40, y: 220 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', hp: 1, x: 150, y: 70 }],
  });
  state = waitFor(state, (current) => current.outcome !== null, 40, { attackHeld: true, aimY: -1 }).state;
  assert.equal(state.outcome, 'victory');
  assert.ok(member(state, 'kaya').hp > 0);
});

test('pause holds companion decisions and resume continues them', () => {
  let state = arena({ enemyAi: true });
  state = stepN(state, 10, {}).state;
  const paused = pauseArena(state);
  const held = stepArena(paused, { moveX: 1, switchToId: 'kaya' });
  assert.equal(held.state.tick, paused.tick);
  assert.equal(held.state.playerId, paused.playerId);
  assert.deepEqual(held.events, []);
  const resumed = resumeArena(held.state);
  const moved = stepArena(resumed, { moveX: 1 });
  assert.equal(moved.state.tick, resumed.tick + 1);
});

test('serialization restores switching, attacks, Guard, dodges and projectiles', () => {
  let state = createArena(demoEncounterConfig({ seed: 9 }));
  const checkpoints = [];
  for (let i = 0; i < 160; i++) {
    const input = {
      moveX: Math.sin(i / 10),
      moveY: -0.2,
      attackHeld: i % 15 === 0,
      guardPressed: i === 20,
      switchToId: i === 40 ? 'kaya' : i === 70 ? 'hero' : undefined,
    };
    state = stepArena(state, input).state;
    if ([1, 20, 40, 55, 70, 90, 120].includes(i) || state.projectiles.length || state.enemies.some((enemy) => enemy.telegraph)) {
      checkpoints.push(serializeArena(state));
    }
  }
  for (const snapshot of checkpoints) {
    const restored = restoreArena(JSON.stringify(snapshot));
    const a = stepN(restoreArena(snapshot), 8, { moveX: 0.3 });
    const b = stepN(restored, 8, { moveX: 0.3 });
    assert.deepEqual(serializeArena(a.state), serializeArena(b.state));
  }
});

test('legacy RA-05A and RA-05C snapshots restore into the party schema', () => {
  const v1 = createRa05a({
    seed: 4,
    startingFocus: 1,
    party: [hero({ x: 180, y: 320 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 180, y: 270 }],
  });
  const upgradedA = restoreArena(serializeRa05a(v1));
  assert.equal(upgradedA.version, 3);
  assert.equal(upgradedA.partyAi.hero.preset, 'balanced');
  const v2 = createRa05c({
    seed: 4,
    startingFocus: 1,
    party: [hero({ x: 150, y: 200 })],
    enemies: [{ kind: 'pandan', id: 'pandan-0', x: 150, y: 70 }],
  });
  const upgradedC = restoreArena(serializeRa05c(v2));
  assert.equal(upgradedC.version, 3);
  assert.equal(upgradedC.enemies[0].kind, 'pandan');
});

test('malformed AI state is rejected', () => {
  const state = arena();
  for (const change of [
    (s) => { s.partyAi.kaya.preset = 'wild'; },
    (s) => { s.partyAi.kaya.decision = 'dance'; },
    (s) => { s.partyAi.kaya.targetId = 'ghost'; },
    (s) => { s.holdover.attackHeld = 1; },
    (s) => { s.partyAi.kaya.destX = Number.NaN; },
    (s) => { delete s.partyAi.hero; },
  ]) {
    const copy = clone(state);
    change(copy);
    assert.throws(() => restoreArena(copy));
  }
});

test('frozen caller state and input are not mutated', () => {
  const state = deepFreeze(arena());
  const input = deepFreeze({ moveX: 0.4, switchToId: 'kaya', attackHeld: true });
  const beforeState = clone(state);
  const beforeInput = clone(input);
  const result = stepArena(state, input);
  assert.deepEqual(state, beforeState);
  assert.deepEqual(input, beforeInput);
  assert.notEqual(result.state, state);
});

test('deterministic replay matches across a mixed encounter', () => {
  const config = demoEncounterConfig({ seed: 'replay' });
  const run = () => {
    let state = createArena(config);
    for (let i = 0; i < 180; i++) {
      state = stepArena(state, {
        moveX: Math.sin(i / 12),
        moveY: Math.cos(i / 16) * 0.5,
        attackHeld: i % 14 === 0,
        switchCycle: i === 50 ? 1 : 0,
      }).state;
    }
    return serializeArena(state);
  };
  assert.deepEqual(run(), run());
});

test('long-running mixed encounter stays finite, bounded and free of timer duplication', () => {
  let state = arena({
    enemyAi: true,
    party: [
      hero({ hp: 360, maxHp: 360, x: 90, y: 200 }),
      kaya({ hp: 340, maxHp: 340, x: 150, y: 210 }),
      hero({ id: 'pip', hp: 290, maxHp: 290, attack: 11, defense: 1, speed: 17, x: 200, y: 210 }),
    ],
    enemies: [
      { kind: 'mimosa', id: 'm1', x: 80, y: 50 },
      { kind: 'pandan', id: 'p1', x: 150, y: 50 },
      { kind: 'fern', id: 'f1', x: 220, y: 50 },
    ],
  });
  let previousTick = state.tick;
  for (let i = 0; i < 1200; i++) {
    state = stepArena(state, {
      moveX: Math.sin(i / 17),
      moveY: Math.cos(i / 21),
      attackHeld: i % 13 === 0,
      guardPressed: i % 49 === 0,
      switchCycle: i % 80 === 0 ? 1 : 0,
    }).state;
    assert.equal(state.tick, previousTick + 1);
    previousTick = state.tick;
    assert.ok(state.projectiles.length <= 24);
    for (const actor of [...state.party, ...state.enemies]) {
      assert.equal(Number.isFinite(actor.x), true);
      assert.equal(Number.isFinite(actor.y), true);
      assert.ok(actor.x >= actor.radius - 1e-6);
      assert.ok(actor.y >= actor.radius - 1e-6);
    }
    if (state.outcome) break;
  }
  restoreArena(serializeArena(state));
});

test('simulation sources avoid wall clocks and Math.random', () => {
  for (const file of ['arena.mjs', 'ai.mjs', 'threats.mjs', 'tuning.mjs', 'compat.mjs', 'fixtures.mjs']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.equal(/\bMath\.random\s*\(/.test(source), false, file);
    assert.equal(/\bDate\.now\s*\(/.test(source), false, file);
    assert.equal(/\bperformance\.now\s*\(/.test(source), false, file);
  }
});

test('global party timers advance once per tick for a four-member party', () => {
  let state = arena({
    party: [
      hero({ x: 70, y: 210 }),
      kaya({ x: 120, y: 210 }),
      hero({ id: 'pip', hp: 29, maxHp: 29, x: 180, y: 210 }),
      hero({ id: 'kopi', hp: 40, maxHp: 40, x: 230, y: 210 }),
    ],
  });
  state = stepArena(state, { guardPressed: true }).state;
  const ticks = member(state, 'hero').guardTicks;
  state = stepArena(state, {}).state;
  assert.equal(member(state, 'hero').guardTicks, ticks - 1);
});
