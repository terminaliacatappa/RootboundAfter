// Rootbound After - RA-05A real-time combat simulation prototype.
// Pure, deterministic, 60 Hz. No renderer, DOM, audio, storage or production
// integration. Never mutates caller-owned state. Seeded randomness only.
// RA-05C exports party-phase helpers so mixed encounters can reuse this
// engine. createArena remains Mimosa-only.

import { nextFocus, FOCUS_MAX } from '../ra-02/focus.mjs';
import { ENEMIES } from '../ra-03d/enemies.mjs';
import { seedToUint32 } from './rng.mjs';
import {
  ARENA_VERSION,
  MAX_PARTY,
  MOVE_EPSILON,
  PROVISIONAL_TUNING,
  TICK_DT,
  TICK_HZ,
  attackRecoveryTicks,
  locomotionSpeed,
  mergeTuning,
  rawHit,
} from './tuning.mjs';

export {
  ARENA_VERSION,
  MAX_PARTY,
  PROVISIONAL_TUNING,
  TICK_DT,
  TICK_HZ,
};

const AIM_EPSILON = 1e-8;
const EMPTY_INPUT = Object.freeze({
  moveX: 0,
  moveY: 0,
  aimX: 0,
  aimY: 0,
  attackPressed: false,
  attackHeld: false,
  guardPressed: false,
  skillPressed: false,
  ultimatePressed: false,
  run: false,
});

const clone = (value) => structuredClone(value);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveCount(value) {
  return isCount(value) && value > 0;
}

