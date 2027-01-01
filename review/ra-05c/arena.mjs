// Rootbound After - RA-05C mixed real-time encounter simulation.
// Reuses the reviewed RA-05A party kernel. No renderer, DOM, audio, storage
// or expedition integration. Never mutates caller-owned state.

import { seedToUint32 } from '../ra-05a/rng.mjs';
import {
  ARENA_VERSION as RA05A_VERSION,
  MAX_PARTY,
  PROVISIONAL_TUNING,
  TICK_DT,
  TICK_HZ,
  mergeTuning,
} from '../ra-05a/tuning.mjs';
import {
  accumulateTicks,
  actorIsLiving,
  assertUniqueActorIds,
  cloneArenaState,
  findActorById,
  finishArenaTick,
  isPlainArenaObject,
  makeArenaPartyActor,
  readArenaFocusFixture,
  readArenaInput,
  stepPartyPhase,
} from '../ra-05a/arena.mjs';
import { MAX_ENEMIES, VARIETY_VERSION, mergeVarietyTuning } from './tuning.mjs';
import { makeVarietyEnemy, stepVarietyEnemy } from './enemies.mjs';
import { clearProjectiles, stepProjectiles } from './projectiles.mjs';
import { collectTelegraphs, refreshAttachedTelegraph, emitTelegraphEnd, makeFernTelegraph, makePitcherTelegraph, makePandanTelegraph } from './telegraph.mjs';
import { adaptRa05aSnapshot, isRa05aSnapshot } from './compat.mjs';

export {
  MAX_PARTY,
  MAX_ENEMIES,
  PROVISIONAL_TUNING,
  TICK_DT,
  TICK_HZ,
  VARIETY_VERSION,
  accumulateTicks,
  collectTelegraphs,
  readArenaInput,
};

export const ARENA_VERSION = VARIETY_VERSION;

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function allActors(state) {
  return [...state.party, ...state.enemies];
}

export function createArena(config) {
  if (!isPlainArenaObject(config)) throw new TypeError('config must be a plain object');
  if (!has(config, 'seed')) throw new TypeError('seed is required');
  const rngState = seedToUint32(config.seed);
  const tuning = mergeTuning(config.tuning);
  const enemyTuning = mergeVarietyTuning(config.enemyTuning);
  if (!Array.isArray(config.party) || config.party.length < 1 || config.party.length > MAX_PARTY) {
    throw new RangeError('Party size must be 1-4');
  }
  if (!Array.isArray(config.enemies) || config.enemies.length < 1 || config.enemies.length > MAX_ENEMIES) {
    throw new RangeError('Enemy count must be 1-4');
  }
  const focusValues = readArenaFocusFixture(config.startingFocus, config.party);
  const party = config.party.map((member, index) => (
    makeArenaPartyActor(member, index, config.party.length, focusValues[index], tuning)
  ));
  const enemies = config.enemies.map((entry, index) => (
    makeVarietyEnemy(entry, index, config.enemies.length, tuning, enemyTuning)
  ));
  assertUniqueActorIds([...party, ...enemies]);
  for (const actor of [...party, ...enemies]) {
    if (actor.radius * 2 > Math.min(tuning.arenaWidth, tuning.arenaHeight)) {
      throw new RangeError('Actor cannot fit in arena');
    }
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
    enemyVariety: true,
    playerId,
    tuning,
    enemyTuning,
    party,
    enemies,
    projectiles: [],
    nextProjectileId: 1,
    nextAttackId: 1,
    latches: {
      attackPressed: false,
      guardPressed: false,
      skillPressed: false,
      ultimatePressed: false,
    },
  };
  if (!state.party.some((member) => member.id === state.playerId && actorIsLiving(member))) {
    state.playerId = state.party.find(actorIsLiving)?.id ?? state.playerId;
  }
  return state;
}

function assertVarietyState(state) {
  if (!isPlainArenaObject(state)) throw new TypeError('state must be a plain object');
  if (state.version !== ARENA_VERSION) throw new RangeError('Unsupported arena version');
  if (!isCount(state.tick)) throw new RangeError('Invalid tick');
  if (typeof state.paused !== 'boolean') throw new TypeError('paused must be a boolean');
  if (state.outcome !== null && state.outcome !== 'victory' && state.outcome !== 'defeat' && state.outcome !== 'simultaneous') {
    throw new RangeError('Invalid outcome');
  }
  if (!isPlainArenaObject(state.rng) || !Number.isInteger(state.rng.state)) {
    throw new RangeError('Invalid rng state');
  }
  if (!Array.isArray(state.party) || state.party.length < 1 || state.party.length > MAX_PARTY) {
    throw new RangeError('Invalid party');
  }
  if (!Array.isArray(state.enemies) || state.enemies.length < 1 || state.enemies.length > MAX_ENEMIES) {
    throw new RangeError('Invalid enemies');
  }
  if (!isPlainArenaObject(state.tuning)) throw new TypeError('Invalid tuning');
  if (!isPlainArenaObject(state.enemyTuning)) throw new TypeError('Invalid enemy tuning');
  if (!isPlainArenaObject(state.latches)) throw new TypeError('Invalid latches');
  if (!isNonBlankString(state.playerId)) throw new TypeError('Invalid playerId');
  if (!Array.isArray(state.projectiles)) throw new TypeError('Invalid projectiles');
  if (!isCount(state.nextProjectileId) || state.nextProjectileId < 1) {
    throw new RangeError('Invalid projectile counter');
  }
  if (!isCount(state.nextAttackId) || state.nextAttackId < 1) {
    throw new RangeError('Invalid attack counter');
  }
  return state;
}

