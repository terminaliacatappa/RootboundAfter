// Rootbound After - RA-05C serializable telegraph geometry.
// RA-05D can draw these records without repeating combat hit tests.
// Mimosa keeps every RA-05A field for renderer compatibility.

import { fanDirections, normalize } from './geometry.mjs';

export function collectTelegraphs(state) {
  const records = [];
  for (const enemy of state.enemies) {
    if (enemy.telegraph) records.push(enemy.telegraph);
  }
  return records;
}

function commonFields(enemy, attackId, remainingTicks, totalTicks) {
  return {
    actorId: enemy.id,
    attackId,
    attackName: enemy.move,
    move: enemy.move,
    remainingTicks,
    totalTicks,
  };
}

export function makeMimosaTelegraph(enemy, target, tuning, attackId) {
  return {
    ...commonFields(enemy, attackId, tuning.enemyTelegraphTicks, tuning.enemyTelegraphTicks),
    shape: 'circle',
    originX: enemy.x,
    originY: enemy.y,
    targetX: target.x,
    targetY: target.y,
    targetId: target.id,
    dirX: enemy.facingX,
    dirY: enemy.facingY,
    range: tuning.thornRadius,
    radius: tuning.thornRadius,
  };
}

export function enrichMimosaTelegraph(enemy, attackId) {
  const telegraph = enemy.telegraph;
  if (!telegraph) return;
  telegraph.actorId = enemy.id;
  telegraph.attackId = telegraph.attackId ?? attackId;
  telegraph.attackName = telegraph.move;
  telegraph.shape = 'circle';
  telegraph.dirX = enemy.facingX;
  telegraph.dirY = enemy.facingY;
  telegraph.range = telegraph.radius;
}

export function makePandanTelegraph(enemy, target, varietyTuning, attackId) {
  const facing = normalize(enemy.facingX, enemy.facingY);
  return {
    ...commonFields(
      enemy,
      attackId,
      varietyTuning.pandanTelegraphTicks,
      varietyTuning.pandanTelegraphTicks,
    ),
    shape: 'sector',
    originX: enemy.x,
    originY: enemy.y,
    targetX: target.x,
    targetY: target.y,
    targetId: target.id,
    dirX: facing.x,
    dirY: facing.y,
    range: varietyTuning.pandanSweepRange,
    radius: varietyTuning.pandanSweepRange,
    arcRadians: varietyTuning.pandanArcRadians,
    halfAngle: varietyTuning.pandanArcRadians / 2,
    startAngle: Math.atan2(facing.y, facing.x) - varietyTuning.pandanArcRadians / 2,
    endAngle: Math.atan2(facing.y, facing.x) + varietyTuning.pandanArcRadians / 2,
  };
}

export function makePitcherTelegraph(enemy, target, varietyTuning, attackId) {
  const facing = normalize(enemy.facingX, enemy.facingY);
  return {
    ...commonFields(
      enemy,
      attackId,
      varietyTuning.pitcherTelegraphTicks,
      varietyTuning.pitcherTelegraphTicks,
    ),
    shape: 'strike',
    originX: enemy.x,
    originY: enemy.y,
    targetX: target.x,
    targetY: target.y,
    targetId: target.id,
    dirX: facing.x,
    dirY: facing.y,
    range: varietyTuning.pitcherStrikeRange,
    width: varietyTuning.pitcherStrikeWidth,
    radius: varietyTuning.pitcherStrikeWidth / 2,
  };
}

export function makeFernTelegraph(enemy, target, varietyTuning, attackId) {
  const facing = normalize(enemy.facingX, enemy.facingY);
  const rays = fanDirections(
    facing.x,
    facing.y,
    varietyTuning.fernProjectileCount,
    varietyTuning.fernProjectileSpread,
  );
  const travel = varietyTuning.fernProjectileSpeed * (varietyTuning.fernProjectileLifetimeTicks / 60);
  return {
    ...commonFields(
      enemy,
      attackId,
      varietyTuning.fernTelegraphTicks,
      varietyTuning.fernTelegraphTicks,
    ),
    shape: 'fan',
    originX: enemy.x,
    originY: enemy.y,
    targetX: target.x,
    targetY: target.y,
    targetId: target.id,
    dirX: facing.x,
    dirY: facing.y,
    range: travel,
    radius: varietyTuning.fernProjectileRadius,
    spreadRadians: varietyTuning.fernProjectileSpread,
    projectileCount: varietyTuning.fernProjectileCount,
    projectileRadius: varietyTuning.fernProjectileRadius,
    projectileSpeed: varietyTuning.fernProjectileSpeed,
    lifetimeTicks: varietyTuning.fernProjectileLifetimeTicks,
    rays,
  };
}

export function refreshAttachedTelegraph(enemy) {
  const telegraph = enemy.telegraph;
  if (!telegraph) return;
  if (telegraph.shape === 'circle') return;
  telegraph.originX = enemy.x;
  telegraph.originY = enemy.y;
  if (telegraph.shape === 'sector') {
    const facing = Math.atan2(telegraph.dirY, telegraph.dirX);
    telegraph.startAngle = facing - telegraph.halfAngle;
    telegraph.endAngle = facing + telegraph.halfAngle;
  }
}

export function emitTelegraphStart(state, enemy, events) {
  const telegraph = enemy.telegraph;
  events.push({
    type: 'telegraph-start',
    tick: state.tick,
    actorId: enemy.id,
    attackId: telegraph.attackId,
    attackName: telegraph.attackName,
    shape: telegraph.shape,
    targetId: telegraph.targetId,
    remainingTicks: telegraph.remainingTicks,
    totalTicks: telegraph.totalTicks,
  });
}

export function emitTelegraphEnd(state, enemy, events, reason) {
  events.push({
    type: 'telegraph-end',
    tick: state.tick,
    actorId: enemy.id,
    attackId: enemy.telegraph?.attackId ?? enemy.attackId ?? null,
    attackName: enemy.move,
    reason,
  });
}
