import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ENEMIES } from '../ra-03d/enemies.mjs';
import {
  createArena as createRa05a,
  restoreArena as restoreRa05a,
  stepArena as stepRa05a,
} from '../ra-05a/arena.mjs';
import {
  collectTelegraphs,
  createArena,
  pauseArena,
  restoreArena,
  resumeArena,
  serializeArena,
  stepArena,
} from './arena.mjs';
import {
  circleHitsSector,
  circleHitsStrike,
  circleHitsTarget,
  fanDirections,
  sweptCircleHitsMovingCircle,
  telegraphHitsTarget,
} from './geometry.mjs';
import { PROVISIONAL_VARIETY_TUNING } from './tuning.mjs';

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
    x: 150,
    y: 200,
    ...overrides,
  };
}

function arena(overrides = {}) {
  return createArena({
    seed: 17,
    startingFocus: 1,
    enemyAi: true,
    tuning: { arenaWidth: 300, arenaHeight: 260, walkSpeed: 96.6, runSpeed: 179.4 },
    party: [hero()],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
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

function waitFor(state, predicate, limit = 240, input = {}) {
  let current = state;
  const events = [];
  for (let i = 0; i < limit; i++) {
    if (predicate(current)) return { state: current, events, ticks: i };
    const result = stepArena(current, typeof input === 'function' ? input(current, i) : input);
    current = result.state;
    events.push(...result.events);
  }
  return { state: current, events, ticks: limit };
}

function playerOf(state) {
  return state.party.find((member) => member.id === state.playerId);
}

test('imports established enemy definitions without redefining base stats', () => {
  for (const kind of ['mimosa', 'pandan', 'pitcher', 'fern']) {
    const state = arena({ enemies: [{ kind, x: 150, y: 70 }] });
    const enemy = state.enemies[0];
    assert.equal(enemy.name, ENEMIES[kind].name);
    assert.equal(enemy.maxHp, ENEMIES[kind].maxHp);
    assert.equal(enemy.attack, ENEMIES[kind].atk);
    assert.equal(enemy.defense, ENEMIES[kind].def);
    assert.equal(enemy.speed, ENEMIES[kind].speed);
    assert.equal(enemy.move, ENEMIES[kind].move);
  }
});

test('RA-05A createArena still rejects non-Mimosa kinds', () => {
  assert.throws(() => createRa05a({
    seed: 1,
    startingFocus: 1,
    party: [hero()],
    enemies: [{ kind: 'pandan' }],
  }), /Mimosa/);
});

test('existing Mimosa behaviour matches RA-05A for a single encounter', () => {
  const config = {
    seed: 5,
    startingFocus: 1,
    party: [{ id: 'hero', species: 'cat', attack: 10, defense: 2, speed: 14, maxHp: 36, x: 180, y: 320 }],
    enemies: [{ kind: 'mimosa', x: 180, y: 270 }],
  };
  let baseline = createRa05a(config);
  let variety = createArena(config);
  for (let i = 0; i < 240; i++) {
    const input = { guardPressed: i === 40, attackPressed: i === 130 };
    baseline = stepRa05a(baseline, input).state;
    variety = stepArena(variety, input).state;
    assert.equal(variety.party[0].hp, baseline.party[0].hp);
    assert.equal(variety.party[0].x, baseline.party[0].x);
    assert.equal(variety.party[0].y, baseline.party[0].y);
    assert.equal(variety.enemies[0].hp, baseline.enemies[0].hp);
    assert.equal(variety.enemies[0].ai, baseline.enemies[0].ai);
    assert.equal(variety.enemies[0].x, baseline.enemies[0].x);
    assert.equal(variety.enemies[0].y, baseline.enemies[0].y);
  }
});

test('Mimosa telegraph keeps RA-05B fields', () => {
  let state = arena({
    party: [hero({ x: 150, y: 120 })],
    enemies: [{ kind: 'mimosa', id: 'mimosa-0', x: 150, y: 70 }],
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      enemyIdleTicks: 0,
      enemyTelegraphTicks: 12,
      enemyAttackRange: 90,
    },
  });
  const waited = waitFor(state, (current) => current.enemies[0].telegraph);
  const telegraph = waited.state.enemies[0].telegraph;
  assert.equal(telegraph.move, 'Thorn');
  assert.equal(typeof telegraph.targetX, 'number');
  assert.equal(typeof telegraph.targetY, 'number');
  assert.equal(typeof telegraph.radius, 'number');
  assert.equal(typeof telegraph.remainingTicks, 'number');
  assert.equal(typeof telegraph.totalTicks, 'number');
  assert.equal(telegraph.shape, 'circle');
  const room = readFileSync(new URL('../ra-05b/room.mjs', import.meta.url), 'utf8');
  assert.match(room, /from '\.\.\/ra-05a\/arena\.mjs'/);
  assert.match(room, /t\.targetX/);
  assert.match(room, /t\.radius/);
});

test('each new enemy follows idle, approach, telegraph, attack, recover', () => {
  for (const kind of ['pandan', 'pitcher', 'fern']) {
    let state = arena({
      party: [hero({ x: 150, y: 150 })],
      enemies: [{ kind, id: `${kind}-0`, x: 150, y: 80 }],
      enemyTuning: { enemyIdleTicks: 2, attackStaggerTicks: 0 },
    });
    const seen = new Set([state.enemies[0].ai]);
    for (let i = 0; i < 220; i++) {
      state = stepArena(state, {}).state;
      seen.add(state.enemies[0].ai);
      if (state.enemies[0].ai === 'recover') break;
    }
    assert.deepEqual([...seen], ['idle', 'approach', 'telegraph', 'attack', 'recover'], kind);
  }
});

test('Pandan locks facing and the player can dodge sideways or behind it', () => {
  let state = arena({
    party: [hero({ x: 150, y: 130 })],
    enemies: [{ kind: 'pandan', id: 'pandan-0', x: 150, y: 80 }],
    enemyTuning: { enemyIdleTicks: 0, pandanTelegraphTicks: 28, attackStaggerTicks: 0 },
  });
  const started = waitFor(state, (current) => current.enemies[0].ai === 'telegraph');
  const facingX = started.state.enemies[0].telegraph.dirX;
  const facingY = started.state.enemies[0].telegraph.dirY;
  const hp = playerOf(started.state).hp;
  state = started.state;
  for (let i = 0; i < 40; i++) {
    const enemy = state.enemies[0];
    const input = enemy.ai === 'telegraph' || enemy.ai === 'attack'
      ? { moveX: 1, run: true }
      : {};
    const next = stepArena(state, input).state;
    if (next.enemies[0].telegraph) {
      assert.equal(next.enemies[0].telegraph.dirX, facingX);
      assert.equal(next.enemies[0].telegraph.dirY, facingY);
    }
    state = next;
    if (state.enemies[0].ai === 'recover') break;
  }
  assert.equal(playerOf(state).hp, hp);

  const behind = {
    shape: 'sector',
    originX: 150,
    originY: 80,
    dirX: 0,
    dirY: 1,
    range: 52,
    halfAngle: 0.61,
  };
  assert.equal(telegraphHitsTarget(behind, { x: 150, y: 48, radius: 12 }), false);
});

test('Pandan sector hits a target in front and misses a target behind', () => {
  const origin = { x: 150, y: 80 };
  const front = { x: 150, y: 120, radius: 12 };
  const behind = { x: 150, y: 40, radius: 12 };
  const side = { x: 200, y: 80, radius: 12 };
  assert.equal(circleHitsSector(front, origin.x, origin.y, 0, 1, 52, 0.61), true);
  assert.equal(circleHitsSector(behind, origin.x, origin.y, 0, 1, 52, 0.61), false);
  assert.equal(circleHitsSector(side, origin.x, origin.y, 0, 1, 52, 0.61), false);
});

test('Pitcher strike geometry matches the locked direction', () => {
  const target = { x: 150, y: 150, radius: 12 };
  assert.equal(circleHitsStrike(target, 150, 80, 0, 1, 92, 20), true);
  assert.equal(circleHitsStrike({ x: 190, y: 150, radius: 12 }, 150, 80, 0, 1, 92, 20), false);
});

test('Pitcher heals ceil(actual damage / 2) and respects maximum HP', () => {
  let state = arena({
    party: [hero({ x: 150, y: 150, defense: 2, hp: 36 })],
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 80, hp: 20, maxHp: 25 }],
    enemyTuning: { enemyIdleTicks: 0, pitcherTelegraphTicks: 4, attackStaggerTicks: 0 },
  });
  const result = waitFor(state, (current) => current.enemies[0].ai === 'recover', 180);
  const damage = result.events.find((event) => event.type === 'damage' && event.actorId === 'pitcher-0');
  const heal = result.events.find((event) => event.type === 'heal' && event.actorId === 'pitcher-0');
  assert.ok(damage);
  assert.ok(heal);
  assert.equal(heal.amount, Math.min(5, Math.ceil(damage.amount / 2)));
  assert.equal(result.state.enemies[0].hp, 20 + heal.amount);

  let capped = arena({
    party: [hero({ x: 150, y: 150 })],
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 80, hp: 25, maxHp: 25 }],
    enemyTuning: { enemyIdleTicks: 0, pitcherTelegraphTicks: 4, attackStaggerTicks: 0 },
  });
  const cappedResult = waitFor(capped, (current) => current.enemies[0].ai === 'recover', 180);
  const cappedHeal = cappedResult.events.find((event) => event.type === 'heal');
  assert.ok(cappedHeal);
  assert.equal(cappedHeal.amount, 0);
  assert.equal(cappedResult.state.enemies[0].hp, 25);
});

