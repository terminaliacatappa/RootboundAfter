import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextFocus } from '../ra-02/focus.mjs';
import { ENEMIES } from '../ra-03d/enemies.mjs';
import {
  accumulateTicks,
  createArena,
  pauseArena,
  restoreArena,
  resumeArena,
  serializeArena,
  stepArena,
  TICK_DT,
  TICK_HZ,
} from './arena.mjs';
import { locomotionSpeed, PROVISIONAL_TUNING, rawHit } from './tuning.mjs';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

const clone = (value) => structuredClone(value);

function hero(overrides = {}) {
  return {
    id: 'hero',
    name: 'Freddie',
    species: 'cat',
    hp: 36,
    maxHp: 36,
    attack: 10,
    defense: 2,
    speed: 14,
    x: 180,
    y: 400,
    ...overrides,
  };
}

function mimosa(overrides = {}) {
  return { kind: 'mimosa', id: 'mimosa-0', x: 180, y: 360, ...overrides };
}

function arena(overrides = {}) {
  return createArena({
    seed: 17,
    startingFocus: 1,
    enemyAi: false,
    party: [hero()],
    enemies: [mimosa()],
    ...overrides,
  });
}

function stepN(state, n, input = {}) {
  let current = state;
  const events = [];
  for (let i = 0; i < n; i++) {
    const result = stepArena(current, input);
    current = result.state;
    events.push(...result.events);
  }
  return { state: current, events };
}

function playerOf(state) {
  return state.party.find((member) => member.id === state.playerId);
}

test('fixed 60 Hz tick constants', () => {
  assert.equal(TICK_HZ, 60);
  assert.equal(TICK_DT, 1 / 60);
});

test('createArena reuses Mimosa identity and base stats', () => {
  const state = arena();
  const enemy = state.enemies[0];
  assert.equal(enemy.name, ENEMIES.mimosa.name);
  assert.equal(enemy.maxHp, ENEMIES.mimosa.maxHp);
  assert.equal(enemy.attack, ENEMIES.mimosa.atk);
  assert.equal(enemy.defense, ENEMIES.mimosa.def);
  assert.equal(enemy.speed, ENEMIES.mimosa.speed);
  assert.equal(enemy.move, 'Thorn');
  assert.equal(playerOf(state).focus, 1);
});

test('starting Focus is required and never invented', () => {
  assert.throws(() => createArena({
    seed: 1,
    party: [hero()],
    enemies: [mimosa()],
  }), /Focus/);
});

test('identical seed and inputs produce identical simulations', () => {
  const inputs = [];
  for (let i = 0; i < 90; i++) {
    inputs.push({
      moveX: i < 30 ? 1 : 0,
      moveY: i < 30 ? -0.4 : 0,
      attackHeld: i >= 40,
      guardPressed: i === 70,
    });
  }
  const run = () => {
    let state = arena({ enemyAi: true, seed: 99 });
    const trail = [];
    for (const input of inputs) {
      const result = stepArena(state, input);
      state = result.state;
      trail.push(serializeArena(state), result.events);
    }
    return trail;
  };
  assert.deepEqual(run(), run());
});

test('different frame rates feeding identical ticks stay in lockstep', () => {
  const make = () => arena({
    enemyAi: true,
    party: [hero({ y: 420 })],
    enemies: [mimosa({ y: 200 })],
  });
  const inputForTick = (tick) => ({
    moveY: tick < 40 ? -1 : 0,
    moveX: tick >= 40 && tick < 70 ? 0.5 : 0,
    attackHeld: tick >= 80,
  });

  const simulate = (fps, frames) => {
    let state = make();
    let acc = 0;
    let tick = 0;
    for (let frame = 0; frame < frames; frame++) {
      const fed = accumulateTicks(acc, 1 / fps);
      acc = fed.accumulator;
      for (let i = 0; i < fed.ticks; i++) {
        state = stepArena(state, inputForTick(tick)).state;
        tick += 1;
      }
    }
    return { state: serializeArena(state), tick };
  };

  const sixty = simulate(60, 120);
  const thirty = simulate(30, 60);
  const oneTwenty = simulate(120, 240);
  assert.equal(sixty.tick, 120);
  assert.deepEqual(thirty, sixty);
  assert.deepEqual(oneTwenty, sixty);
});

