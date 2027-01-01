// Rootbound After - RA-05E telegraph and projectile threat evaluation.
// Uses reviewed RA-05C geometry. Companions only see currently telegraphed
// attacks and live projectiles. Untelegraphed future attacks stay unknown.

import {
  circleHitsSector,
  circleHitsSegment,
  circleHitsStrike,
  circleHitsTarget,
  hypot,
  sweptCircleHitsMovingCircle,
} from '../ra-05c/geometry.mjs';
import { TICK_DT } from '../ra-05a/tuning.mjs';

function clampToArena(x, y, radius, tuning) {
  return {
    x: Math.max(radius, Math.min(tuning.arenaWidth - radius, x)),
    y: Math.max(radius, Math.min(tuning.arenaHeight - radius, y)),
  };
}

export function fanHitsTarget(telegraph, target) {
  if (!telegraph || !Array.isArray(telegraph.rays)) return false;
  const radius = target.radius + (telegraph.projectileRadius ?? telegraph.radius ?? 0);
  for (const ray of telegraph.rays) {
    const endX = telegraph.originX + ray.dirX * telegraph.range;
    const endY = telegraph.originY + ray.dirY * telegraph.range;
    if (circleHitsSegment(target.x, target.y, radius, telegraph.originX, telegraph.originY, endX, endY)) {
      return true;
    }
  }
  return false;
}

export function threatHitsActor(threat, actor) {
  if (!threat || !actor) return false;
  if (threat.kind === 'circle') {
    return circleHitsTarget(threat.targetX, threat.targetY, threat.radius, actor);
  }
  if (threat.kind === 'sector') {
    return circleHitsSector(
      actor,
      threat.originX,
      threat.originY,
      threat.dirX,
      threat.dirY,
      threat.range,
      threat.halfAngle,
    );
  }
  if (threat.kind === 'strike') {
    return circleHitsStrike(
      actor,
      threat.originX,
      threat.originY,
      threat.dirX,
      threat.dirY,
      threat.range,
      threat.width,
    );
  }
  if (threat.kind === 'fan') {
    return fanHitsTarget(threat, actor);
  }
  if (threat.kind === 'projectile') {
    return circleHitsSegment(
      actor.x,
      actor.y,
      actor.radius + threat.radius,
      threat.x,
      threat.y,
      threat.x + threat.vx * TICK_DT * threat.lookahead,
      threat.y + threat.vy * TICK_DT * threat.lookahead,
    );
  }
  return false;
}

function telegraphThreat(enemy) {
  const telegraph = enemy.telegraph;
  if (!telegraph) return null;
  if (enemy.ai !== 'telegraph' && enemy.ai !== 'attack') return null;
  const remaining = enemy.ai === 'attack' ? Math.max(1, enemy.attackTicks) : telegraph.remainingTicks;
  return {
    id: `tel:${telegraph.attackId ?? enemy.id}`,
    kind: telegraph.shape,
    actorId: enemy.id,
    remainingTicks: remaining,
    originX: telegraph.originX,
    originY: telegraph.originY,
    targetX: telegraph.targetX,
    targetY: telegraph.targetY,
    dirX: telegraph.dirX,
    dirY: telegraph.dirY,
    range: telegraph.range,
    radius: telegraph.radius,
    halfAngle: telegraph.halfAngle,
    width: telegraph.width,
    rays: telegraph.rays,
    projectileRadius: telegraph.projectileRadius,
    targetId: telegraph.targetId,
  };
}

function projectileThreat(projectile, lookahead) {
  return {
    id: `proj:${projectile.id}`,
    kind: 'projectile',
    actorId: projectile.sourceActorId,
    remainingTicks: projectile.remainingLifetime,
    x: projectile.x,
    y: projectile.y,
    vx: projectile.vx,
    vy: projectile.vy,
    radius: projectile.radius,
    lookahead: Math.min(lookahead, projectile.remainingLifetime),
    targetId: null,
  };
}