test('Pitcher does not heal on a miss or prevented damage', () => {
  let miss = arena({
    party: [hero({ x: 150, y: 150 })],
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 80, hp: 18 }],
    enemyTuning: { enemyIdleTicks: 0, pitcherTelegraphTicks: 20, attackStaggerTicks: 0 },
  });
  miss = waitFor(miss, (current) => current.enemies[0].ai === 'telegraph').state;
  const missed = stepN(miss, 36, { moveX: 1, run: true });
  assert.equal(missed.events.some((event) => event.type === 'heal'), false);
  assert.equal(missed.state.enemies[0].hp, 18);

  let guarded = arena({
    party: [hero({ x: 150, y: 150 })],
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 80, hp: 18 }],
    enemyTuning: { enemyIdleTicks: 0, pitcherTelegraphTicks: 6, pitcherActiveTicks: 4, attackStaggerTicks: 0 },
  });
  guarded = waitFor(guarded, (current) => current.enemies[0].ai === 'telegraph').state;
  guarded = stepArena(guarded, { guardPressed: true }).state;
  const guardedResult = waitFor(guarded, (current) => current.enemies[0].hp !== 18 || current.enemies[0].ai === 'recover', 40);
  const damage = guardedResult.events.find((event) => event.type === 'damage' && event.targetId === 'hero');
  if (damage) {
    assert.equal(damage.guarded, true);
    const heal = guardedResult.events.find((event) => event.type === 'heal');
    assert.ok(heal);
    assert.equal(heal.amount, Math.ceil(damage.amount / 2));
  }

  let invuln = arena({
    party: [hero({ x: 150, y: 150 })],
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 80, hp: 18 }],
    enemyTuning: { enemyIdleTicks: 0, pitcherTelegraphTicks: 4, attackStaggerTicks: 0 },
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      invulnerabilityTicks: 40,
    },
  });
  invuln = waitFor(invuln, (current) => current.party[0].invulnTicks > 0 || current.enemies[0].ai === 'recover', 180).state;
  if (playerOf(invuln).invulnTicks > 0) {
    invuln.enemies[0].ai = 'attack';
    invuln.enemies[0].attackTicks = 3;
    invuln.enemies[0].telegraph = {
      actorId: 'pitcher-0',
      attackId: 'atk-test',
      attackName: 'Drain',
      move: 'Drain',
      shape: 'strike',
      originX: 150,
      originY: 80,
      targetX: 150,
      targetY: 150,
      targetId: 'hero',
      dirX: 0,
      dirY: 1,
      range: 92,
      width: 20,
      radius: 10,
      remainingTicks: 0,
      totalTicks: 4,
    };
    invuln.enemies[0].swingHits = [];
    const hp = invuln.enemies[0].hp;
    const prevented = stepArena(invuln, {});
    assert.equal(prevented.events.some((event) => event.type === 'heal'), false);
    assert.equal(prevented.state.enemies[0].hp, hp);
  }
});

