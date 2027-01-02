// Body-led combat poses. No detached slash strokes and no sprite displacement.
const clamp = (v, l, h) => Math.min(h, Math.max(l, v));

export function createAnim() {
  return {swings: new Map(), hurts: new Map(), impacts: []};
}

export function applyEvents(anim, events, tick) {
  for (const e of events || []) {
    if (e.type === 'attack-start') {
      anim.swings.set(e.actorId, {start: e.tick ?? tick, facingX: e.facingX, facingY: e.facingY, hit: false, miss: false, hitTick: null, missTick: null});
    } else if (e.type === 'attack-hit' || e.type === 'break') {
      const swing = anim.swings.get(e.actorId);
      if (swing && !swing.hit) { swing.hit = true; swing.hitTick = e.tick ?? tick; }
      if (e.type === 'attack-hit') anim.impacts.push({kind: 'hit', tick: e.tick ?? tick, x: e.x, y: e.y});
    } else if (e.type === 'attack-miss') {
      const swing = anim.swings.get(e.actorId);
      if (swing && !swing.hit) { swing.miss = true; swing.missTick = e.tick ?? tick; }
    } else if (e.type === 'damage') {
      anim.hurts.set(e.targetId, {tick: e.tick ?? tick});
    }
  }
  anim.impacts = anim.impacts.filter(i => tick - i.tick < 8);
  for (const [id, swing] of anim.swings) if (tick - swing.start > 22) anim.swings.delete(id);
  return anim;
}

export function swingPose(swing, tick, swatDur, reduced = false) {
  if (!swing) return null;
  const age = tick - swing.start;
  if (age < 0 || age > 22) return null;
  const ease = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const load = ease(age / 5);
  const drive = ease((age - 5) / 3);
  const impact = swing.hitTick ?? swing.start + 7;
  const since = tick - impact;
  const settle = ease((age - (swing.hit ? 10 : 12)) / 8);
  const compression = load * (1 - drive);
  const extension = drive * (1 - settle);
  const recoil = swing.hit ? Math.sin(Math.PI * clamp(since / 6, 0, 1)) : 0;
  const strength = reduced ? 0.3 : 1;
  const phase = age < 5 ? 'anticipate' : age < 7 ? 'smear' : age >= 14 ? 'recover' : swing.hit ? (since < 3 ? 'hit' : 'follow') : swing.miss ? 'whiff' : 'swing';
  const t = 0.18 * load + 0.3 * drive + 0.42 * ease((age - 12) / 8);
  return {
    clip: swing.miss && age >= 7 && age < 14 ? 'Pounce' : 'Swat',
    time: swatDur * t,
    phase,
    squash: 1 + strength * (-0.1 * compression + 0.05 * extension - 0.06 * recoil),
    lean: strength * (-0.08 * compression + 0.1 * extension - 0.05 * recoil),
    spark: swing.hit && since >= 0 && since < 4,
    whiff: swing.miss && age >= 7 && age < 13,
  };
}

export function plantWarning(kind, telegraph, reduced = false) {
  if (!telegraph) return {warn: 0};
  const warn = 1 - (telegraph.remainingTicks ?? 0) / Math.max(1, telegraph.totalTicks || 36);
  return {warn: reduced ? warn * 0.55 : warn, kind};
}

export function strikeYaw(face, fy, fallback = -30) {
  if (Math.hypot(face, fy) < 0.001) return fallback;
  return -Math.atan2(face, fy) * 180 / Math.PI + 22 * fy * (face < -0.15 ? 1 : -1);
}