function parseSnapshot(snapshot) {
  if (typeof snapshot === 'string') {
    try {
      snapshot = JSON.parse(snapshot);
    } catch {
      throw new TypeError('snapshot must be JSON-compatible');
    }
  }
  return snapshot;
}

export function stepArena(state, input) {
  assertVarietyState(state);
  const next = cloneArenaState(state);
  if (next.paused || next.outcome !== null) {
    return { state: next, events: [] };
  }

  const parsed = readArenaInput(input);
  const previousParty = next.party.map((member) => ({ x: member.x, y: member.y }));
  next.tick += 1;
  const events = [];
  stepPartyPhase(next, parsed, events);
  for (const [i, enemy] of next.enemies.entries()) {
    if (state.enemies[i].ai === 'telegraph' && enemy.defeated) {
      emitTelegraphEnd(next, enemy, events, 'cancelled');
    }
    stepVarietyEnemy(next, enemy, events);
  }
  stepProjectiles(next, previousParty, events);
  finishArenaTick(next, events);
  for (const enemy of next.enemies) refreshAttachedTelegraph(enemy);
  if (next.outcome !== null) clearProjectiles(next);
  return { state: next, events };
}

export function pauseArena(state) {
  assertVarietyState(state);
  const next = cloneArenaState(state);
  next.paused = true;
  return next;
}

export function resumeArena(state) {
  assertVarietyState(state);
  const next = cloneArenaState(state);
  next.paused = false;
  return next;
}

export function serializeArena(state) {
  assertVarietyState(state);
  return JSON.parse(JSON.stringify(state));
}

function requireValid(ok) {
  if (!ok) throw new RangeError('Invalid arena snapshot');
}

function validateProjectile(projectile, state, seen) {
  requireValid(isPlainArenaObject(projectile));
  requireValid(isNonBlankString(projectile.id) && !seen.has(projectile.id));
  seen.add(projectile.id);
  requireValid(isNonBlankString(projectile.sourceActorId));
  requireValid(isNonBlankString(projectile.sourceAttackId));
  requireValid(
    [projectile.x, projectile.y, projectile.vx, projectile.vy, projectile.radius, projectile.damage]
      .every(isFiniteNumber),
  );
  requireValid(projectile.radius > 0);
  requireValid(isCount(projectile.remainingLifetime));
  requireValid(Array.isArray(projectile.hitIds));
  requireValid(new Set(projectile.hitIds).size === projectile.hitIds.length);
  requireValid(projectile.hitIds.every((id) => state.party.some((member) => member.id === id)));
  const source = findActorById(state.enemies, projectile.sourceActorId);
  const t = state.enemyTuning;
  requireValid(source?.kind === 'fern' && projectile.damage === source.attack);
  requireValid(validId(projectile.id, 'proj', state.nextProjectileId));
  requireValid(validId(projectile.sourceAttackId, 'atk', state.nextAttackId));
  requireValid(projectile.radius === t.fernProjectileRadius && projectile.remainingLifetime > 0 &&
    projectile.remainingLifetime <= t.fernProjectileLifetimeTicks);
  requireValid(Math.abs(Math.hypot(projectile.vx, projectile.vy) - t.fernProjectileSpeed) < 1e-7);
}

function validId(id, prefix, next) {
  if (typeof id !== 'string') return false;
  const number = Number(id.slice(prefix.length + 1));
  return isCount(number) && number > 0 && number < next && id === prefix + '-' + number;
}

