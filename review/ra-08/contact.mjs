// Shared world-space strike test for exploration and combat.
// Facing, reach, arc and solid cover. One object records each swing id.
import {PROVISIONAL_TUNING as tuning} from '../ra-05a/tuning.mjs';
import {clearLine} from './world.mjs';

export function inReach(actor, target, reach) {
  const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
  return dist <= (actor.radius || 12) + (target.radius || 10) + reach;
}

export function inArc(actor, target, arc = tuning.attackArcRadians) {
  const dx = target.x - actor.x, dy = target.y - actor.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1e-6) return true;
  const mag = Math.hypot(actor.facingX, actor.facingY);
  if (mag <= 1e-6) return false;
  const dot = (dx / dist) * (actor.facingX / mag) + (dy / dist) * (actor.facingY / mag);
  return Math.acos(Math.min(1, Math.max(-1, dot))) <= arc / 2 + 1e-12;
}

export function strikeHits(actor, target, blocks, reach) {
  if (!inReach(actor, target, reach) || !inArc(actor, target)) return false;
  return clearLine(actor, target, blocks);
}

export function swingKey(actorId, swingId) {
  return actorId + ':' + swingId;
}