test('diagonal movement is normalised', () => {
  const start = arena({
    party: [hero({ x: 180, y: 320 })],
    enemies: [mimosa({ x: 40, y: 40 })],
  });
  const axis = stepArena(start, { moveX: 1, moveY: 0 }).state;
  const diag = stepArena(start, { moveX: 1, moveY: 1 }).state;
  const axisDist = Math.hypot(playerOf(axis).x - 180, playerOf(axis).y - 320);
  const diagDist = Math.hypot(playerOf(diag).x - 180, playerOf(diag).y - 320);
  assert.ok(Math.abs(axisDist - diagDist) < 1e-9);
  assert.ok(Math.abs(playerOf(diag).x - playerOf(diag).y - (180 - 320)) < 1e-9);
});

test('analogue magnitude scales walk speed', () => {
  const start = arena({ enemies: [mimosa({ x: 40, y: 40 })] });
  const half = stepArena(start, { moveX: 0.34, moveY: 0 }).state;
  const expected = locomotionSpeed(0.34, 84, 156) * TICK_DT;
  assert.ok(Math.abs((playerOf(half).x - playerOf(start).x) - expected) < 1e-9);
});

test('arena boundaries keep circular bodies inside', () => {
  let state = arena({
    party: [hero({ x: 20, y: 20 })],
    enemies: [mimosa({ x: 300, y: 600 })],
  });
  state = stepN(state, 30, { moveX: -1, moveY: -1, run: true }).state;
  const player = playerOf(state);
  assert.ok(player.x >= player.radius - 1e-9);
  assert.ok(player.y >= player.radius - 1e-9);
  state = stepN(state, 80, { moveX: 1, moveY: 1, run: true }).state;
  const end = playerOf(state);
  assert.ok(end.x <= state.tuning.arenaWidth - end.radius + 1e-9);
  assert.ok(end.y <= state.tuning.arenaHeight - end.radius + 1e-9);
});

test('walk and run transitions follow hub speeds', () => {
  const start = arena({ enemies: [mimosa({ x: 40, y: 40 })] });
  const walk = stepArena(start, { moveX: 0.68, moveY: 0 }).state;
  const run = stepArena(start, { moveX: 1, moveY: 0 }).state;
  const forced = stepArena(start, { moveX: 0.2, moveY: 0, run: true }).state;
  assert.ok(Math.abs((playerOf(walk).x - 180) - 84 * TICK_DT) < 1e-9);
  assert.ok(Math.abs((playerOf(run).x - 180) - 156 * TICK_DT) < 1e-9);
  assert.ok(Math.abs((playerOf(forced).x - 180) - 156 * TICK_DT) < 1e-9);
});

test('running does not grant invulnerability', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ hp: 36, x: 180, y: 200 })],
    enemies: [mimosa({ x: 180, y: 160 })],
    tuning: { enemyIdleTicks: 0, enemyTelegraphTicks: 4, enemyAttackRange: 80 },
  });
  const before = playerOf(state).hp;
  state = stepN(state, 28, { run: true }).state;
  assert.ok(playerOf(state).hp < before);
});

test('attackPressed starts a single claw swipe', () => {
  const start = arena();
  const first = stepArena(start, { attackPressed: true });
  assert.equal(first.events.filter((event) => event.type === 'attack-start').length, 1);
  const heldPress = stepN(first.state, 40, { attackPressed: true });
  assert.equal(heldPress.events.filter((event) => event.type === 'attack-start').length, 0);
});

test('attackHeld repeats after recovery', () => {
  const result = stepN(arena(), 80, { attackHeld: true });
  const starts = result.events.filter((event) => event.type === 'attack-start' && event.actorId === 'hero');
  assert.ok(starts.length >= 3);
});

test('no attack occurs without input', () => {
  const result = stepN(arena({ enemyAi: true }), 90, {});
  assert.equal(result.events.filter((event) => event.actorId === 'hero' && event.type === 'attack-start').length, 0);
});

test('player can move while attacking', () => {
  const start = arena({ enemies: [mimosa({ x: 40, y: 40 })] });
  const result = stepArena(start, { moveX: 1, attackPressed: true });
  assert.ok(playerOf(result.state).x > playerOf(start).x);
  assert.equal(result.events.some((event) => event.type === 'attack-start'), true);
});