function validateTelegraph(enemy, state) {
  const telegraph = enemy.telegraph;
  if (enemy.ai === 'telegraph' || enemy.ai === 'attack') {
    requireValid(isPlainArenaObject(telegraph));
    requireValid(telegraph.move === enemy.move);
    requireValid(telegraph.actorId === enemy.id);
    requireValid(telegraph.attackId === enemy.attackId && validId(enemy.attackId, 'atk', state.nextAttackId));
    requireValid(telegraph.attackName === enemy.move);
    requireValid(['circle', 'sector', 'strike', 'fan'].includes(telegraph.shape));
    requireValid(findActorById(state.party, telegraph.targetId));
    requireValid(
      [telegraph.originX, telegraph.originY, telegraph.targetX, telegraph.targetY]
        .every(isFiniteNumber),
    );
    requireValid(isCount(telegraph.remainingTicks) && isCount(telegraph.totalTicks));
    requireValid(telegraph.remainingTicks <= telegraph.totalTicks);
    if (enemy.ai === 'telegraph') requireValid(telegraph.remainingTicks === enemy.aiTicks);
    if (enemy.kind === 'mimosa') {
      requireValid(telegraph.shape === 'circle' && telegraph.radius === state.tuning.thornRadius);
      requireValid(telegraph.totalTicks === state.tuning.enemyTelegraphTicks);
    } else {
      const build = {pandan: makePandanTelegraph, pitcher: makePitcherTelegraph, fern: makeFernTelegraph}[enemy.kind];
      const target = {id:telegraph.targetId, x:telegraph.targetX, y:telegraph.targetY};
      const expected = build(enemy, target, state.enemyTuning, enemy.attackId);
      expected.remainingTicks = enemy.aiTicks;
      for (const key of Object.keys(expected)) {
        if (key === 'rays') {
          requireValid(Array.isArray(telegraph.rays) && telegraph.rays.length === expected.rays.length);
          expected.rays.forEach((ray,i) => requireValid(Object.keys(ray).every(k => telegraph.rays[i]?.[k] === ray[k])));
        } else requireValid(telegraph[key] === expected[key]);
      }
    }
    return;
  }
  requireValid(enemy.telegraph === null);
}

export function restoreArena(snapshot) {
  snapshot = parseSnapshot(snapshot);
  if (isRa05aSnapshot(snapshot) || (snapshot && snapshot.version === RA05A_VERSION && !snapshot.projectiles)) {
    snapshot = adaptRa05aSnapshot(snapshot);
  }
  assertVarietyState(snapshot);
  const restored = serializeArena(snapshot);
  const initial = createArena({
    ...restored,
    startingFocus: restored.party.map((actor) => actor.focus),
  });
  requireValid(initial.playerId === restored.playerId && restored.outcome === initial.outcome && restored.enemyVariety === true);
  requireValid(typeof restored.enemyAi === 'boolean' && restored.rng.state >>> 0 === restored.rng.state);
  requireValid(Object.keys(initial.tuning).every((key) => has(restored.tuning, key)));
  requireValid(Object.keys(initial.enemyTuning).every((key) => has(restored.enemyTuning, key)));
  requireValid(Object.keys(initial.latches).every((key) => typeof restored.latches[key] === 'boolean'));
  requireValid(!restored.outcome || !restored.projectiles.length);
  const templates = allActors(initial);
  allActors(restored).forEach((actor, index) => {
    const base = templates[index];
    requireValid(base && actor.id === base.id && actor.side === base.side);
    for (const key of Object.keys(base)) {
      requireValid(has(actor, key));
      if (key.endsWith('Ticks')) requireValid(isCount(actor[key]));
      else if (key === 'facingX' || key === 'facingY') requireValid(isFiniteNumber(actor[key]));
      else if (['ai', 'guarding', 'telegraph', 'swingHits', 'attackId', 'x', 'y', 'hp', 'focus', 'ultimate', 'defeated'].includes(key)) {
        continue;
      } else if (key === 'kind' || key === 'species' || key === 'name' || key === 'move') {
        requireValid(actor[key] === base[key]);
      }
    }
    requireValid(actor.x === base.x && actor.y === base.y && actor.defeated === base.defeated);
    requireValid(isCount(actor.hp) && actor.hp <= actor.maxHp);
    requireValid(Array.isArray(actor.swingHits) && new Set(actor.swingHits).size === actor.swingHits.length);
    if (actor.side === 'party') {
      requireValid(actor.guarding === (actor.guardTicks > 0));
      requireValid(actor.swingHits.every((id) => restored.enemies.some((enemy) => enemy.id === id)));
      return;
    }
    requireValid(['mimosa', 'pandan', 'pitcher', 'fern'].includes(actor.kind));
    requireValid(['idle', 'approach', 'telegraph', 'attack', 'recover', 'defeated'].includes(actor.ai));
    requireValid((actor.ai === 'attack') === (actor.attackTicks > 0) || (!actorIsLiving(actor) && actor.attackTicks >= 0));
    requireValid(actor.swingHits.every((id) => restored.party.some((member) => member.id === id)));
    validateTelegraph(actor, restored);
  });
  const seen = new Set();
  for (const projectile of restored.projectiles) validateProjectile(projectile, restored, seen);
  return restored;
}
