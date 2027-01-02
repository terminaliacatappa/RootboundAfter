// Rootbound After - RA-05C deterministic projectile system.
// Simulation ticks only. Swept relative collision prevents tunnelling.
// Projectiles ignore enemy bodies. A terminal battle ignores leftover shots.

import { TICK_DT, rawHit } from '../ra-05a/tuning.mjs';
import {
  applyArenaDamage,
  actorIsLiving,
} from '../ra-05a/arena.mjs';
import {
  projectileOutOfBounds,
  sweptCircleHitsMovingCircle,
} from './geometry.mjs';

export function createProjectile({
  id,
  sourceActorId,
  sourceAttackId,
  x,
  y,
  vx,
  vy,
  radius,
  damage,
  remainingLifetime,
}) {
  return {
    id,
    sourceActorId,
    sourceAttackId,
    x,
    y,
    vx,
    vy,
    radius,
    damage,
    remainingLifetime,
    hitIds: [],
  };
}

export function spawnFernProjectiles(state, enemy, events) {
  const telegraph = enemy.telegraph;
  if (!telegraph || !Array.isArray(telegraph.rays)) return;
  const lifetime = state.enemyTuning.fernProjectileLifetimeTicks;
  const speed = state.enemyTuning.fernProjectileSpeed;
  const radius = state.enemyTuning.fernProjectileRadius;
  for (const ray of telegraph.rays) {
    const projectile = createProjectile({
      id: `proj-${state.nextProjectileId}`,
      sourceActorId: enemy.id,
      sourceAttackId: telegraph.attackId,
      x: enemy.x,
      y: enemy.y,
      vx: ray.dirX * speed,
      vy: ray.dirY * speed,
      radius,
      damage: enemy.attack,
      remainingLifetime: lifetime,
    });
    state.nextProjectileId += 1;
    state.projectiles.push(projectile);
    events.push({
      type: 'projectile-spawn',
      tick: state.tick,
      actorId: enemy.id,
      projectileId: projectile.id,
      attackId: projectile.sourceAttackId,
      x: projectile.x,
      y: projectile.y,
      vx: projectile.vx,
      vy: projectile.vy,
      radius: projectile.radius,
      remainingLifetime: projectile.remainingLifetime,
    });
  }
}

function expireProjectile(state, projectile, events, reason) {
  events.push({
    type: 'projectile-expire',
    tick: state.tick,
    actorId: projectile.sourceActorId,
    projectileId: projectile.id,
    attackId: projectile.sourceAttackId,
    x: projectile.x,
    y: projectile.y,
    reason,
  });
}

export function stepProjectiles(state, previousParty, events) {
  if (state.outcome !== null) {
    state.projectiles = [];
    return;
  }
  const remaining = [];
  const ordered = [...state.projectiles].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const projectile of ordered) {
    const prevX = projectile.x;
    const prevY = projectile.y;
    projectile.x += projectile.vx * TICK_DT;
    projectile.y += projectile.vy * TICK_DT;
    projectile.remainingLifetime -= 1;
    if (state.terrain?.blocked({x:prevX,y:prevY}, projectile, projectile.radius)) {
      expireProjectile(state, projectile, events, 'cover');
      continue;
    }

    const hits = [];
    for (let i = 0; i < state.party.length; i++) {
      const target = state.party[i];
      if (!actorIsLiving(target)) continue;
      if (projectile.hitIds.includes(target.id)) continue;
      const previous = previousParty[i] ?? target;
      if (
        sweptCircleHitsMovingCircle(
          prevX,
          prevY,
          projectile.x,
          projectile.y,
          projectile.radius,
          previous.x,
          previous.y,
          target.x,
          target.y,
          target.radius,
        )
      ) {
        hits.push(target);
      }
    }
    hits.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const target of hits) {
      projectile.hitIds.push(target.id);
      if (target.evading) continue;
      events.push({
        type: 'projectile-hit',
        tick: state.tick,
        actorId: projectile.sourceActorId,
        targetId: target.id,
        projectileId: projectile.id,
        attackId: projectile.sourceAttackId,
        x: target.x,
        y: target.y,
      });
      applyArenaDamage(
        state,
        { id: projectile.sourceActorId, x: prevX, y: prevY },
        target,
        rawHit(projectile.damage, target.defense),
        events,
      );
    }

    if (projectile.remainingLifetime <= 0) {
      expireProjectile(state, projectile, events, 'lifetime');
      continue;
    }
    if (projectileOutOfBounds(projectile, state.tuning)) {
      expireProjectile(state, projectile, events, 'bounds');
      continue;
    }
    remaining.push(projectile);
  }
  state.projectiles = remaining;
}

export function clearProjectiles(state) {
  state.projectiles = [];
}