test('attack recovery scales with Speed', () => {
  const slow = stepN(arena({ party: [hero({ speed: 14 })] }), 1, { attackPressed: true }).state;
  const fast = stepN(arena({ party: [hero({ speed: 28 })] }), 1, { attackPressed: true }).state;
  assert.ok(playerOf(fast).recoveryTicks < playerOf(slow).recoveryTicks);

  const countStarts = (speed) => stepN(arena({ party: [hero({ speed })] }), 70, { attackHeld: true })
    .events.filter((event) => event.type === 'attack-start').length;
  assert.ok(countStarts(28) > countStarts(14));
});

test('assisted targeting faces the nearest living enemy in range', () => {
  const state = arena({
    party: [hero({ x: 180, y: 300 })],
    enemies: [
      mimosa({ id: 'mimosa-b', x: 180, y: 274 }),
      mimosa({ id: 'mimosa-a', x: 230, y: 300 }),
    ],
  });
  const result = stepArena(state, { attackPressed: true });
  const player = playerOf(result.state);
  assert.ok(player.facingY < 0);
  const hit = result.events.find((event) => event.type === 'attack-hit');
  assert.equal(hit.targetId, 'mimosa-b');
});

test('assisted targeting tie-breaks by stable id', () => {
  const state = arena({
    party: [hero({ x: 180, y: 300 })],
    enemies: [
      mimosa({ id: 'mimosa-b', x: 160, y: 300 }),
      mimosa({ id: 'mimosa-a', x: 200, y: 300 }),
    ],
  });
  const result = stepArena(state, { attackPressed: true });
  const hits = result.events.filter((event) => event.type === 'attack-hit').map((event) => event.targetId);
  assert.deepEqual(hits, ['mimosa-a']);
  assert.ok(playerOf(result.state).facingX > 0);
});

test('explicit aim overrides assisted facing', () => {
  const state = arena({
    party: [hero({ x: 180, y: 300 })],
    enemies: [mimosa({ x: 180, y: 270 })],
  });
  const result = stepN(state, 6, { attackPressed: true, aimX: 1, aimY: 0 });
  assert.ok(playerOf(result.state).facingX > 0.9);
  assert.equal(result.events.some((event) => event.type === 'attack-hit'), false);
  assert.equal(result.events.some((event) => event.type === 'attack-miss'), true);
});

test('attack range and arc reject distant or rear targets', () => {
  const far = stepArena(arena({
    party: [hero({ x: 40, y: 40 })],
    enemies: [mimosa({ x: 300, y: 500 })],
  }), { attackPressed: true, aimX: 1, aimY: 0 });
  const farDone = stepN(far.state, 5, {});
  assert.equal([...far.events, ...farDone.events].some((event) => event.type === 'attack-miss'), true);

  const rear = stepN(arena({
    party: [hero({ x: 180, y: 300 })],
    enemies: [mimosa({ x: 180, y: 330 })],
  }), 6, { attackPressed: true, aimX: 0, aimY: -1 });
  assert.equal(rear.events.some((event) => event.type === 'attack-hit'), false);
});

test('one swing damages each target at most once', () => {
  const result = stepN(arena(), 6, { attackPressed: true });
  const hits = result.events.filter((event) => event.type === 'attack-hit' && event.actorId === 'hero');
  const damage = result.events.filter((event) => event.type === 'damage' && event.actorId === 'hero');
  assert.equal(hits.length, 1);
  assert.equal(damage.length, 1);
  assert.equal(result.state.enemies[0].hp, ENEMIES.mimosa.maxHp - rawHit(10, 0));
});

test('defeated enemies are not attacked', () => {
  const state = arena({ enemies: [mimosa({ hp: 0 })] });
  const result = stepArena(state, { attackPressed: true });
  assert.equal(result.events.some((event) => event.type === 'attack-hit'), false);
});

test('guard mitigates damage and respects recovery', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 180, y: 200, defense: 2 })],
    enemies: [mimosa({ x: 180, y: 160 })],
    tuning: { enemyIdleTicks: 0, enemyTelegraphTicks: 2, enemyAttackRange: 90 },
  });
  state = stepArena(state, { guardPressed: true }).state;
  assert.equal(playerOf(state).guarding, true);
  const guarded = stepN(state, 24, { guardPressed: true });
  const damage = guarded.events.find((event) => event.type === 'damage' && event.targetId === 'hero');
  assert.ok(damage);
  assert.equal(damage.guarded, true);
  const raw = rawHit(ENEMIES.mimosa.atk, 2);
  assert.equal(damage.amount, Math.min(36, Math.ceil(raw * 0.5)));

  let recovered = guarded.state;
  const starts = [];
  for (let i = 0; i < 8; i++) {
    const step = stepArena(recovered, { guardPressed: true });
    recovered = step.state;
    starts.push(...step.events.filter((event) => event.type === 'guard-start'));
  }
  assert.equal(starts.length, 0);
});