function hypot(x, y) {
  return Math.hypot(x, y);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function living(actor) {
  return actor.hp > 0;
}

function byId(actors, id) {
  return actors.find((actor) => actor.id === id) ?? null;
}

function allActors(state) {
  return [...state.party, ...state.enemies];
}

function nearestLiving(from, candidates) {
  let best = null;
  let bestDist = Infinity;
  for (const candidate of candidates) {
    if (!living(candidate)) continue;
    const dist = hypot(candidate.x - from.x, candidate.y - from.y);
    if (
      dist < bestDist - 1e-12
      || (Math.abs(dist - bestDist) <= 1e-12 && (best === null || candidate.id < best.id))
    ) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function readFocusFixture(startingFocus, party) {
  if (startingFocus === undefined || startingFocus === null) {
    throw new TypeError('Starting Focus must be supplied explicitly');
  }
  const values = [];
  if (typeof startingFocus === 'number') {
    if (!Number.isInteger(startingFocus) || startingFocus < 0 || startingFocus > FOCUS_MAX) {
      throw new RangeError('Invalid starting Focus');
    }
    for (let i = 0; i < party.length; i++) values.push(startingFocus);
    return values;
  }
  if (Array.isArray(startingFocus)) {
    if (startingFocus.length !== party.length) throw new RangeError('Invalid starting Focus');
    for (const value of startingFocus) {
      if (!Number.isInteger(value) || value < 0 || value > FOCUS_MAX) {
        throw new RangeError('Invalid starting Focus');
      }
      values.push(value);
    }
    return values;
  }
  if (isPlainObject(startingFocus)) {
    for (const member of party) {
      if (!has(startingFocus, member.id)) throw new RangeError('Invalid starting Focus');
      const value = startingFocus[member.id];
      if (!Number.isInteger(value) || value < 0 || value > FOCUS_MAX) {
        throw new RangeError('Invalid starting Focus');
      }
      values.push(value);
    }
    return values;
  }
  throw new RangeError('Invalid starting Focus');
}

function readStat(member, primary, alias) {
  if (has(member, primary)) return member[primary];
  if (alias && has(member, alias)) return member[alias];
  return undefined;
}

function clampToArena(actor, tuning) {
  actor.x = clamp(actor.x, actor.radius, tuning.arenaWidth - actor.radius);
  actor.y = clamp(actor.y, actor.radius, tuning.arenaHeight - actor.radius);
}

function defaultPartySpawn(index, count, tuning) {
  const span = Math.min(tuning.arenaWidth - tuning.playerRadius * 2, 48 * Math.max(1, count - 1));
  const startX = tuning.arenaWidth / 2 - span / 2;
  const x = count === 1 ? tuning.arenaWidth / 2 : startX + (span * index) / (count - 1);
  return { x, y: tuning.arenaHeight - 80 };
}

function defaultEnemySpawn(index, tuning) {
  return { x: tuning.arenaWidth / 2, y: 96 + index * 40 };
}

function makePartyActor(member, index, count, focus, tuning) {
  if (!isPlainObject(member)) throw new TypeError('Party member must be a plain object');
  if (!isNonBlankString(member.id)) throw new TypeError('Party member id is required');
  if (!isNonBlankString(member.species)) throw new TypeError('Party member species is required');
  const maxHp = member.maxHp;
  const hp = has(member, 'hp') ? member.hp : maxHp;
  const attack = readStat(member, 'attack', 'atk');
  const defense = readStat(member, 'defense', 'def');
  const speed = member.speed;
  if (!isPositiveCount(maxHp) || !isCount(hp) || hp > maxHp) throw new RangeError('Invalid party HP');
  if (!isFiniteNumber(attack) || attack < 0) throw new RangeError('Invalid party Attack');
  if (!isFiniteNumber(defense) || defense < 0) throw new RangeError('Invalid party Defence');
  if (!isFiniteNumber(speed) || speed <= 0) throw new RangeError('Invalid party Speed');
  const ultimate = has(member, 'ultimate') ? member.ultimate : 0;
  if (!isFiniteNumber(ultimate) || ultimate < 0) throw new RangeError('Invalid ultimate gauge');
  let skillCost = null;
  if (has(member, 'skillCost') && member.skillCost !== null) {
    if (!Number.isInteger(member.skillCost) || member.skillCost < 1 || member.skillCost > 3) {
      throw new RangeError('Skill cost must be 1-3');
    }
    skillCost = member.skillCost;
  }
  const spawn = defaultPartySpawn(index, count, tuning);
  const x = has(member, 'x') ? member.x : spawn.x;
  const y = has(member, 'y') ? member.y : spawn.y;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) throw new RangeError('Invalid party position');
  const radius = has(member, 'radius') ? member.radius : tuning.playerRadius;
  if (!isFiniteNumber(radius) || radius <= 0) throw new RangeError('Invalid party radius');
  const actor = {
    id: member.id,
    side: 'party',
    species: member.species,
    name: isNonBlankString(member.name) ? member.name : member.id,
    hp,
    maxHp,
    attack,
    defense,
    speed,
    focus,
    ultimate,
    skillCost,
    x,
    y,
    radius,
    facingX: 0,
    facingY: -1,
    invulnTicks: 0,
    attackTicks: 0,
    recoveryTicks: 0,
    guardTicks: 0,
    guardRecoveryTicks: 0,
    swingHits: [],
    guarding: false,
    defeated: hp === 0,
  };
  clampToArena(actor, tuning);
  return actor;
}

function makeEnemyActor(entry, index, tuning) {
  if (!isPlainObject(entry)) throw new TypeError('Enemy entry must be a plain object');
  const kind = entry.kind;
  if (kind !== 'mimosa') throw new RangeError('RA-05A supports Mimosa only');
  const def = ENEMIES.mimosa;
  const id = has(entry, 'id') ? entry.id : `mimosa-${index}`;
  if (!isNonBlankString(id)) throw new TypeError('Enemy id is required');
  const maxHp = has(entry, 'maxHp') ? entry.maxHp : def.maxHp;
  const hp = has(entry, 'hp') ? entry.hp : maxHp;
  const attack = has(entry, 'attack') ? entry.attack : (has(entry, 'atk') ? entry.atk : def.atk);
  const defense = has(entry, 'defense') ? entry.defense : (has(entry, 'def') ? entry.def : def.def);
  const speed = has(entry, 'speed') ? entry.speed : def.speed;
  if (!isPositiveCount(maxHp) || !isCount(hp) || hp > maxHp) throw new RangeError('Invalid enemy HP');
  if (!isFiniteNumber(attack) || attack < 0) throw new RangeError('Invalid enemy Attack');
  if (!isFiniteNumber(defense) || defense < 0) throw new RangeError('Invalid enemy Defence');
  if (!isFiniteNumber(speed) || speed <= 0) throw new RangeError('Invalid enemy Speed');
  const spawn = defaultEnemySpawn(index, tuning);
  const x = has(entry, 'x') ? entry.x : spawn.x;
  const y = has(entry, 'y') ? entry.y : spawn.y;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) throw new RangeError('Invalid enemy position');
  const radius = has(entry, 'radius') ? entry.radius : tuning.enemyRadius;
  if (!isFiniteNumber(radius) || radius <= 0) throw new RangeError('Invalid enemy radius');
  const actor = {
    id,
    side: 'enemy',
    kind: 'mimosa',
    species: 'mimosa',
    name: def.name,
    move: def.move,
    hp,
    maxHp,
    attack,
    defense,
    speed,
    x,
    y,
    radius,
    facingX: 0,
    facingY: 1,
    invulnTicks: 0,
    ai: hp === 0 ? 'defeated' : 'idle',
    aiTicks: hp === 0 ? 0 : tuning.enemyIdleTicks,
    telegraph: null,
    attackTicks: 0,
    swingHits: [],
    defeated: hp === 0,
  };
  clampToArena(actor, tuning);
  return actor;
}

function assertUniqueIds(actors) {
  const ids = new Set();
  for (const actor of actors) {
    if (ids.has(actor.id)) throw new RangeError(`Duplicate actor id: ${actor.id}`);
    ids.add(actor.id);
  }
}

export function createArena(config) {
  if (!isPlainObject(config)) throw new TypeError('config must be a plain object');
  if (!has(config, 'seed')) throw new TypeError('seed is required');
  const rngState = seedToUint32(config.seed);
  const tuning = mergeTuning(config.tuning);
  if (!Array.isArray(config.party) || config.party.length < 1 || config.party.length > MAX_PARTY) {
    throw new RangeError('Party size must be 1-4');
  }
  if (!Array.isArray(config.enemies) || config.enemies.length < 1) {
    throw new RangeError('At least one enemy is required');
  }
  const focusValues = readFocusFixture(config.startingFocus, config.party);
  const party = config.party.map((member, index) => (
    makePartyActor(member, index, config.party.length, focusValues[index], tuning)
  ));
  const enemies = config.enemies.map((entry, index) => makeEnemyActor(entry, index, tuning));
  assertUniqueIds([...party, ...enemies]);
  for (const a of [...party, ...enemies]) {
    if (a.radius * 2 > Math.min(tuning.arenaWidth,tuning.arenaHeight)) throw new RangeError("Actor cannot fit in arena");
  }
  const playerId = has(config, 'playerId') ? config.playerId : party[0].id;
  if (!party.some((member) => member.id === playerId)) {
    throw new RangeError('playerId must identify a party member');
  }
  const enemyAi = config.enemyAi === undefined ? true : config.enemyAi;
  if (typeof enemyAi !== 'boolean') throw new TypeError('enemyAi must be a boolean');
  const state = {
    version: ARENA_VERSION,
    tick: 0,
    paused: false,
    outcome: party.every((member) => member.hp === 0)
      ? (enemies.every((enemy) => enemy.hp === 0) ? 'simultaneous' : 'defeat')
      : (enemies.every((enemy) => enemy.hp === 0) ? 'victory' : null),
    seed: config.seed,
    rng: { state: rngState },
    enemyAi,
    playerId,
    tuning,
    party,
    enemies,
    latches: {
      attackPressed: false,
      guardPressed: false,
      skillPressed: false,
      ultimatePressed: false,
    },
  };
  selectSurvivor(state);
  return state;
}

function selectSurvivor(state) {
  if (!state.party.some(a => a.id === state.playerId && living(a))) {
    state.playerId = state.party.find(living)?.id ?? state.playerId;
  }
}

function readBoolean(input, key, fallback) {
  if (!has(input, key) || input[key] === undefined) return fallback;
  if (typeof input[key] !== 'boolean') throw new TypeError(`${key} must be a boolean`);
  return input[key];
}

function readAxis(input, key, fallback) {
  if (!has(input, key) || input[key] === undefined) return fallback;
  if (!isFiniteNumber(input[key])) throw new TypeError(`${key} must be a finite number`);
  return input[key];
}

export function readArenaInput(input) {
  if (input === undefined || input === null) return { ...EMPTY_INPUT };
  if (!isPlainObject(input)) throw new TypeError('input must be a plain object');
  return {
    moveX: readAxis(input, 'moveX', 0),
    moveY: readAxis(input, 'moveY', 0),
    aimX: readAxis(input, 'aimX', 0),
    aimY: readAxis(input, 'aimY', 0),
    attackPressed: readBoolean(input, 'attackPressed', false),
    attackHeld: readBoolean(input, 'attackHeld', false),
    guardPressed: readBoolean(input, 'guardPressed', false),
    skillPressed: readBoolean(input, 'skillPressed', false),
    ultimatePressed: readBoolean(input, 'ultimatePressed', false),
    run: readBoolean(input, 'run', false),
  };
}

function assertState(state) {
  if (!isPlainObject(state)) throw new TypeError('state must be a plain object');
  if (state.version !== ARENA_VERSION) throw new RangeError('Unsupported arena version');
  if (!isCount(state.tick)) throw new RangeError('Invalid tick');
  if (typeof state.paused !== 'boolean') throw new TypeError('paused must be a boolean');
  if (state.outcome !== null && state.outcome !== 'victory' && state.outcome !== 'defeat' && state.outcome !== 'simultaneous') {
    throw new RangeError('Invalid outcome');
  }
  if (!isPlainObject(state.rng) || !Number.isInteger(state.rng.state)) {
    throw new RangeError('Invalid rng state');
  }
  if (!Array.isArray(state.party) || state.party.length < 1 || state.party.length > MAX_PARTY) {
    throw new RangeError('Invalid party');
  }
  if (!Array.isArray(state.enemies) || state.enemies.length < 1) {
    throw new RangeError('Invalid enemies');
  }
  if (!isPlainObject(state.tuning)) throw new TypeError('Invalid tuning');
  if (!isPlainObject(state.latches)) throw new TypeError('Invalid latches');
  if (!isNonBlankString(state.playerId)) throw new TypeError('Invalid playerId');
  return state;
}

function eventBase(state, type, actorId) {
  return { type, tick: state.tick, actorId };
}

function grantFocus(state, actor, action, events) {
  const previous = actor.focus;
  actor.focus = nextFocus(actor.focus, action);
  if (actor.focus !== previous) {
    events.push({
      type: 'focus-change',
      tick: state.tick,
      actorId: actor.id,
      previous,
      focus: actor.focus,
      reason: action,
    });
  }
}

function applyKnockback(state, target, dirX, dirY, events) {
  const mag = hypot(dirX, dirY);
  const nx = mag > AIM_EPSILON ? dirX / mag : 0;
  const ny = mag > AIM_EPSILON ? dirY / mag : -1;
  const fromX = target.x;
  const fromY = target.y;
  target.x += nx * state.tuning.knockbackDistance;
  target.y += ny * state.tuning.knockbackDistance;
  clampToArena(target, state.tuning);
  state.terrain?.constrain(target, fromX, fromY);
  events.push({
    type: 'knockback',
    tick: state.tick,
    actorId: target.id,
    fromX,
    fromY,
    x: target.x,
    y: target.y,
  });
}

function applyDamage(state, source, target, raw, events) {
  if (!living(target) || target.invulnTicks > 0) return 0;
  const guarded = target.side === 'party' && target.guarding;
  const mitigated = guarded ? Math.ceil(raw * state.tuning.guardDamageFactor) : raw;
  const amount = Math.min(target.hp, Math.max(0, mitigated));
  target.hp = Math.max(0, target.hp - amount);
  if (amount > 0) target.invulnTicks = state.tuning.invulnerabilityTicks;
  events.push({
    type: 'damage',
    tick: state.tick,
    actorId: source.id,
    targetId: target.id,
    amount,
    hp: target.hp,
    guarded,
    x: target.x,
    y: target.y,
  });
  if (amount > 0) {
    applyKnockback(state, target, target.x - source.x, target.y - source.y, events);
  }
  if (target.hp === 0 && !target.defeated) {
    target.defeated = true;
    if (target.side === 'enemy') {
      // Keep an in-flight Thorn so simultaneous defeat can still resolve.
      if (target.ai !== 'attack') {
        target.ai = 'defeated';
        target.telegraph = null;
        target.attackTicks = 0;
      }
    } else {
      target.guarding = false;
      target.guardTicks = 0;
      target.attackTicks = 0;
      target.recoveryTicks = 0;
    }
    events.push({
      type: 'defeated',
      tick: state.tick,
      actorId: target.id,
      targetId: target.id,
      x: target.x,
      y: target.y,
    });
  }
  return amount;
}

function inMelee(attacker, target, tuning) {
  const dist = hypot(target.x - attacker.x, target.y - attacker.y);
  return dist <= attacker.radius + target.radius + tuning.meleeReach;
}

function inArc(attacker, target, tuning) {
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const dist = hypot(dx, dy);
  if (dist <= AIM_EPSILON) return true;
  const fx = attacker.facingX;
  const fy = attacker.facingY;
  const facingMag = hypot(fx, fy);
  if (facingMag <= AIM_EPSILON) return false;
  const dot = (dx / dist) * (fx / facingMag) + (dy / dist) * (fy / facingMag);
  const angle = Math.acos(clamp(dot, -1, 1));
  return angle <= tuning.attackArcRadians / 2 + 1e-12;
}

function chooseAssistTarget(attacker, enemies, tuning) {
  const inRange = enemies.filter((enemy) => living(enemy) && inMelee(attacker, enemy, tuning));
  return nearestLiving(attacker, inRange);
}

function faceToward(actor, x, y) {
  const dx = x - actor.x;
  const dy = y - actor.y;
  const mag = hypot(dx, dy);
  if (mag <= AIM_EPSILON) return;
  actor.facingX = dx / mag;
  actor.facingY = dy / mag;
}

function emitAttackMiss(state, actor, events, extra = {}) {
  events.push({
    type: 'attack-miss',
    tick: state.tick,
    actorId: actor.id,
    x: actor.x,
    y: actor.y,
    facingX: actor.facingX,
    facingY: actor.facingY,
    ...extra,
  });
}

function resolvePlayerAttackHits(state, actor, events) {
  if(actor.attackTicks>state.tuning.attackActiveTicks)return;
  const hits = [];
  for (const enemy of state.enemies) {
    if (!living(enemy)) continue;
    if (actor.swingHits.includes(enemy.id)) continue;
    if (!inMelee(actor, enemy, state.tuning)) continue;
    if (!inArc(actor, enemy, state.tuning)) continue;
    if (state.terrain?.blocked(actor, enemy)) continue;
    hits.push(enemy);
  }
  hits.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const enemy of hits) {
    actor.swingHits.push(enemy.id);
    events.push({
      type: 'attack-hit',
      tick: state.tick,
      actorId: actor.id,
      targetId: enemy.id,
      x: enemy.x,
      y: enemy.y,
    });
    applyDamage(state, actor, enemy, rawHit(actor.attack, enemy.defense), events);
  }
}

