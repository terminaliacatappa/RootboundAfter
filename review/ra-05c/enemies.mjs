// Rootbound After - RA-05C independent enemy state machines.
// Base statistics come from review/ra-03d/enemies.mjs. No status effects,
// magic, friendly fire or shared cooldowns.

import { ENEMIES } from '../ra-03d/enemies.mjs';
import { rawHit, TICK_DT } from '../ra-05a/tuning.mjs';
import {
  actorIsLiving,
  applyArenaDamage,
  clampActorToArena,
  emitArenaAttackMiss,
  faceActorToward,
  nearestLivingActor,
  stepMimosaEnemy,
} from '../ra-05a/arena.mjs';
import { kindTuning, VARIETY_KINDS } from './tuning.mjs';
import { hypot, telegraphHitsTarget } from './geometry.mjs';
import { spawnFernProjectiles } from './projectiles.mjs';
import {
  emitTelegraphEnd,
  emitTelegraphStart,
  enrichMimosaTelegraph,
  makeFernTelegraph,
  makePandanTelegraph,
  makePitcherTelegraph,
  refreshAttachedTelegraph,
} from './telegraph.mjs';

const SUPPORTED = new Set(VARIETY_KINDS);

export function isSupportedKind(kind) {
  return SUPPORTED.has(kind);
}

export function enemyDefinition(kind) {
  if (!isSupportedKind(kind)) return null;
  return ENEMIES[kind];
}

function nextAttackId(state) {
  const id = `atk-${state.nextAttackId}`;
  state.nextAttackId += 1;
  return id;
}

function moveEnemy(enemy, dirX, dirY, speed, tuning) {
  const mag = hypot(dirX, dirY);
  if (mag <= 1e-8 || speed <= 0) return;
  const step = speed * TICK_DT;
  enemy.x += (dirX / mag) * step;
  enemy.y += (dirY / mag) * step;
  clampActorToArena(enemy, tuning);
}

function selectTarget(enemy, party) {
  return nearestLivingActor(enemy, party);
}

function beginVarietyTelegraph(state, enemy, target, events) {
  const variety = state.enemyTuning;
  const spec = kindTuning(enemy.kind, variety);
  faceActorToward(enemy, target.x, target.y);
  const attackId = nextAttackId(state);
  enemy.attackId = attackId;
  enemy.ai = 'telegraph';
  enemy.aiTicks = spec.telegraphTicks;
  if (enemy.kind === 'pandan') {
    enemy.telegraph = makePandanTelegraph(enemy, target, variety, attackId);
  } else if (enemy.kind === 'pitcher') {
    enemy.telegraph = makePitcherTelegraph(enemy, target, variety, attackId);
  } else {
    enemy.telegraph = makeFernTelegraph(enemy, target, variety, attackId);
  }
  events.push({
    type: 'enemy-telegraph',
    tick: state.tick,
    actorId: enemy.id,
    targetId: target.id,
    move: enemy.move,
    x: enemy.telegraph.originX,
    y: enemy.telegraph.originY,
    radius: enemy.telegraph.radius,
    remainingTicks: enemy.telegraph.remainingTicks,
    shape: enemy.telegraph.shape,
    attackId,
  });
  emitTelegraphStart(state, enemy, events);
}

function healPitcher(state, pitcher, target, amount, events) {
  if (!actorIsLiving(pitcher) || amount <= 0) return;
  const restored = Math.min(pitcher.maxHp - pitcher.hp, Math.ceil(amount / 2));
  pitcher.hp += restored;
  events.push({
    type: 'heal',
    tick: state.tick,
    actorId: pitcher.id,
    targetId: target.id,
    amount: restored,
    hp: pitcher.hp,
    source: 'drain',
  });
}

function resolveVarietyHits(state, enemy, events) {
  if (!enemy.telegraph) return;
  refreshAttachedTelegraph(enemy);
  const hits = [];
  for (const member of state.party) {
    if (!actorIsLiving(member)) continue;
    if (enemy.swingHits.includes(member.id)) continue;
    if (!telegraphHitsTarget(enemy.telegraph, member)) continue;
    if (state.terrain?.blocked(enemy, member)) continue;
    hits.push(member);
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
      attackId: enemy.telegraph.attackId,
    });
    const dealt = applyArenaDamage(
      state,
      { id: enemy.id, x: enemy.x, y: enemy.y },
      member,
      rawHit(enemy.attack, member.defense),
      events,
    );
    if (enemy.kind === 'pitcher') healPitcher(state, enemy, member, dealt, events);
  }
}

function finishVarietyAttack(state, enemy, events) {
  if (enemy.swingHits.length === 0 && enemy.kind !== 'fern') {
    emitArenaAttackMiss(state, enemy, events, {
      move: enemy.move,
      attackId: enemy.attackId,
    });
  }
  emitTelegraphEnd(state, enemy, events, 'resolved');
  enemy.ai = 'recover';
  enemy.aiTicks = kindTuning(enemy.kind, state.enemyTuning).recoveryTicks;
  enemy.attackTicks = 0;
  enemy.telegraph = null;
}