test('held or duplicate guard input does not farm Focus', () => {
  const result = stepN(arena(), 20, { guardPressed: true });
  const changes = result.events.filter((event) => event.type === 'focus-change' && event.actorId === 'hero');
  assert.equal(changes.length, 1);
  assert.equal(playerOf(result.state).focus, nextFocus(1, 'guard'));
});

test('basic attack grants one Focus per swing, not per hit or frame', () => {
  const result = stepN(arena({
    enemies: [
      mimosa({ id: 'mimosa-a', x: 168, y: 372 }),
      mimosa({ id: 'mimosa-b', x: 192, y: 372 }),
    ],
  }), 8, { attackPressed: true });
  const hits = result.events.filter((event) => event.type === 'attack-hit' && event.actorId === 'hero');
  const focus = result.events.filter((event) => event.type === 'focus-change' && event.actorId === 'hero');
  assert.ok(hits.length >= 1);
  assert.equal(focus.length, 1);
  assert.equal(playerOf(result.state).focus, 2);
});

test('Focus is capped at five', () => {
  const result = stepN(arena({ startingFocus: 5 }), 50, { attackHeld: true });
  assert.equal(playerOf(result.state).focus, 5);
  assert.equal(result.events.some((event) => event.type === 'focus-change'), false);
});

test('party members keep independent HP, Focus and ultimate', () => {
  const state = arena({
    startingFocus: { hero: 1, mate: 3 },
    party: [
      hero({ ultimate: 4 }),
      hero({ id: 'mate', species: 'pigeon', x: 80, y: 400, hp: 20, maxHp: 24, ultimate: 9 }),
    ],
  });
  const result = stepN(state, 6, { attackPressed: true });
  const mate = result.state.party.find((member) => member.id === 'mate');
  assert.equal(mate.focus, 3);
  assert.equal(mate.hp, 20);
  assert.equal(mate.ultimate, 9);
  assert.equal(playerOf(result.state).focus, 2);
  assert.equal(playerOf(result.state).ultimate, 4);
});

test('skillPressed spends configured Focus without inventing an effect', () => {
  const start = arena({
    startingFocus: 3,
    party: [hero({ skillCost: 2 })],
  });
  const result = stepArena(start, { skillPressed: true });
  assert.equal(playerOf(result.state).focus, 1);
  assert.equal(result.state.enemies[0].hp, ENEMIES.mimosa.maxHp);
  assert.equal(result.events.some((event) => event.type === 'skill-start'), true);
  const ignored = stepArena(arena({ startingFocus: 3 }), { skillPressed: true });
  assert.equal(playerOf(ignored.state).focus, 3);
});

test('Mimosa follows idle, approach, telegraph, attack, recover', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 180, y: 240 })],
    enemies: [mimosa({ x: 180, y: 180 })],
    tuning: {
      enemyIdleTicks: 2,
      enemyTelegraphTicks: 5,
      enemyAttackActiveTicks: 3,
      enemyRecoverTicks: 4,
      enemyAttackRange: 90,
    },
  });
  const seen = new Set([state.enemies[0].ai]);
  for (let i = 0; i < 40; i++) {
    state = stepArena(state, {}).state;
    seen.add(state.enemies[0].ai);
    if (state.enemies[0].ai === 'recover') break;
  }
  assert.deepEqual([...seen], ['idle', 'approach', 'telegraph', 'attack', 'recover']);
});