function startPlayerAttack(state, actor, input, events) {
  const aimMag = hypot(input.aimX, input.aimY);
  if (aimMag > AIM_EPSILON) {
    actor.facingX = input.aimX / aimMag;
    actor.facingY = input.aimY / aimMag;
  } else {
    const assist = chooseAssistTarget(actor, state.enemies, state.tuning);
    if (assist) faceToward(actor, assist.x, assist.y);
  }
  const windup=state.terrain?.windupTicks??0;
  actor.attackTicks = state.tuning.attackActiveTicks + windup;
  actor.recoveryTicks = Math.max(5,attackRecoveryTicks(actor.speed, state.tuning)-windup);
  actor.swingHits = [];
  events.push({
    type: 'attack-start',
    tick: state.tick,
    actorId: actor.id,
    x: actor.x,
    y: actor.y,
    facingX: actor.facingX,
    facingY: actor.facingY,
    move: 'Claw swipe',
  });
  grantFocus(state, actor, 'strike', events);
}

function startGuard(state, actor, events) {
  actor.guarding = true;
  actor.guardTicks = state.tuning.guardDurationTicks;
  events.push({
    type: 'guard-start',
    tick: state.tick,
    actorId: actor.id,
    x: actor.x,
    y: actor.y,
    durationTicks: actor.guardTicks,
  });
  grantFocus(state, actor, 'guard', events);
}