function startVarietyAttack(state, enemy, events) {
  const spec = kindTuning(enemy.kind, state.enemyTuning);
  enemy.ai = 'attack';
  enemy.attackTicks = spec.activeTicks;
  enemy.swingHits = [];
  events.push({
    type: 'attack-start',
    tick: state.tick,
    actorId: enemy.id,
    targetId: enemy.telegraph?.targetId ?? null,
    x: enemy.telegraph?.originX ?? enemy.x,
    y: enemy.telegraph?.originY ?? enemy.y,
    move: enemy.move,
    attackId: enemy.attackId,
  });
  if (enemy.kind === 'fern') spawnFernProjectiles(state, enemy, events);
}

function approachOrHold(state, enemy, target, spec) {
  faceActorToward(enemy, target.x, target.y);
  const dist = hypot(target.x - enemy.x, target.y - enemy.y);
  if (enemy.kind === 'fern') {
    if (dist > spec.attackRange) {
      moveEnemy(enemy, target.x - enemy.x, target.y - enemy.y, spec.moveSpeed, state.tuning);
      return false;
    }
    if (dist < Math.max(state.enemyTuning.fernMinFireDistance, spec.preferredDistance - state.enemyTuning.fernRetreatSlack)) {
      const beforeX = enemy.x;
      const beforeY = enemy.y;
      moveEnemy(enemy, enemy.x - target.x, enemy.y - target.y, spec.moveSpeed, state.tuning);
      const moved = hypot(enemy.x - beforeX, enemy.y - beforeY) > 1e-6;
      return !moved;
    }
    if (dist > spec.preferredDistance + state.enemyTuning.fernRetreatSlack) {
      moveEnemy(enemy, target.x - enemy.x, target.y - enemy.y, spec.moveSpeed, state.tuning);
      return false;
    }
    return true;
  }
  if (enemy.kind === 'pitcher') {
    if (dist <= spec.attackRange) return true;
    moveEnemy(enemy, target.x - enemy.x, target.y - enemy.y, spec.moveSpeed, state.tuning);
    return false;
  }
  if (dist <= spec.attackRange) return true;
  moveEnemy(enemy, target.x - enemy.x, target.y - enemy.y, spec.moveSpeed, state.tuning);
  return false;
}

function cancelTelegraphIfDefeated(state, enemy, events) {
  if (enemy.telegraph) emitTelegraphEnd(state, enemy, events, 'cancelled');
  enemy.ai = 'defeated';
  enemy.telegraph = null;
  enemy.attackTicks = 0;
}

export function stepVarietyEnemy(state, enemy, events) {
  if (enemy.kind === 'mimosa') {
    const previousAi = enemy.ai;
    const previousAttackId = enemy.telegraph?.attackId ?? null;
    stepMimosaEnemy(state, enemy, events);
    if (enemy.ai === 'telegraph' && previousAi !== 'telegraph') {
      const attackId = nextAttackId(state);
      enemy.attackId = attackId;
      enrichMimosaTelegraph(enemy, attackId);
      emitTelegraphStart(state, enemy, events);
    } else if (enemy.telegraph) {
      enrichMimosaTelegraph(enemy, previousAttackId ?? enemy.attackId);
    }
    if (previousAi === 'telegraph' && enemy.ai !== 'telegraph') {
      emitTelegraphEnd(state, enemy, events, enemy.ai === 'attack' ? 'activated' : 'cancelled');
    }
    return;
  }

  if (enemy.invulnTicks > 0) enemy.invulnTicks -= 1;

  if (!actorIsLiving(enemy)) {
    if (enemy.ai === 'attack' && enemy.kind === 'fern') {
      // Released spores have their own lifetime. Retire the firing pose now.
      emitTelegraphEnd(state, enemy, events, 'resolved');
      enemy.attackTicks = 0;
    } else if (enemy.ai === 'attack' && enemy.attackTicks > 0) {
      resolveVarietyHits(state, enemy, events);
      enemy.attackTicks -= 1;
      if (enemy.attackTicks <= 0) {
        if (enemy.swingHits.length === 0) {
          emitArenaAttackMiss(state, enemy, events, { move: enemy.move, attackId: enemy.attackId });
        }
        emitTelegraphEnd(state, enemy, events, 'resolved');
        enemy.telegraph = null;
      }
    } else if (enemy.ai === 'telegraph') {
      cancelTelegraphIfDefeated(state, enemy, events);
      return;
    }
    enemy.ai = enemy.attackTicks > 0 ? 'attack' : 'defeated';
    if (enemy.ai === 'defeated') enemy.telegraph = null;
    return;
  }

  if (!state.enemyAi) {
    enemy.ai = enemy.ai === 'defeated' ? 'defeated' : 'idle';
    return;
  }

  const target = selectTarget(enemy, state.party);
  if (!target) {
    enemy.ai = 'idle';
    return;
  }

  const spec = kindTuning(enemy.kind, state.enemyTuning);

  if (enemy.ai === 'idle') {
    enemy.aiTicks = Math.max(0, enemy.aiTicks - 1);
    const dist = hypot(target.x - enemy.x, target.y - enemy.y);
    if (dist <= spec.detectionDistance && enemy.aiTicks <= 0) enemy.ai = 'approach';
    return;
  }

  if (enemy.ai === 'approach') {
    if (state.terrain?.pursue(enemy, target, spec.moveSpeed)) return;
    if (approachOrHold(state, enemy, target, spec)) beginVarietyTelegraph(state, enemy, target, events);
    return;
  }

  if (enemy.ai === 'telegraph') {
    refreshAttachedTelegraph(enemy);
    enemy.aiTicks = Math.max(0, enemy.aiTicks - 1);
    if (enemy.telegraph) enemy.telegraph.remainingTicks = Math.max(0, enemy.aiTicks);
    if (enemy.aiTicks <= 0) startVarietyAttack(state, enemy, events);
    return;
  }

  if (enemy.ai === 'attack') {
    if (enemy.kind !== 'fern') resolveVarietyHits(state, enemy, events);
    enemy.attackTicks -= 1;
    if (enemy.attackTicks <= 0) finishVarietyAttack(state, enemy, events);
    return;
  }

  if (enemy.ai === 'recover') {
    enemy.aiTicks = Math.max(0, enemy.aiTicks - 1);
    if (enemy.aiTicks <= 0) enemy.ai = 'approach';
  }
}