export function collectVisibleThreats(state, aiTuning) {
  const threats = [];
  for (const enemy of state.enemies) {
    const threat = telegraphThreat(enemy);
    if (threat) threats.push(threat);
  }
  const shots = [...(state.projectiles ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const projectile of shots) {
    threats.push(projectileThreat(projectile, aiTuning.projectileLookahead));
  }
  threats.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return threats.slice(0, aiTuning.maxThreats);
}

export function rememberThreats(brain, threats) {
  const seen = { ...(brain.threatSeen ?? {}) };
  const live = new Set(threats.map((threat) => threat.id));
  for (const id of Object.keys(seen)) {
    if (!live.has(id)) delete seen[id];
  }
  for (const threat of threats) {
    seen[threat.id] = (seen[threat.id] ?? 0) + 1;
  }
  brain.threatSeen = seen;
}

export function recognisedThreats(brain, threats, reactionDelayTicks) {
  return threats.filter((threat) => (brain.threatSeen?.[threat.id] ?? 0) > reactionDelayTicks);
}

export function threatsHitting(threats, actor) {
  return threats.filter((threat) => threatHitsActor(threat, actor));
}

export function candidatePoint(actor, dirX, dirY, distance, tuning) {
  const mag = hypot(dirX, dirY);
  const nx = mag > 1e-8 ? dirX / mag : 0;
  const ny = mag > 1e-8 ? dirY / mag : 0;
  return clampToArena(actor.x + nx * distance, actor.y + ny * distance, actor.radius, tuning);
}

export function projectileHitsMove(projectile, from, to, radius, ticks) {
  const steps = Math.max(1, Math.min(ticks, projectile.remainingTicks ?? projectile.lookahead ?? 1));
  let px = projectile.x;
  let py = projectile.y;
  let ax = from.x;
  let ay = from.y;
  for (let i = 0; i < steps; i++) {
    const prevPx = px;
    const prevPy = py;
    const prevAx = ax;
    const prevAy = ay;
    px += projectile.vx * TICK_DT;
    py += projectile.vy * TICK_DT;
    ax += (to.x - from.x) / steps;
    ay += (to.y - from.y) / steps;
    if (
      sweptCircleHitsMovingCircle(
        prevPx,
        prevPy,
        px,
        py,
        projectile.radius,
        prevAx,
        prevAy,
        ax,
        ay,
        radius,
      )
    ) {
      return true;
    }
  }
  return false;
}

export function evaluateCandidate(actor, point, threats, arenaTuning) {
  const probe = { x: point.x, y: point.y, radius: actor.radius };
  let hits = 0;
  let soonest = Infinity;
  for (const threat of threats) {
    let hit = false;
    if (threat.kind === 'projectile') {
      hit = projectileHitsMove(threat, actor, point, actor.radius, threat.lookahead);
    } else {
      hit = threatHitsActor(threat, probe);
    }
    if (hit) {
      hits += 1;
      soonest = Math.min(soonest, threat.remainingTicks);
    }
  }
  const travel = hypot(point.x - actor.x, point.y - actor.y);
  const wall = Math.min(
    point.x - actor.radius,
    point.y - actor.radius,
    arenaTuning.arenaWidth - actor.radius - point.x,
    arenaTuning.arenaHeight - actor.radius - point.y,
  );
  return { hits, soonest, travel, wall, point };
}

export function escapeDirections(actor, threats) {
  const dirs = [];
  for (const threat of threats) {
    if (threat.kind === 'circle') {
      dirs.push({ x: actor.x - threat.targetX, y: actor.y - threat.targetY });
    } else if (threat.kind === 'sector' || threat.kind === 'strike' || threat.kind === 'fan') {
      dirs.push({ x: -threat.dirY, y: threat.dirX });
      dirs.push({ x: threat.dirY, y: -threat.dirX });
      dirs.push({ x: -threat.dirX, y: -threat.dirY });
    } else if (threat.kind === 'projectile') {
      dirs.push({ x: -threat.vy, y: threat.vx });
      dirs.push({ x: threat.vy, y: -threat.vx });
    }
  }
  return dirs;
}

export function chooseSafePoint(actor, threats, state, aiTuning, preferX, preferY) {
  const dirs = [];
  const count = aiTuning.candidateCount;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count;
    dirs.push({ x: Math.cos(angle), y: Math.sin(angle) });
  }
  dirs.push({ x: 0, y: 0 });
  dirs.push(...escapeDirections(actor, threats));
  if (Number.isFinite(preferX) && Number.isFinite(preferY)) {
    dirs.push({ x: preferX - actor.x, y: preferY - actor.y });
  }
  const bounded = dirs.slice(0, Math.max(aiTuning.maxCandidates, dirs.length));
  const speed = state.tuning.runSpeed;
  const remaining = threats.reduce((min, threat) => Math.min(min, threat.remainingTicks || min), aiTuning.threatHorizonTicks);
  const horizon = Math.max(1, aiTuning.threatHorizonTicks, remaining);
  const distance = speed * TICK_DT * horizon;
  let best = null;
  for (const dir of bounded) {
    const point = candidatePoint(actor, dir.x, dir.y, dir.x === 0 && dir.y === 0 ? 0 : distance, state.tuning);
    const scored = evaluateCandidate(actor, point, threats, state.tuning);
    const prefer = Number.isFinite(preferX)
      ? hypot(point.x - preferX, point.y - preferY)
      : 0;
    const rank = scored.hits * 1000 + (scored.hits ? -scored.soonest : 0) + scored.travel * 0.15 + prefer * 0.05 - scored.wall * 0.02;
    if (
      best === null
      || rank < best.rank - 1e-9
      || (Math.abs(rank - best.rank) <= 1e-9 && (point.x < best.point.x - 1e-9 || (Math.abs(point.x - best.point.x) <= 1e-9 && point.y < best.point.y)))
    ) {
      best = { ...scored, rank, dir };
    }
  }
  return best;
}

export function distanceToSafety(actor, threats, state, aiTuning) {
  const best = chooseSafePoint(actor, threats, state, aiTuning, actor.x, actor.y);
  if (!best) return { distance: 0, ticks: 0, safe: true };
  return {
    distance: best.travel,
    ticks: best.travel / Math.max(1e-6, state.tuning.runSpeed) * 60,
    safe: best.hits === 0,
    point: best.point,
  };
}