function endGuard(state, actor, events) {
  if (!actor.guarding) return;
  actor.guarding = false;
  actor.guardTicks = 0;
  actor.guardRecoveryTicks = state.tuning.guardRecoveryTicks;
  events.push({
    type: 'guard-end',
    tick: state.tick,
    actorId: actor.id,
    x: actor.x,
    y: actor.y,
  });
}

function movePlayer(state, actor, input) {
  let mag = hypot(input.moveX, input.moveY);
  if (mag > 1) mag = 1;
  if (input.run && mag > MOVE_EPSILON) mag = 1;
  const velocity = locomotionSpeed(mag, state.tuning.walkSpeed, state.tuning.runSpeed);
  if (velocity <= 0) return;
  const rawMag = hypot(input.moveX, input.moveY);
  const nx = rawMag > MOVE_EPSILON ? input.moveX / rawMag : 0;
  const ny = rawMag > MOVE_EPSILON ? input.moveY / rawMag : 0;
  const x0 = actor.x, y0 = actor.y;
  actor.x += nx * velocity * TICK_DT;
  actor.y += ny * velocity * TICK_DT;
  if (hypot(input.aimX, input.aimY) <= AIM_EPSILON && actor.attackTicks === 0) {
    actor.facingX = nx;
    actor.facingY = ny;
  }
  clampToArena(actor, state.tuning);
  state.terrain?.constrain(actor, x0, y0);
}