export function makeVarietyEnemy(entry, index, count, arenaTuning, varietyTuning) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new TypeError('Enemy entry must be a plain object');
  }
  const kind = entry.kind;
  const def = enemyDefinition(kind);
  if (!def) throw new RangeError(`Unsupported enemy kind: ${kind}`);
  const id = Object.prototype.hasOwnProperty.call(entry, 'id') ? entry.id : `${kind}-${index}`;
  if (typeof id !== 'string' || id.trim().length === 0) throw new TypeError('Enemy id is required');
  const maxHp = Object.prototype.hasOwnProperty.call(entry, 'maxHp') ? entry.maxHp : def.maxHp;
  const hp = Object.prototype.hasOwnProperty.call(entry, 'hp') ? entry.hp : maxHp;
  const attack = Object.prototype.hasOwnProperty.call(entry, 'attack')
    ? entry.attack
    : (Object.prototype.hasOwnProperty.call(entry, 'atk') ? entry.atk : def.atk);
  const defense = Object.prototype.hasOwnProperty.call(entry, 'defense')
    ? entry.defense
    : (Object.prototype.hasOwnProperty.call(entry, 'def') ? entry.def : def.def);
  const speed = Object.prototype.hasOwnProperty.call(entry, 'speed') ? entry.speed : def.speed;
  if (!Number.isSafeInteger(maxHp) || maxHp <= 0 || !Number.isSafeInteger(hp) || hp < 0 || hp > maxHp) {
    throw new RangeError('Invalid enemy HP');
  }
  if (typeof attack !== 'number' || !Number.isFinite(attack) || attack < 0) {
    throw new RangeError('Invalid enemy Attack');
  }
  if (typeof defense !== 'number' || !Number.isFinite(defense) || defense < 0) {
    throw new RangeError('Invalid enemy Defence');
  }
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed <= 0) {
    throw new RangeError('Invalid enemy Speed');
  }
  const spread = Math.min(arenaTuning.arenaWidth - arenaTuning.enemyRadius * 2, 56 * Math.max(1, count - 1));
  const startX = arenaTuning.arenaWidth / 2 - spread / 2;
  const defaultX = count === 1 ? arenaTuning.arenaWidth / 2 : startX + (spread * index) / (count - 1);
  const defaultY = count === 1 && kind === 'mimosa' ? 96 : Math.min(arenaTuning.arenaHeight - arenaTuning.enemyRadius, 56 + (index % 2) * 8);
  const x = Object.prototype.hasOwnProperty.call(entry, 'x') ? entry.x : defaultX;
  const y = Object.prototype.hasOwnProperty.call(entry, 'y') ? entry.y : defaultY;
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    throw new RangeError('Invalid enemy position');
  }
  const radius = Object.prototype.hasOwnProperty.call(entry, 'radius') ? entry.radius : arenaTuning.enemyRadius;
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) {
    throw new RangeError('Invalid enemy radius');
  }
  const idle = (kind === 'mimosa' ? arenaTuning.enemyIdleTicks : varietyTuning.enemyIdleTicks) + index * varietyTuning.attackStaggerTicks;
  const actor = {
    id,
    side: 'enemy',
    kind,
    species: kind,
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
    aiTicks: hp === 0 ? 0 : idle,
    telegraph: null,
    attackTicks: 0,
    swingHits: [],
    defeated: hp === 0,
    attackId: null,
  };
  clampActorToArena(actor, arenaTuning);
  return actor;
}