test('Pitcher cannot resurrect after defeat', () => {
  let state = arena({
    party: [hero({ x: 150, y: 150, attack: 30 })],
    enemies: [{ kind: 'pitcher', id: 'pitcher-0', x: 150, y: 118, hp: 1 }],
    enemyTuning: { enemyIdleTicks: 0, pitcherTelegraphTicks: 3, attackStaggerTicks: 0 },
  });
  state = waitFor(state, (current) => current.enemies[0].ai === 'attack').state;
  const killed = stepN(state, 6, { attackPressed: true, aimY: -1 });
  assert.equal(killed.state.enemies[0].hp, 0);
  assert.equal(killed.events.some((event) => event.type === 'heal' && event.actorId === 'pitcher-0' && killed.state.enemies[0].hp > 0), false);
});

test('Nest fern releases a three-spore fan with dodgeable gaps', () => {
  const rays = fanDirections(0, 1, 3, PROVISIONAL_VARIETY_TUNING.fernProjectileSpread);
  assert.equal(rays.length, 3);
  assert.ok(Math.abs(rays[1].offset) < 1e-12);
  assert.ok(rays[2].offset - rays[0].offset > 1);

  let state = arena({
    party: [hero({ x: 150, y: 190 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: { enemyIdleTicks: 0, fernTelegraphTicks: 6, attackStaggerTicks: 0 },
  });
  const fired = waitFor(state, (current) => current.projectiles.length === 3, 240);
  assert.equal(fired.state.projectiles.length, 3);
  const ids = fired.state.projectiles.map((projectile) => projectile.id);
  assert.equal(new Set(ids).size, 3);
  const first = fired.state.projectiles[0];
  const later = stepArena(fired.state, {}).state;
  const moved = later.projectiles.find((projectile) => projectile.id === first.id);
  if (moved) {
    assert.notEqual(moved.x, first.x);
    assert.equal(moved.vx, first.vx);
    assert.equal(moved.vy, first.vy);
  }
});

test('standing in a spore lane takes damage and a gap dodge avoids it', () => {
  let hitState = arena({
    party: [hero({ x: 150, y: 190 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: { enemyIdleTicks: 0, fernTelegraphTicks: 4, attackStaggerTicks: 0 },
  });
  const hit = waitFor(hitState, (current) => current.party[0].hp < 36, 260);
  assert.ok(playerOf(hit.state).hp < 36);

  let dodge = arena({
    party: [hero({ x: 150, y: 190 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: { enemyIdleTicks: 0, fernTelegraphTicks: 18, attackStaggerTicks: 0 },
  });
  dodge = waitFor(dodge, (current) => current.enemies[0].ai === 'telegraph').state;
  const hp = playerOf(dodge).hp;
  const escaped = stepN(dodge, 50, { moveX: 1, run: true });
  assert.equal(playerOf(escaped.state).hp, hp);
});

test('projectiles expire, leave the arena, and never home', () => {
  let state = arena({
    party: [hero({ x: 40, y: 220 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: {
      enemyIdleTicks: 0,
      fernTelegraphTicks: 3,
      fernProjectileLifetimeTicks: 8,
      attackStaggerTicks: 0,
    },
  });
  const fired = waitFor(state, (current) => current.projectiles.length > 0, 240);
  const velocities = fired.state.projectiles.map((projectile) => ({ id: projectile.id, vx: projectile.vx, vy: projectile.vy }));
  const expired = stepN(fired.state, 12, { moveX: 1, run: true });
  assert.equal(expired.events.some((event) => event.type === 'projectile-expire'), true);
  for (const snapshot of velocities) {
    const live = expired.state.projectiles.find((projectile) => projectile.id === snapshot.id);
    if (live) {
      assert.equal(live.vx, snapshot.vx);
      assert.equal(live.vy, snapshot.vy);
    }
  }
});

test('fast projectiles cannot tunnel through a moving target', () => {
  assert.equal(
    sweptCircleHitsMovingCircle(0, 0, 40, 0, 4, 20, -10, 20, 10, 6),
    true,
  );
  assert.equal(
    sweptCircleHitsMovingCircle(0, 0, 40, 0, 3, 80, 0, 80, 0, 6),
    false,
  );

  let state = arena({
    party: [hero({ x: 150, y: 160 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: {
      enemyIdleTicks: 0,
      fernTelegraphTicks: 3,
      fernProjectileSpeed: 900,
      fernProjectileLifetimeTicks: 20,
      attackStaggerTicks: 0,
    },
  });
  const result = waitFor(state, (current) => current.party[0].hp < 36, 240);
  assert.ok(playerOf(result.state).hp < 36);
});

test('a projectile damages a target at most once', () => {
  let state = arena({
    party: [hero({ x: 150, y: 150, hp: 36 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: {
      enemyIdleTicks: 0,
      fernTelegraphTicks: 3,
      fernProjectileSpeed: 40,
      fernProjectileRadius: 10,
      attackStaggerTicks: 0,
    },
    tuning: { arenaWidth: 300, arenaHeight: 260, invulnerabilityTicks: 0 },
  });
  const result = waitFor(state, (current) => current.projectiles.length === 0 && current.tick > 20, 300);
  const hits = result.events.filter((event) => event.type === 'projectile-hit' && event.targetId === 'hero');
  const byProjectile = new Map();
  for (const hit of hits) {
    byProjectile.set(hit.projectileId, (byProjectile.get(hit.projectileId) ?? 0) + 1);
  }
  for (const count of byProjectile.values()) assert.equal(count, 1);
});

test('projectiles continue after the source dies and cannot change a terminal battle', () => {
  let state = arena({
    party: [hero({ x: 150, y: 118, attack: 30 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 78, hp: 1 }],
    enemyTuning: {
      enemyIdleTicks: 0,
      fernTelegraphTicks: 3,
      fernMinFireDistance: 20,
      fernPreferredDistance: 40,
      fernAttackRange: 80,
      attackStaggerTicks: 0,
    },
  });
  state = waitFor(state, (current) => current.projectiles.length > 0, 240).state;
  assert.ok(state.projectiles.length > 0);
  const flyingIds = state.projectiles.map((shot) => shot.id);
  state = stepN(state, 6, { attackPressed: true, aimY: -1 }).state;
  assert.equal(state.enemies[0].hp, 0);
  if (state.outcome === null) {
    assert.ok(state.projectiles.some((shot) => flyingIds.includes(shot.id)) || state.party[0].hp < 36);
    state = waitFor(state, (current) => current.outcome !== null, 80).state;
  }
  assert.ok(state.outcome === 'victory' || state.outcome === 'defeat' || state.outcome === 'simultaneous');
  const frozen = stepArena(state, { moveX: 1, attackHeld: true });
  assert.equal(frozen.state.tick, state.tick);
  assert.deepEqual(frozen.events, []);
  assert.equal(frozen.state.projectiles.length, 0);
  assert.equal(frozen.state.party[0].hp, state.party[0].hp);
});

test('guard mitigates Pandan, Pitcher and spore damage without healing', () => {
  for (const kind of ['pandan', 'pitcher', 'fern']) {
    let state = arena({
      party: [hero({ x: 150, y: kind === 'fern' ? 190 : 130 })],
      enemies: [{ kind, id: `${kind}-0`, x: 150, y: 78 }],
      enemyTuning: {
        enemyIdleTicks: 0,
        pandanTelegraphTicks: 8,
        pitcherTelegraphTicks: 8,
        fernTelegraphTicks: 8,
        attackStaggerTicks: 0,
      },
    });
    if (kind === 'fern') {
      state = waitFor(
        state,
        (current) => current.projectiles.some((shot) => Math.hypot(shot.x - 150, shot.y - 190) < 36),
        160,
      ).state;
    } else {
      state = waitFor(state, (current) => current.enemies[0].ai === 'telegraph').state;
    }
    state = stepArena(state, { guardPressed: true }).state;
    const before = playerOf(state).hp;
    const result = waitFor(state, (current) => current.party[0].hp < before, 80);
    const damage = result.events.find((event) => event.type === 'damage' && event.targetId === 'hero');
    assert.ok(damage, kind);
    assert.equal(damage.guarded, true, kind);
    assert.ok(damage.amount < 10);
    assert.equal(playerOf(result.state).hp, before - damage.amount);
  }
});

test('mixed and four-enemy encounters keep independent identities and timers', () => {
  const state = arena({
    enemies: [
      { kind: 'mimosa', id: 'm1', x: 60, y: 50 },
      { kind: 'pandan', id: 'p1', x: 120, y: 50 },
      { kind: 'pitcher', id: 'c1', x: 180, y: 50 },
      { kind: 'fern', id: 'f1', x: 240, y: 50 },
    ],
  });
  assert.deepEqual(state.enemies.map((enemy) => enemy.id), ['m1', 'p1', 'c1', 'f1']);
  assert.deepEqual(state.enemies.map((enemy) => enemy.aiTicks), [18, 32, 46, 60]);
  const stepped = stepN(state, 20, {});
  const idleLeft = stepped.state.enemies.map((enemy) => enemy.aiTicks);
  assert.notDeepEqual(idleLeft, [0, 0, 0, 0]);
  assert.equal(new Set(stepped.state.enemies.map((enemy) => enemy.id)).size, 4);
});

test('opening stagger prevents every enemy attacking on the first combat ticks', () => {
  let state = arena({
    party: [hero({ x: 150, y: 120 })],
    enemies: [
      { kind: 'pandan', id: 'a', x: 90, y: 60 },
      { kind: 'pandan', id: 'b', x: 210, y: 60 },
    ],
  });
  const early = stepN(state, 18, {});
  const attacks = early.events.filter((event) => event.type === 'attack-start' && event.actorId !== 'hero');
  assert.equal(attacks.length, 0);
});

test('target selection is nearest living party member then stable id', () => {
  const state = arena({
    startingFocus: { hero: 1, ally: 1 },
    party: [
      hero({ id: 'hero', x: 80, y: 180 }),
      hero({ id: 'ally', x: 220, y: 180 }),
    ],
    enemies: [{ kind: 'pandan', id: 'pandan-0', x: 210, y: 80 }],
    enemyTuning: { enemyIdleTicks: 0, attackStaggerTicks: 0 },
  });
  const started = waitFor(state, (current) => current.enemies[0].telegraph);
  assert.equal(started.state.enemies[0].telegraph.targetId, 'ally');
});

test('enemies separate physically and never damage each other', () => {
  let state = arena({
    enemyAi: false,
    enemies: [
      { kind: 'pandan', id: 'a', x: 150, y: 80 },
      { kind: 'pitcher', id: 'b', x: 150, y: 80 },
    ],
  });
  state = stepArena(state, {}).state;
  const dist = Math.hypot(state.enemies[0].x - state.enemies[1].x, state.enemies[0].y - state.enemies[1].y);
  assert.ok(dist + 1e-9 >= state.enemies[0].radius + state.enemies[1].radius);
  const live = arena({
    enemies: [
      { kind: 'fern', id: 'fern-0', x: 150, y: 70 },
      { kind: 'mimosa', id: 'mimosa-0', x: 150, y: 110 },
    ],
    enemyTuning: { enemyIdleTicks: 0, fernTelegraphTicks: 3, attackStaggerTicks: 0 },
  });
  const result = stepN(live, 200, {});
  assert.equal(result.events.some((event) => event.type === 'damage' && ['fern-0', 'mimosa-0'].includes(event.targetId)), false);
});

test('simultaneous damage can defeat the party and an enemy together', () => {
  let state = arena({
    party: [hero({ hp: 1, attack: 30, x: 150, y: 120 })],
    enemies: [{ kind: 'pandan', id: 'pandan-0', x: 150, y: 78, hp: 1 }],
    enemyTuning: { enemyIdleTicks: 0, pandanTelegraphTicks: 2, pandanActiveTicks: 6, attackStaggerTicks: 0 },
    tuning: { arenaWidth: 300, arenaHeight: 260, meleeReach: 40 },
  });
  let sawTelegraph = false;
  for (let i = 0; i < 40; i++) {
    const input = sawTelegraph && state.enemies[0].ai === 'attack' ? { attackPressed: true, aimY: -1 } : {};
    const step = stepArena(state, input);
    state = step.state;
    if (step.events.some((event) => event.type === 'telegraph-start')) sawTelegraph = true;
    if (state.outcome) {
      assert.equal(state.outcome, 'simultaneous');
      return;
    }
  }
  assert.fail('expected simultaneous defeat');
});

test('pause holds telegraphs and projectiles, resume continues them', () => {
  let state = arena({
    party: [hero({ x: 150, y: 180 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: { enemyIdleTicks: 0, fernTelegraphTicks: 20, attackStaggerTicks: 0 },
  });
  state = waitFor(state, (current) => current.enemies[0].ai === 'telegraph').state;
  const pausedTelegraph = pauseArena(state);
  const held = stepArena(pausedTelegraph, { moveX: 1 });
  assert.equal(held.state.tick, pausedTelegraph.tick);
  assert.equal(held.state.enemies[0].telegraph.remainingTicks, pausedTelegraph.enemies[0].telegraph.remainingTicks);
  state = resumeArena(held.state);
  state = waitFor(state, (current) => current.projectiles.length > 0, 80).state;
  const pausedShot = pauseArena(state);
  const shotHeld = stepArena(pausedShot, {});
  assert.deepEqual(shotHeld.state.projectiles, pausedShot.projectiles);
});

test('restore works in every enemy phase and remains deterministic', () => {
  for (const kind of ['mimosa', 'pandan', 'pitcher', 'fern']) {
    let state = arena({
      party: [hero({ x: 150, y: 160 })],
      enemies: [{ kind, id: `${kind}-0`, x: 150, y: 70 }],
      enemyTuning: { enemyIdleTicks: 1, attackStaggerTicks: 0 },
    });
    const seen = new Set();
    for (let i = 0; i < 260; i++) {
      const restored = restoreArena(JSON.stringify(state));
      assert.deepEqual(serializeArena(restored), serializeArena(state));
      seen.add(state.enemies[0].ai);
      const a = stepArena(state, { moveX: 0.2 });
      const b = stepArena(restored, { moveX: 0.2 });
      assert.deepEqual(serializeArena(a.state), serializeArena(b.state));
      assert.deepEqual(a.events, b.events);
      state = a.state;
      if (seen.has('recover') && (kind !== 'fern' || state.projectiles.length === 0)) break;
    }
    for (const phase of ['idle', 'approach', 'telegraph', 'attack', 'recover']) {
      assert.equal(seen.has(phase), true, `${kind} ${phase}`);
    }
  }
});

test('restore during projectile flight preserves velocities and hit history', () => {
  let state = arena({
    party: [hero({ x: 150, y: 190 })],
    enemies: [{ kind: 'fern', id: 'fern-0', x: 150, y: 70 }],
    enemyTuning: { enemyIdleTicks: 0, fernTelegraphTicks: 3, attackStaggerTicks: 0 },
  });
  state = waitFor(state, (current) => current.projectiles.length > 0, 240).state;
  const restored = restoreArena(serializeArena(state));
  assert.deepEqual(restored.projectiles, state.projectiles);
  assert.equal(restored.nextProjectileId, state.nextProjectileId);
  const a = stepN(state, 10, {});
  const b = stepN(restored, 10, {});
  assert.deepEqual(serializeArena(a.state), serializeArena(b.state));
});

test('valid RA-05A snapshots restore through the compatibility adapter', () => {
  const baseline = createRa05a({
    seed: 5,
    startingFocus: 1,
    party: [{ id: 'hero', species: 'cat', attack: 10, defense: 2, speed: 14, maxHp: 36, x: 180, y: 320 }],
    enemies: [{ kind: 'mimosa', x: 180, y: 270 }],
  });
  const restoredA = restoreRa05a(JSON.parse(JSON.stringify(baseline)));
  assert.equal(restoredA.version, 1);
  const adapted = restoreArena(JSON.parse(JSON.stringify(baseline)));
  assert.equal(adapted.version, 2);
  assert.equal(adapted.enemies[0].kind, 'mimosa');
  assert.deepEqual(adapted.projectiles, []);

  let live = baseline;
  for (let i = 0; i < 80 && !live.enemies[0].telegraph; i++) live = stepRa05a(live, {}).state;
  const mid = restoreArena(JSON.parse(JSON.stringify(live)));
  assert.equal(mid.version, 2);
  assert.equal(mid.enemies[0].telegraph.move, 'Thorn');
  assert.equal(mid.enemies[0].telegraph.shape, 'circle');
  const continued = stepRa05a(live, {}).state;
  const variety = stepArena(mid, {}).state;
  assert.equal(variety.party[0].hp, continued.party[0].hp);
  assert.equal(variety.enemies[0].ai, continued.enemies[0].ai);
});

test('malformed variety state is rejected', () => {
  const state = arena();
  assert.throws(() => createArena({
    seed: 1, startingFocus: 1, party: [hero()], enemies: [{ kind: 'banyan' }],
  }), /Unsupported/);
  assert.throws(() => createArena({
    seed: 1,
    startingFocus: 1,
    party: [hero()],
    enemies: [
      { kind: 'mimosa', id: 'a' },
      { kind: 'mimosa', id: 'b' },
      { kind: 'mimosa', id: 'c' },
      { kind: 'mimosa', id: 'd' },
      { kind: 'mimosa', id: 'e' },
    ],
  }), /1-4/);
  assert.throws(() => restoreArena({ ...state, nextProjectileId: 0 }));
  assert.throws(() => restoreArena({ ...state, projectiles: [{ id: 'proj-1' }] }));
  const broken = clone(state);
  broken.enemies[0].ai = 'telegraph';
  assert.throws(() => restoreArena(broken));
});

test('frozen caller state and input are not mutated', () => {
  const state = deepFreeze(arena({ enemyAi: true }));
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
});

test('telegraph records are recoverable from committed state', () => {
  let state = arena({
    party: [hero({ x: 150, y: 140 })],
    enemies: [{ kind: 'pandan', id: 'pandan-0', x: 150, y: 80 }],
    enemyTuning: { enemyIdleTicks: 0, attackStaggerTicks: 0 },
  });
  state = waitFor(state, (current) => current.enemies[0].telegraph).state;
  const records = collectTelegraphs(state);
  assert.equal(records.length, 1);
  assert.equal(records[0].shape, 'sector');
  assert.equal(records[0].actorId, 'pandan-0');
  assert.equal(typeof records[0].halfAngle, 'number');
  const snapshot = serializeArena(state);
  assert.deepEqual(collectTelegraphs(snapshot), records);
});

test('circle telegraph hit test matches Mimosa radius rule', () => {
  const target = { x: 10, y: 0, radius: 12 };
  assert.equal(circleHitsTarget(0, 0, 34, target), true);
  assert.equal(telegraphHitsTarget({
    shape: 'circle', targetX: 0, targetY: 0, radius: 34,
  }, { x: 50, y: 0, radius: 12 }), false);
});

test('long-running mixed simulation stays finite and bounded', () => {
  let state = arena({
    party: [hero({ hp: 360, maxHp: 360, x: 150, y: 200 })],
    enemies: [
      { kind: 'mimosa', id: 'm1', x: 70, y: 50 },
      { kind: 'pandan', id: 'p1', x: 120, y: 50 },
      { kind: 'pitcher', id: 'c1', x: 180, y: 50 },
      { kind: 'fern', id: 'f1', x: 230, y: 50 },
    ],
  });
  for (let i = 0; i < 1800; i++) {
    const input = {
      moveX: Math.sin(i / 17),
      moveY: Math.cos(i / 23),
      attackHeld: i % 11 === 0,
      guardPressed: i % 47 === 0,
      run: i % 5 === 0,
    };
    state = stepArena(state, input).state;
    assert.ok(state.projectiles.length <= 24);
    for (const actor of [...state.party, ...state.enemies]) {
      assert.equal(Number.isFinite(actor.x), true);
      assert.equal(Number.isFinite(actor.y), true);
      assert.equal(Number.isFinite(actor.hp), true);
    }
    for (const projectile of state.projectiles) {
      assert.equal(Number.isFinite(projectile.x), true);
      assert.equal(Number.isFinite(projectile.y), true);
      assert.equal(Number.isFinite(projectile.vx), true);
      assert.equal(Number.isFinite(projectile.vy), true);
    }
    if (state.outcome) break;
  }
  restoreArena(serializeArena(state));
});

test('simulation sources avoid wall clocks and Math.random', () => {
  for (const file of ['arena.mjs', 'enemies.mjs', 'projectiles.mjs', 'geometry.mjs', 'telegraph.mjs', 'tuning.mjs', 'compat.mjs']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.equal(/\bMath\.random\s*\(/.test(source), false, file);
    assert.equal(/\bDate\.now\s*\(/.test(source), false, file);
    assert.equal(/\bperformance\.now\s*\(/.test(source), false, file);
  }
});

test('practice-arena movement overrides stay local to the encounter', () => {
  const state = arena();
  assert.equal(state.tuning.walkSpeed, 96.6);
  assert.equal(state.tuning.runSpeed, 179.4);
  assert.equal(state.tuning.arenaWidth, 300);
  assert.equal(state.tuning.arenaHeight, 260);
});