function separate(a, b) {
  if (!living(a) || !living(b)) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = hypot(dx, dy);
  const min = a.radius + b.radius;
  if (dist >= min) return;
  if (dist <= 1e-9) {
    const push = min / 2;
    a.x -= push;
    b.x += push;
    return;
  }
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
}

function resolveCollisions(state) {
  const tuning = state.tuning;
  for (let n = 0; n < tuning.collisionIterations; n++) {
    for (let i = 0; i < state.party.length; i++) {
      for (let j = i + 1; j < state.party.length; j++) {
        separate(state.party[i], state.party[j]);
      }
    }
    for (const member of state.party) {
      for (const enemy of state.enemies) separate(member, enemy);
    }
    for (let i = 0; i < state.enemies.length; i++) {
      for (let j = i + 1; j < state.enemies.length; j++) {
        separate(state.enemies[i], state.enemies[j]);
      }
    }
    for (const actor of allActors(state)) clampToArena(actor, tuning);
  }
}

function tickPartyTimers(state, events) {
  for (const actor of state.party) {
    if (actor.invulnTicks > 0) actor.invulnTicks -= 1;
    if (!living(actor)) continue;
    if (actor.attackTicks > 0) {
      resolvePlayerAttackHits(state, actor, events);
      actor.attackTicks -= 1;
      if (actor.attackTicks === 0 && actor.swingHits.length === 0) {
        emitAttackMiss(state, actor, events, { move: 'Claw swipe' });
      }
    } else if (actor.recoveryTicks > 0) {
      actor.recoveryTicks -= 1;
    }
    if (actor.guarding) {
      actor.guardTicks -= 1;
      if (actor.guardTicks <= 0) endGuard(state, actor, events);
    } else if (actor.guardRecoveryTicks > 0) {
      actor.guardRecoveryTicks -= 1;
    }
  }
}

