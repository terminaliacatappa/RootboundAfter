// Rootbound After - RA-05C deterministic attack geometry.
// Hit tests and telegraph measurements share these functions so the warning
// and the damaging area stay identical. No renderer lives here.

const AIM_EPSILON = 1e-8;

export function hypot(x, y) {
  return Math.hypot(x, y);
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalize(x, y) {
  const mag = hypot(x, y);
  if (mag <= AIM_EPSILON) return { x: 0, y: 1, mag: 0 };
  return { x: x / mag, y: y / mag, mag };
}

export function angleOf(x, y) {
  return Math.atan2(y, x);
}

export function angleDelta(a, b) {
  let delta = a - b;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function rotate(x, y, radians) {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return { x: x * c - y * s, y: x * s + y * c };
}

export function circleHitsCircle(ax, ay, ar, bx, by, br) {
  return hypot(bx - ax, by - ay) <= ar + br + 1e-12;
}

export function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lengthSq = abx * abx + aby * aby;
  if (lengthSq <= AIM_EPSILON) return { x: ax, y: ay, t: 0 };
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lengthSq, 0, 1);
  return { x: ax + abx * t, y: ay + aby * t, t };
}

export function circleHitsSegment(cx, cy, cr, ax, ay, bx, by) {
  const closest = closestPointOnSegment(cx, cy, ax, ay, bx, by);
  return hypot(cx - closest.x, cy - closest.y) <= cr + 1e-12;
}

// Mimosa Thorn: circle centred on the locked target position.
export function circleHitsTarget(originX, originY, radius, target) {
  return hypot(target.x - originX, target.y - originY) <= target.radius + radius + 1e-12;
}

// Pandan Blade: sector from the attacker, locked facing, expanded by the
// target circle so the warning matches the damaging area.
export function circleHitsSector(target, originX, originY, dirX, dirY, range, halfAngle) {
  const dx = target.x - originX;
  const dy = target.y - originY;
  const dist = hypot(dx, dy);
  if (dist <= target.radius + 1e-12) return true;
  if (dist > range + target.radius + 1e-12) return false;
  const facing = normalize(dirX, dirY);
  if (facing.mag <= AIM_EPSILON) return false;
  const delta = Math.abs(angleDelta(angleOf(dx, dy), angleOf(facing.x, facing.y)));
  if (delta <= halfAngle) return true;
  // Outside the angular span the closest point is on a finite radial edge.
  // A tangent to the infinite ray can land beyond the tip of the blade.
  const offset = delta - halfAngle;
  const along = clamp(dist * Math.cos(offset), 0, range);
  return hypot(dist * Math.cos(offset) - along, dist * Math.sin(offset)) <= target.radius + 1e-12;
}

// Pitcher Drain: capsule along the locked direction.
export function circleHitsStrike(target, originX, originY, dirX, dirY, range, width) {
  const facing = normalize(dirX, dirY);
  const endX = originX + facing.x * range;
  const endY = originY + facing.y * range;
  return circleHitsSegment(
    target.x,
    target.y,
    target.radius + width / 2,
    originX,
    originY,
    endX,
    endY,
  );
}

export function fanDirections(dirX, dirY, count, spreadRadians) {
  const facing = normalize(dirX, dirY);
  const rays = [];
  if (count <= 1) {
    rays.push({
      dirX: facing.x,
      dirY: facing.y,
      angle: angleOf(facing.x, facing.y),
      offset: 0,
    });
    return rays;
  }
  const start = -spreadRadians / 2;
  const step = spreadRadians / (count - 1);
  for (let i = 0; i < count; i++) {
    const offset = start + step * i;
    const rotated = rotate(facing.x, facing.y, offset);
    const unit = normalize(rotated.x, rotated.y);
    rays.push({
      dirX: unit.x,
      dirY: unit.y,
      angle: angleOf(unit.x, unit.y),
      offset,
    });
  }
  return rays;
}

export function sweptCircleHitsMovingCircle(
  projPrevX,
  projPrevY,
  projNowX,
  projNowY,
  projRadius,
  targetPrevX,
  targetPrevY,
  targetNowX,
  targetNowY,
  targetRadius,
) {
  const relPrevX = projPrevX - targetPrevX;
  const relPrevY = projPrevY - targetPrevY;
  const relNowX = projNowX - targetNowX;
  const relNowY = projNowY - targetNowY;
  return circleHitsSegment(
    0,
    0,
    projRadius + targetRadius,
    relPrevX,
    relPrevY,
    relNowX,
    relNowY,
  );
}

export function projectileOutOfBounds(projectile, tuning) {
  const margin = projectile.radius;
  return (
    projectile.x < -margin
    || projectile.y < -margin
    || projectile.x > tuning.arenaWidth + margin
    || projectile.y > tuning.arenaHeight + margin
  );
}

export function telegraphHitsTarget(telegraph, target) {
  if (!telegraph || !target) return false;
  if (telegraph.shape === 'circle') {
    return circleHitsTarget(telegraph.targetX, telegraph.targetY, telegraph.radius, target);
  }
  if (telegraph.shape === 'sector') {
    return circleHitsSector(
      target,
      telegraph.originX,
      telegraph.originY,
      telegraph.dirX,
      telegraph.dirY,
      telegraph.range,
      telegraph.halfAngle,
    );
  }
  if (telegraph.shape === 'strike') {
    return circleHitsStrike(
      target,
      telegraph.originX,
      telegraph.originY,
      telegraph.dirX,
      telegraph.dirY,
      telegraph.range,
      telegraph.width,
    );
  }
  if (telegraph.shape === 'fan') {
    return false;
  }
  return false;
}
