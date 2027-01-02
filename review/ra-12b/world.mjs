// RA-08 map bounds. Movement matches the footpath walker footprint.
export const W = 1320;
export const H = 3080;
export const clamp = (v, l, h) => Math.min(h, Math.max(l, v));

function blocked(p, blocks) {
  return blocks.some(([x, y, w, h]) => Math.abs(x - p.x) < w + 9 && Math.abs(y - p.y) < h + 7);
}

function slide(p, dx, dy, blocks, order) {
  const next = {x: p.x, y: p.y};
  for (const axis of order) {
    const old = next[axis];
    next[axis] = axis === 'x' ? clamp(old + dx, 40, W - 40) : clamp(old + dy, 260, H - 45);
    if (blocked(next, blocks)) next[axis] = old;
  }
  return next;
}

export function move(p, dx, dy, blocks) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4));
  for (let n = 0; n < steps; n++) {
    const sx = dx / steps, sy = dy / steps;
    const xy = slide(p, sx, sy, blocks, ['x', 'y']);
    const yx = slide(p, sx, sy, blocks, ['y', 'x']);
    const pick = Math.hypot(yx.x - p.x, yx.y - p.y) > Math.hypot(xy.x - p.x, xy.y - p.y) ? yx : xy;
    p.x = pick.x; p.y = pick.y;
  }
}

export function view(w, h) {
  const scale = Math.max(Math.min(w, h) / 360, w / 680, h / 710);
  return {width: Math.round(w / scale), height: Math.round(h / scale)};
}

export function follow(cam, p, w, h, dt) {
  const mix = 1 - Math.exp(-dt * 9);
  cam.x += (clamp(p.x - w * 0.5, 0, Math.max(0, W - w)) - cam.x) * mix;
  cam.y += (clamp(p.y - h * 0.54, 0, Math.max(0, H - h)) - cam.y) * mix;
}

export function clearLine(a, b, blocks) {
  return !blocks.some(([x, y, w, h]) => {
    let low = 0, high = 1;
    for (const [origin, delta, min, max] of [
      [a.x, b.x - a.x, x - w, x + w], [a.y, b.y - a.y, y - h, y + h],
    ]) {
      if (!delta) { if (origin < min || origin > max) return false; continue; }
      const t = (min - origin) / delta, u = (max - origin) / delta;
      low = Math.max(low, Math.min(t, u));
      high = Math.min(high, Math.max(t, u));
      if (low > high) return false;
    }
    return true;
  });
}