function beginTelegraph(state, enemy, target, events) {
  enemy.ai = 'telegraph';
  enemy.aiTicks = state.tuning.enemyTelegraphTicks;
  enemy.telegraph = {
    move: enemy.move,
    originX: enemy.x,
    originY: enemy.y,
    targetX: target.x,
    targetY: target.y,
    radius: state.tuning.thornRadius,
    remainingTicks: state.tuning.enemyTelegraphTicks,
    totalTicks: state.tuning.enemyTelegraphTicks,
    targetId: target.id,
  };
  faceToward(enemy, target.x, target.y);
  events.push({
    type: 'enemy-telegraph',
    tick: state.tick,
    actorId: enemy.id,
    targetId: target.id,
    move: enemy.move,
    x: enemy.telegraph.targetX,
    y: enemy.telegraph.targetY,
    radius: enemy.telegraph.radius,
    remainingTicks: enemy.telegraph.remainingTicks,
  });
}

function resolveThornHits(state, enemy, events) {
  if (!enemy.telegraph) return;
  const origin = { x: enemy.telegraph.targetX, y: enemy.telegraph.targetY };
  const hits = [];
  for (const member of state.party) {
    if (!living(member)) continue;
    if (enemy.swingHits.includes(member.id)) continue;
    const dist = hypot(member.x - origin.x, member.y - origin.y);
    if (dist <= member.radius + enemy.telegraph.radius && !state.terrain?.blocked(enemy, member)) hits.push(member);
  }
  hits.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const member of hits) {
    enemy.swingHits.push(member.id);
    if (member.evading) continue;
    events.push({
      type: 'attack-hit',
      tick: state.tick,
      actorId: enemy.id,
      targetId: member.id,
      x: member.x,
      y: member.y,
      move: enemy.move,
    });
    applyDamage(state, { id: enemy.id, x: origin.x, y: origin.y }, member, rawHit(enemy.attack, member.defense), events);
  }
}

function stepEnemy(state, enemy, events) {
  if (enemy.invulnTicks > 0) enemy.invulnTicks -= 1;
  if (!living(enemy)) {
    if (enemy.ai === 'attack' && enemy.attackTicks > 0) {
      resolveThornHits(state, enemy, events);
      enemy.attackTicks -= 1;
      if (enemy.attackTicks <= 0) {
        if (enemy.swingHits.length === 0) {
          events.push({
            type: 'attack-miss',
            tick: state.tick,
            actorId: enemy.id,
            x: enemy.telegraph?.targetX ?? enemy.x,
            y: enemy.telegraph?.targetY ?? enemy.y,
            move: enemy.move,
          });
        }
        enemy.telegraph = null;
      }
    }
    enemy.ai = enemy.attackTicks > 0 ? 'attack' : 'defeated';
    if (enemy.ai === 'defeated') enemy.telegraph = null;
    return;
  }
  if (!state.enemyAi) {
    enemy.ai = enemy.ai === 'defeated' ? 'defeated' : 'idle';
    return;
  }
  const target = nearestLiving(enemy, state.party);
  if (!target) {
    enemy.ai = 'idle';
    return;
  }

  if (enemy.ai === 'idle') {
    enemy.aiTicks = Math.max(0, enemy.aiTicks - 1);
    const dist = hypot(target.x - enemy.x, target.y - enemy.y);
    if (dist <= state.tuning.enemyAggroRange && enemy.aiTicks <= 0) {
      enemy.ai = 'approach';
    }
    return;
  }

  if (enemy.ai === 'approach') {
    if (state.terrain?.pursue(enemy, target, state.tuning.enemyApproachSpeed)) return;
    faceToward(enemy, target.x, target.y);
    const dist = hypot(target.x - enemy.x, target.y - enemy.y);
    if (dist <= state.tuning.enemyAttackRange) {
      beginTelegraph(state, enemy, target, events);
      return;
    }
    const step = state.tuning.enemyApproachSpeed * TICK_DT;
    if (dist > AIM_EPSILON) {
      enemy.x += ((target.x - enemy.x) / dist) * Math.min(step, dist);
      enemy.y += ((target.y - enemy.y) / dist) * Math.min(step, dist);
      clampToArena(enemy, state.tuning);
    }
    return;
  }

  if (enemy.ai === 'telegraph') {
    enemy.aiTicks = Math.max(0, enemy.aiTicks - 1);
    if (enemy.telegraph) enemy.telegraph.remainingTicks = Math.max(0, enemy.aiTicks);
    if (enemy.aiTicks <= 0) {
      enemy.ai = 'attack';
      enemy.attackTicks = state.tuning.enemyAttackActiveTicks;
      enemy.swingHits = [];
      events.push({
        type: 'attack-start',
        tick: state.tick,
        actorId: enemy.id,
        targetId: enemy.telegraph?.targetId ?? target.id,
        x: enemy.telegraph?.targetX ?? enemy.x,
        y: enemy.telegraph?.targetY ?? enemy.y,
        move: enemy.move,
      });
    }
    return;
  }

  if (enemy.ai === 'attack') {
    resolveThornHits(state, enemy, events);
    enemy.attackTicks -= 1;
    if (enemy.attackTicks <= 0) {
      if (enemy.swingHits.length === 0) {
        events.push({
          type: 'attack-miss',
          tick: state.tick,
          actorId: enemy.id,
          x: enemy.telegraph?.targetX ?? enemy.x,
          y: enemy.telegraph?.targetY ?? enemy.y,
          move: enemy.move,
        });
      }
      enemy.ai = 'recover';
      enemy.aiTicks = state.tuning.enemyRecoverTicks;
      enemy.telegraph = null;
    }
    return;
  }

  if (enemy.ai === 'recover') {
    enemy.aiTicks = Math.max(0, enemy.aiTicks - 1);
    if (enemy.aiTicks <= 0) enemy.ai = 'approach';
  }
}