test('Thorn telegraph is serializable and dodgeable', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 180, y: 220 })],
    enemies: [mimosa({ x: 180, y: 180 })],
    tuning: { enemyIdleTicks: 0, enemyTelegraphTicks: 24, enemyAttackRange: 90 },
  });
  let telegraph = null;
  for (let i = 0; i < 20; i++) {
    const step = stepArena(state, {});
    state = step.state;
    const event = step.events.find((entry) => entry.type === 'enemy-telegraph');
    if (event) {
      telegraph = event;
      break;
    }
  }
  assert.ok(telegraph);
  assert.equal(state.enemies[0].telegraph.move, 'Thorn');
  const snapshot = serializeArena(state);
  assert.equal(snapshot.enemies[0].telegraph.remainingTicks, state.enemies[0].telegraph.remainingTicks);
  const hp = playerOf(state).hp;
  state = stepN(state, 30, { moveX: 1, run: true }).state;
  assert.equal(playerOf(state).hp, hp);
});

test('standing in the Thorn telegraph takes damage', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 180, y: 220 })],
    enemies: [mimosa({ x: 180, y: 180 })],
    tuning: { enemyIdleTicks: 0, enemyTelegraphTicks: 6, enemyAttackRange: 90 },
  });
  const result = stepN(state, 24, {});
  assert.ok(playerOf(result.state).hp < 36);
  assert.equal(result.events.some((event) => event.type === 'damage' && event.targetId === 'hero'), true);
});

test('knockback and post-hit invulnerability apply', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ x: 180, y: 220 })],
    enemies: [mimosa({ x: 180, y: 180 })],
    tuning: {
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 4,
      enemyAttackRange: 90,
      invulnerabilityTicks: 20,
      knockbackDistance: 18,
    },
  });
  let hit = null;
  for (let i = 0; i < 30; i++) {
    const step = stepArena(state, {});
    state = step.state;
    hit = step.events.find((event) => event.type === 'damage' && event.targetId === 'hero') ?? hit;
    if (hit) {
      assert.equal(step.events.some((event) => event.type === 'knockback' && event.actorId === 'hero'), true);
      break;
    }
  }
  assert.ok(hit);
  const hp = playerOf(state).hp;
  const inv = playerOf(state).invulnTicks;
  assert.ok(inv > 0);
  state = stepN(state, Math.min(8, inv), {}).state;
  assert.equal(playerOf(state).hp, hp);
});

test('HP never drops below zero and victory freezes the arena', () => {
  let state = arena({
    enemies: [mimosa({ hp: 1 })],
  });
  state = stepN(state, 8, { attackPressed: true }).state;
  assert.equal(state.enemies[0].hp, 0);
  assert.equal(state.outcome, 'victory');
  const frozen = stepArena(state, { attackHeld: true, moveX: 1 });
  assert.equal(frozen.state.tick, state.tick);
  assert.deepEqual(frozen.events, []);
  assert.equal(frozen.state.enemies[0].hp, 0);
});

test('party wipe is defeat', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ hp: 1, x: 180, y: 220 })],
    enemies: [mimosa({ x: 180, y: 180 })],
    tuning: { enemyIdleTicks: 0, enemyTelegraphTicks: 3, enemyAttackRange: 90 },
  });
  const result = stepN(state, 30, {});
  assert.equal(playerOf(result.state).hp, 0);
  assert.equal(result.state.outcome, 'defeat');
  assert.equal(result.events.some((event) => event.type === 'defeat'), true);
});

test('simultaneous defeat is explicit', () => {
  let state = arena({
    enemyAi: true,
    party: [hero({ hp: 1, attack: 20, x: 180, y: 220 })],
    enemies: [mimosa({ hp: 1, x: 180, y: 188 })],
    tuning: {
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 2,
      enemyAttackActiveTicks: 6,
      enemyAttackRange: 90,
      meleeReach: 40,
    },
  });
  let sawTelegraph = false;
  for (let i = 0; i < 20; i++) {
    const input = sawTelegraph && state.enemies[0].ai === 'attack'
      ? { attackPressed: true }
      : {};
    const step = stepArena(state, input);
    state = step.state;
    if (step.events.some((event) => event.type === 'enemy-telegraph')) sawTelegraph = true;
    if (state.outcome) {
      assert.equal(state.outcome, 'simultaneous');
      assert.equal(step.events.some((event) => event.type === 'defeat' && event.simultaneous), true);
      assert.equal(playerOf(state).hp, 0);
      assert.equal(state.enemies[0].hp, 0);
      return;
    }
  }
  assert.fail('expected simultaneous defeat');
});