function settleOutcome(state, events) {
  const partyAlive = state.party.some(living);
  const enemyAlive = state.enemies.some(living);
  if (partyAlive && enemyAlive) return;
  if (!partyAlive && !enemyAlive) {
    state.outcome = 'simultaneous';
    events.push({
      type: 'defeat',
      tick: state.tick,
      actorId: state.playerId,
      outcome: 'simultaneous',
      simultaneous: true,
    });
    return;
  }
  if (!enemyAlive) {
    state.outcome = 'victory';
    events.push({
      type: 'victory',
      tick: state.tick,
      actorId: state.playerId,
      outcome: 'victory',
    });
    return;
  }
  state.outcome = 'defeat';
  events.push({
    type: 'defeat',
    tick: state.tick,
    actorId: state.playerId,
    outcome: 'defeat',
    simultaneous: false,
  });
}

function canAct(actor) {
  return living(actor) && !actor.guarding && actor.recoveryTicks === 0 && actor.attackTicks === 0;
}

// RA-05C / RA-05E reuse: party timers, per-actor control and opening-swing
// resolution. Mimosa-only stepArena keeps the same order and outcomes.
export function tickArenaPartyTimers(state, events) {
  tickPartyTimers(state, events);
}

export function partyActorCanAct(actor) {
  return canAct(actor);
}

export function moveArenaPartyActor(state, actor, input) {
  movePlayer(state, actor, input);
}

export function controlArenaPartyActor(state, actor, parsed, events, edges) {
  if (!actor || !living(actor)) return;
  movePlayer(state, actor, parsed);

  if (
    edges.guardEdge
    && living(actor)
    && !actor.guarding
    && actor.guardRecoveryTicks === 0
    && actor.attackTicks === 0
    && actor.recoveryTicks === 0
  ) {
    startGuard(state, actor, events);
  }

  const wantsAttack = (edges.attackEdge || parsed.attackHeld) && canAct(actor);
  if (wantsAttack) startPlayerAttack(state, actor, parsed, events);

  if (edges.ultimateEdge && canAct(actor)) {
    events.push({
      type: 'ultimate-request',
      tick: state.tick,
      actorId: actor.id,
      ultimate: actor.ultimate,
      x: actor.x,
      y: actor.y,
    });
  }
}

export function resolveArenaOpeningSwing(state, actor, events) {
  if (
    actor
    && living(actor)
    && actor.attackTicks > 0
    && events.some((event) => event.type === 'attack-start' && event.actorId === actor.id)
  ) {
    resolvePlayerAttackHits(state, actor, events);
    actor.attackTicks -= 1;
    if (actor.attackTicks === 0 && actor.swingHits.length === 0) {
      emitAttackMiss(state, actor, events, { move: 'Claw swipe' });
    }
  }
}

export function stepPartyPhase(next, parsed, events) {
  const player = byId(next.party, next.playerId);

  const attackEdge = parsed.attackPressed && !next.latches.attackPressed;
  const guardEdge = parsed.guardPressed && !next.latches.guardPressed;
  const ultimateEdge = parsed.ultimatePressed && !next.latches.ultimatePressed;
  next.latches.attackPressed = parsed.attackPressed;
  next.latches.guardPressed = parsed.guardPressed;
  next.latches.skillPressed = parsed.skillPressed;
  next.latches.ultimatePressed = parsed.ultimatePressed;

  tickArenaPartyTimers(next, events);
  controlArenaPartyActor(next, player, parsed, events, { attackEdge, guardEdge, ultimateEdge });
  resolveArenaOpeningSwing(next, player, events);
}

export function finishArenaTick(next, events) {
  resolveCollisions(next);
  selectSurvivor(next);
  settleOutcome(next, events);
}

export function stepMimosaEnemy(state, enemy, events) {
  stepEnemy(state, enemy, events);
}

export function applyArenaDamage(state, source, target, raw, events) {
  return applyDamage(state, source, target, raw, events);
}

export function nearestLivingActor(from, candidates) {
  return nearestLiving(from, candidates);
}

export function faceActorToward(actor, x, y) {
  faceToward(actor, x, y);
}

export function clampActorToArena(actor, tuning) {
  clampToArena(actor, tuning);
}

export function actorIsLiving(actor) {
  return living(actor);
}

export function findActorById(actors, id) {
  return byId(actors, id);
}