test('pause and resume halt and continue ticks', () => {
  let state = arena();
  state = stepArena(state, { moveX: 1 }).state;
  const paused = pauseArena(state);
  const held = stepArena(paused, { moveX: 1, attackPressed: true });
  assert.equal(held.state.tick, paused.tick);
  assert.equal(playerOf(held.state).x, playerOf(paused).x);
  assert.deepEqual(held.events, []);
  const resumed = resumeArena(held.state);
  const moved = stepArena(resumed, { moveX: 1 });
  assert.equal(moved.state.tick, resumed.tick + 1);
  assert.ok(playerOf(moved.state).x > playerOf(resumed).x);
});

test('serialization restores deterministically', () => {
  let state = arena({ enemyAi: true, seed: 'serapong' });
  state = stepN(state, 25, { moveY: -1, attackHeld: true }).state;
  const snapshot = serializeArena(state);
  const restored = restoreArena(JSON.stringify(snapshot));
  const a = stepN(state, 20, { moveX: 0.5, guardPressed: true });
  const b = stepN(restored, 20, { moveX: 0.5, guardPressed: true });
  assert.deepEqual(serializeArena(a.state), serializeArena(b.state));
  assert.deepEqual(a.events, b.events);
});

test('malformed config, state and input are rejected', () => {
  assert.throws(() => createArena(null), TypeError);
  assert.throws(() => createArena({ seed: 1, startingFocus: 1, party: [], enemies: [mimosa()] }), RangeError);
  assert.throws(() => createArena({
    seed: 1,
    startingFocus: 1,
    party: [hero(), hero({ id: 'b' }), hero({ id: 'c' }), hero({ id: 'd' }), hero({ id: 'e' })],
    enemies: [mimosa()],
  }), RangeError);
  assert.throws(() => createArena({
    seed: 1, startingFocus: 1, party: [hero()], enemies: [{ kind: 'pandan' }],
  }), /Mimosa/);
  const state = arena();
  assert.throws(() => stepArena(state, { moveX: Number.NaN }), TypeError);
  assert.throws(() => stepArena(state, { attackPressed: 1 }), TypeError);
  assert.throws(() => stepArena({ ...state, version: 99 }, {}), RangeError);
  assert.throws(() => restoreArena('{'), TypeError);
});

test('frozen caller state and input are not mutated', () => {
  const state = deepFreeze(arena());
  const input = deepFreeze({
    moveX: 0.5,
    moveY: -0.25,
    aimX: 0,
    aimY: 0,
    attackPressed: true,
    attackHeld: false,
    guardPressed: false,
    skillPressed: false,
  });
  const beforeState = clone(state);
  const beforeInput = clone(input);
  const result = stepArena(state, input);
  assert.deepEqual(state, beforeState);
  assert.deepEqual(input, beforeInput);
  assert.notEqual(result.state, state);
  result.state.party[0].hp = 1;
  assert.equal(state.party[0].hp, 36);
});

test('physical collision is separate from attack reach', () => {
  let state = arena({
    party: [hero({ x: 180, y: 300 })],
    enemies: [mimosa({ x: 180, y: 300 })],
  });
  state = stepArena(state, {}).state;
  const player = playerOf(state);
  const enemy = state.enemies[0];
  const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
  assert.ok(dist + 1e-9 >= player.radius + enemy.radius);
});

test('simulation sources avoid wall clocks and Math.random', () => {
  for (const file of ['arena.mjs', 'rng.mjs', 'tuning.mjs']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.equal(/\bMath\.random\s*\(/.test(source), false, file);
    assert.equal(/\bDate\.now\s*\(/.test(source), false, file);
    assert.equal(/\bperformance\.now\s*\(/.test(source), false, file);
  }
});

test('party size supports up to four without companion AI', () => {
  const state = arena({
    startingFocus: 1,
    party: [
      hero({ id: 'hero', x: 120, y: 400 }),
      hero({ id: 'a', x: 80, y: 520 }),
      hero({ id: 'b', x: 200, y: 520 }),
      hero({ id: 'c', x: 280, y: 520 }),
    ],
  });
  const next = stepN(state, 10, { moveX: 1 }).state;
  assert.equal(next.party[1].x, 80);
  assert.equal(next.party[2].x, 200);
  assert.equal(next.party[3].x, 280);
  assert.ok(playerOf(next).x > 120);
});

test('default provisional tuning keeps hub walk and run speeds', () => {
  assert.equal(PROVISIONAL_TUNING.walkSpeed, 84);
  assert.equal(PROVISIONAL_TUNING.runSpeed, 156);
});