export function makeArenaPartyActor(member, index, count, focus, tuning) {
  return makePartyActor(member, index, count, focus, tuning);
}

export function readArenaFocusFixture(startingFocus, party) {
  return readFocusFixture(startingFocus, party);
}

export function assertUniqueActorIds(actors) {
  assertUniqueIds(actors);
}

export function cloneArenaState(value) {
  return clone(value);
}

export function isPlainArenaObject(value) {
  return isPlainObject(value);
}

export function arenaHasKey(object, key) {
  return has(object, key);
}

export function isNonBlankArenaString(value) {
  return isNonBlankString(value);
}

export function isFiniteArenaNumber(value) {
  return isFiniteNumber(value);
}

export function isArenaCount(value) {
  return isCount(value);
}

export function isPositiveArenaCount(value) {
  return isPositiveCount(value);
}

export function emitArenaAttackMiss(state, actor, events, extra = {}) {
  emitAttackMiss(state, actor, events, extra);
}

export function stepArena(state, input) {
  assertState(state);
  const next = clone(state);
  if (next.paused || next.outcome !== null) {
    return { state: next, events: [] };
  }

  const parsed = readArenaInput(input);
  next.tick += 1;
  const events = [];
  stepPartyPhase(next, parsed, events);

  for (const enemy of next.enemies) stepEnemy(next, enemy, events);

  finishArenaTick(next, events);
  return { state: next, events };
}

export function pauseArena(state) {
  assertState(state);
  const next = clone(state);
  next.paused = true;
  return next;
}

export function resumeArena(state) {
  assertState(state);
  const next = clone(state);
  next.paused = false;
  return next;
}

export function serializeArena(state) {
  assertState(state);
  return JSON.parse(JSON.stringify(state));
}

export function restoreArena(snapshot) {
  if (typeof snapshot === 'string') {
    try {
      snapshot = JSON.parse(snapshot);
    } catch {
      throw new TypeError('snapshot must be JSON-compatible');
    }
  }
  assertState(snapshot);
  const restored = serializeArena(snapshot);
  assertState(restored);
  // Reuse the config checks without discarding mid-action timers or hit lists.
  const initial = createArena({...restored, startingFocus: restored.party.map(a => a.focus)});
  function requireValid(ok) {
    if (!ok) throw new RangeError('Invalid arena snapshot');
  }
  requireValid(initial.playerId === restored.playerId && initial.outcome === restored.outcome);
  requireValid(typeof restored.enemyAi === 'boolean' && restored.rng.state >>> 0 === restored.rng.state);
  requireValid(Object.keys(initial.tuning).every(k => has(restored.tuning, k)));
  requireValid(Object.keys(initial.latches).every(k => typeof restored.latches[k] === 'boolean'));
  const templates = allActors(initial);
  allActors(restored).forEach((a,i) => {
    const base = templates[i];
    for (const key of Object.keys(base)) {
      requireValid(has(a,key));
      if (key.endsWith('Ticks')) requireValid(isCount(a[key]));
      else if (key === 'facingX' || key === 'facingY') requireValid(isFiniteNumber(a[key]));
      else if (!['ai','guarding','telegraph','swingHits'].includes(key)) requireValid(a[key] === base[key]);
    }
    requireValid(Array.isArray(a.swingHits) && new Set(a.swingHits).size === a.swingHits.length &&
      a.swingHits.every(id => templates.some(t => t.side !== a.side && t.id === id)));
    if (a.side === 'party') {
      requireValid(a.guarding === (a.guardTicks > 0));
      return;
    }
    requireValid(['idle','approach','telegraph','attack','recover','defeated'].includes(a.ai));
    requireValid((a.ai === 'attack') === (a.attackTicks > 0));
    if (a.ai === 'attack' || a.ai === 'telegraph') {
      const t = a.telegraph;
      requireValid(isPlainObject(t) && t.move === a.move && byId(restored.party,t.targetId) &&
        [t.originX,t.originY,t.targetX,t.targetY].every(isFiniteNumber) &&
        t.radius === restored.tuning.thornRadius && t.remainingTicks === a.aiTicks &&
        t.totalTicks === restored.tuning.enemyTelegraphTicks && t.remainingTicks <= t.totalTicks);
    } else requireValid(a.telegraph === null);
  });
  return restored;
}

export function accumulateTicks(accumulator, elapsedSeconds) {
  if (!isFiniteNumber(accumulator) || accumulator < 0) {
    throw new TypeError('accumulator must be a non-negative finite number');
  }
  if (!isFiniteNumber(elapsedSeconds) || elapsedSeconds < 0) {
    throw new TypeError('elapsedSeconds must be a non-negative finite number');
  }
  const next = accumulator + elapsedSeconds * TICK_HZ;
  const ticks = Math.floor(next + 1e-12);
  if (!Number.isSafeInteger(ticks)) throw new RangeError('Tick count overflow');
  return { ticks, accumulator: Math.max(0, next - ticks) };
}
