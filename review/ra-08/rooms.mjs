// Seeded Serapong rooms from authored templates. Geometry only.
import {PROVISIONAL} from './provisional.mjs';
import {W, H, clearLine} from './world.mjs';

function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEMPLATES = Object.freeze({
  trailhead: {id: 'trailhead', name: 'Trailhead', w: 340, h: 200, floor: 'path'},
  yard: {id: 'yard', name: 'Delivery yard', w: 300, h: 230, floor: 'court', landmark: 'van'},
  shelter: {id: 'shelter', name: 'Rain shelter', w: 300, h: 230, floor: 'court', landmark: 'shelter'},
  bunker: {id: 'bunker', name: 'Hillside bunker', w: 300, h: 230, floor: 'court', landmark: 'bunker'},
  pump: {id: 'pump', name: 'Pump house', w: 300, h: 230, floor: 'court', landmark: 'pump'},
  lookout: {id: 'lookout', name: 'Harbour lookout', w: 320, h: 200, floor: 'ridge', landmark: 'lookout'},
  secret: {id: 'secret', name: 'Side court', w: 220, h: 180, floor: 'court'},
});

// Inspect text is copied from the established Old Footpath landmarks.
export const LANDMARK_TEXT = Object.freeze({
  van: ['Delivery yard', 'A vine has slipped through the steering wheel. The little van is rooted here now.'],
  shelter: ['Rain shelter', 'A faded route map hangs under the eaves. Someone has lined a nest with the missing corner.'],
  bunker: ['Hillside bunker', 'A cool draught slips under the ferns. Somewhere inside, a drop of water falls.'],
  pump: ['Pump house', 'The pipe is cold under your paw. Water still runs beneath the road.'],
  lookout: ['Harbour lookout', 'A white wake curls past the cranes. From here it looks like a single loose thread.'],
});

function room(template, cx, cy, rand) {
  const lobes = [{x: cx, y: cy, rx: template.w / 2, ry: template.h / 2}];
  const extra = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < extra; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = 28 + rand() * 42;
    lobes.push({
      x: cx + Math.cos(ang) * dist,
      y: cy + Math.sin(ang) * dist * 0.78,
      rx: template.w * (0.28 + rand() * 0.16),
      ry: template.h * (0.26 + rand() * 0.16),
    });
  }
  return {
    id: template.id, name: template.name, landmark: template.landmark || null,
    x: cx, y: cy, w: template.w, h: template.h, floor: template.floor,
    left: cx - template.w / 2, right: cx + template.w / 2,
    top: cy - template.h / 2, bottom: cy + template.h / 2,
    lobes,
  };
}

function wall(x, y, w, h) { return [x, y, w, h]; }

function addRoomWalls(blocks, r, gaps) {
  const t = 10;
  const sides = [
    ['n', r.top, true],
    ['s', r.bottom, true],
    ['w', r.left, false],
    ['e', r.right, false],
  ];
  for (const [side, fixed, horizontal] of sides) {
    const cuts = (gaps[side] || []).slice().sort((a, b) => a - b);
    const start = horizontal ? r.left : r.top;
    const end = horizontal ? r.right : r.bottom;
    let cursor = start;
    const spans = [];
    for (const gap of cuts) {
      const open0 = Math.max(start, gap - 28);
      const open1 = Math.min(end, gap + 28);
      if (open0 - cursor > 8) spans.push([cursor, open0]);
      cursor = Math.max(cursor, open1);
    }
    if (end - cursor > 8) spans.push([cursor, end]);
    if (!cuts.length) spans.push([start, end]);
    for (const [a, b] of spans) {
      const mid = (a + b) / 2, half = (b - a) / 2;
      if (horizontal) blocks.push(wall(mid, fixed, half, t));
      else blocks.push(wall(fixed, mid, t, half));
    }
  }
}

function corridor(a, b, bend) {
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const points = [
    [a.x, a.y],
    [a.x + dx * 0.32 + nx * bend, a.y + dy * 0.32 + ny * bend],
    [a.x + dx * 0.68 - nx * bend * 0.55, a.y + dy * 0.68 - ny * bend * 0.55],
    [b.x, b.y],
  ];
  return {
    x, y,
    w: Math.max(56, Math.abs(a.x - b.x)),
    h: Math.max(56, Math.abs(a.y - b.y)),
    width: 68,
    bend,
    points,
  };
}

function nearSegment(x, y, a, b, radius) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len));
  return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)) <= radius;
}

function inLobe(lobe, x, y, pad, seedX, seedY) {
  const nx = (x - lobe.x) / (lobe.rx + pad);
  const ny = (y - lobe.y) / (lobe.ry + pad);
  const ang = Math.atan2(ny, nx);
  const wobble = 0.16 * Math.sin(ang * 3 + seedX * 0.01) + 0.1 * Math.sin(ang * 5 + seedY * 0.02) + 0.06 * Math.sin(ang * 7);
  return nx * nx + ny * ny <= (1 + wobble) ** 2;
}

export function inClearing(layout, x, y, pad = 0) {
  return layout.rooms.some(room => {
    const lobes = room.lobes || [{x: room.x, y: room.y, rx: room.w / 2, ry: room.h / 2}];
    return lobes.some(lobe => {
      const reachX = (lobe.rx + pad) * 1.28;
      const reachY = (lobe.ry + pad) * 1.28;
      if (Math.abs(x - lobe.x) > reachX || Math.abs(y - lobe.y) > reachY) return false;
      return inLobe(lobe, x, y, pad, room.x, room.y);
    });
  });
}

export function roomAt(layout, x, y) {
  let best = null, bestD = 1e9;
  for (const room of layout.rooms) {
    if (!inClearing({rooms: [room], halls: layout.halls || []}, x, y, 10)) continue;
    const d = Math.hypot(x - room.x, y - room.y);
    if (d < bestD) { best = room; bestD = d; }
  }
  return best;
}

export function roadDistance(layout, x, y) {
  const pts = layout.road || [];
  let best = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len));
    best = Math.min(best, Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)));
  }
  return best;
}

export function inTrail(layout, x, y, pad = 0) {
  return layout.halls.some(hall => {
    const radius = (hall.width || 50) / 2 + pad;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of hall.points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    if (x < minX - radius || x > maxX + radius || y < minY - radius || y > maxY + radius) return false;
    for (let i = 1; i < hall.points.length; i++) {
      if (nearSegment(x, y, hall.points[i - 1], hall.points[i], radius)) return true;
    }
    return false;
  });
}

export function inRoad(layout, x, y, pad = 0) {
  return roadDistance(layout, x, y) <= 50 + pad;
}

export function onWalkable(layout, x, y, pad = 0) {
  return inClearing(layout, x, y, pad) || inTrail(layout, x, y, pad) || inRoad(layout, x, y, pad);
}

export function generateLayout(seed = PROVISIONAL.seed) {
  const rand = rng(seed);
  const mirror = rand() > 0.5;
  const secretEast = rand() > 0.5;
  const loopEast = !secretEast;
  const sx = mirror ? -1 : 1;
  const cx = 660;
  const left = cx - 250 * sx;
  const right = cx + 250 * sx;
  const outerLeft = Math.min(left, right);
  const outerRight = Math.max(left, right);

  const jitter = () => (rand() - 0.5) * 34;
  const rooms = [
    room(TEMPLATES.trailhead, cx + jitter() * 0.3, 1380 + jitter() * 0.2, rand),
    room(TEMPLATES.yard, left + jitter(), 1120 + jitter(), rand),
    room(TEMPLATES.shelter, right + jitter(), 1120 + jitter(), rand),
    room(TEMPLATES.bunker, left + jitter(), 780 + jitter(), rand),
    room(TEMPLATES.pump, right + jitter(), 780 + jitter(), rand),
    room(TEMPLATES.lookout, cx + jitter() * 0.4, 420 + jitter() * 0.3, rand),
    room(TEMPLATES.secret, secretEast ? outerRight + 230 : outerLeft - 230, 780 + jitter(), rand),
  ];
  const byId = Object.fromEntries(rooms.map(r => [r.id, r]));
  const road = [
    [cx + (rand() - 0.5) * 18, H - 36],
    [cx + (rand() - 0.5) * 56, 1560],
    [byId.trailhead.x + (rand() - 0.5) * 22, byId.trailhead.y + 8],
    [cx + (mirror ? -78 : 78), 1210],
    [cx + (mirror ? 62 : -62), 980],
    [cx + (mirror ? -48 : 48), 740],
    [byId.lookout.x + (rand() - 0.5) * 26, byId.lookout.y + 12],
    [cx + (rand() - 0.5) * 20, 286],
  ];

  // Main route stays open. The loop and the secret are optional branches.
  const links = [
    ['trailhead', 'yard'], ['trailhead', 'shelter'],
    ['yard', 'bunker'], ['shelter', 'pump'],
    ['bunker', 'lookout'], ['pump', 'lookout'],
    [loopEast ? 'pump' : 'bunker', 'secret'],
    ['yard', 'shelter'],
  ];

  const halls = [];
  for (const [a, b] of links) {
    const A = byId[a], B = byId[b];
    const bend = (rand() > 0.5 ? 1 : -1) * (28 + rand() * 34);
    halls.push(corridor(A, B, bend));
  }

  const blocks = [];
  const layoutSoFar = {rooms, halls, road};
  const open = (x, y) => onWalkable(layoutSoFar, x, y, 2);
  for (let y = 270; y < H; y += 20) {
    let start = null;
    for (let x = 10; x <= W + 10; x += 20) {
      if (x < W && !open(x, y)) {
        if (start === null) start = x - 10;
      } else if (start !== null) {
        const length = x - 10 - start;
        blocks.push([start + length / 2, y, length / 2, 10]);
        start = null;
      }
    }
  }

  const spawn = {x: byId.trailhead.x, y: byId.trailhead.y + 20};
  const exits = [
    {id: 'trailhead', x: byId.trailhead.x, y: byId.trailhead.y + 48},
    {id: 'lookout', x: byId.lookout.x, y: byId.lookout.y - 20},
  ];

  const encounters = [
    {id: 'yard', room: 'yard', variant: 'charge', enemies: [{kind: 'pandan', dx: 42, dy: 52}]},
    {id: 'shelter', room: 'shelter', variant: 'area', enemies: [{kind: 'mimosa', dx: -28, dy: 46}]},
    {id: 'bunker', room: 'bunker', variant: 'burrow', enemies: [{kind: 'fern', dx: 38, dy: 44}]},
    {id: 'pump', room: 'pump', variant: 'ranged', enemies: [{kind: 'pitcher', dx: 28, dy: 42}, {kind: 'mimosa', dx: -46, dy: 58}]},
  ].map(group => {
    const r = byId[group.room];
    return {
      id: group.id, room: group.room, cleared: false, variant: group.variant,
      enemies: group.enemies.map((e, i) => ({
        id: group.id + '-' + i, kind: e.kind, variant: group.variant,
        x: r.x + e.dx, y: r.y + e.dy, hp: 1,
      })),
    };
  });

  const breakables = [
    {id: 'crate-yard', kind: 'crate', room: 'yard', dx: -70, dy: 40, hp: PROVISIONAL.breakableHp.crate, drop: 'wood'},
    {id: 'debris-shelter', kind: 'debris', room: 'shelter', dx: 64, dy: 36, hp: PROVISIONAL.breakableHp.debris, drop: 'shell'},
    {id: 'growth-bunker', kind: 'overgrowth', room: 'bunker', dx: -72, dy: 18, hp: PROVISIONAL.breakableHp.overgrowth, drop: 'fibre'},
    {id: 'crate-loop', kind: 'crate', room: loopEast ? 'pump' : 'bunker', dx: loopEast ? 90 : -90, dy: 0, hp: 1, drop: 'wood', shortcut: true},
    {id: 'growth-secret', kind: 'overgrowth', room: 'secret', dx: 0, dy: 20, hp: 2, drop: 'seed'},
  ].map(item => {
    const r = byId[item.room];
    return {...item, x: r.x + item.dx, y: r.y + item.dy, radius: 12, maxHp: item.hp, broken: false, collected: false};
  });

  const nodes = [
    {id: 'yard-wood', room: 'yard', dx: 48, dy: 50, material: 'wood', quantity: 1, weight: 1},
    {id: 'shelter-fibre', room: 'shelter', dx: -40, dy: 46, material: 'fibre', quantity: 1, weight: 1},
    {id: 'pump-shell', room: 'pump', dx: -50, dy: 40, material: 'shell', quantity: 1, weight: 1},
    {id: 'lookout-seed', room: 'lookout', dx: 36, dy: 20, material: 'seed', quantity: 1, weight: 1},
  ].map(n => {
    const r = byId[n.room];
    return {id: n.id, x: r.x + n.dx, y: r.y + n.dy, material: n.material, quantity: n.quantity, weight: n.weight};
  });

  const hazards = [
    {id: 'wet-shelter', x: byId.shelter.x - 20, y: byId.shelter.y + 70, r: 28},
    {id: 'wet-pump', x: byId.pump.x + 10, y: byId.pump.y + 64, r: 26},
  ];

  const rescue = {
    id: PROVISIONAL.injured.id,
    x: byId.trailhead.x + 62, y: byId.trailhead.y + 36,
    carriedBy: null, extracted: false,
  };

  const sites = rooms.filter(r => r.landmark).map(r => {
    const [name, note] = LANDMARK_TEXT[r.landmark];
    return {id: r.landmark, x: r.x, y: r.y - 36, name, note, room: r.id};
  });

  const layout = {
    seed: String(seed), mirror, rooms, halls, road, blocks, spawn, exits, encounters,
    breakables, nodes, hazards, rescue, sites, secretId: 'secret',
  };
  settleEncounters(layout);
  return layout;
}

function blockedAt(blocks, x, y) {
  return blocks.some(([bx, by, w, h]) => Math.abs(bx - x) < w + 9 && Math.abs(by - y) < h + 7);
}

function settleEncounters(layout) {
  const blocks = solidBlocks(layout);
  for (const group of layout.encounters) {
    const site = layout.sites.find(s => s.room === group.room);
    for (const enemy of group.enemies) {
      const clear = !blockedAt(blocks, enemy.x, enemy.y)
        && inClearing(layout, enemy.x, enemy.y, -8)
        && layout.breakables.every(prop => Math.hypot(enemy.x - prop.x, enemy.y - prop.y) > 36)
        && (!site || Math.hypot(enemy.x - site.x, enemy.y - site.y) > 48);
      if (clear) continue;
      let placed = false;
      for (let radius = 12; radius <= 88 && !placed; radius += 8) {
        for (let i = 0; i < 16; i++) {
          const x = enemy.x + Math.cos(i * Math.PI / 8) * radius;
          const y = enemy.y + Math.sin(i * Math.PI / 8) * radius;
          if (blockedAt(blocks, x, y) || !inClearing(layout, x, y, -8)) continue;
          if (layout.breakables.some(prop => Math.hypot(x - prop.x, y - prop.y) <= 36)) continue;
          if (site && Math.hypot(x - site.x, y - site.y) <= 48) continue;
          enemy.x = x;
          enemy.y = y;
          placed = true;
          break;
        }
      }
    }
  }
}

export function solidBlocks(layout, broken = []) {
  const gone = new Set(broken);
  const props = layout.breakables.filter(b => !b.broken && !gone.has(b.id)).map(b => [b.x, b.y, 14, 12]);
  return layout.blocks.concat(props);
}

export function walkable(layout, x, y, blocks) {
  if (x < 48 || x > W - 48 || y < 280 || y > H - 56) return false;
  return !blockedAt(blocks, x, y);
}

export function routeOpen(layout, blocks, from, to) {
  const step = 16;
  const cols = Math.ceil(W / step), rows = Math.ceil(H / step);
  const key = (x, y) => x + ',' + y;
  const start = {x: Math.round(from.x / step), y: Math.round(from.y / step)};
  const goal = {x: Math.round(to.x / step), y: Math.round(to.y / step)};
  const seen = new Set([key(start.x, start.y)]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    if (Math.abs(cur.x - goal.x) <= 1 && Math.abs(cur.y - goal.y) <= 1) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(key(nx, ny))) continue;
      const wx = nx * step, wy = ny * step;
      if (!walkable(layout, wx, wy, blocks)) continue;
      seen.add(key(nx, ny));
      queue.push({x: nx, y: ny});
    }
  }
  return false;
}

export function exitsReachable(layout, broken = []) {
  const blocks = solidBlocks(layout, broken);
  return layout.exits.every(exit => routeOpen(layout, blocks, layout.spawn, exit))
    && routeOpen(layout, blocks, layout.spawn, layout.rescue);
}

export function entranceClear(layout) {
  return layout.encounters.every(group => group.enemies.every(enemy => {
    const box = layout.rooms.find(r => r.id === (group.room || group.id));
    if (!box) return false;
    const nearDoor = enemy.x < box.left + 36 || enemy.x > box.right - 36 || enemy.y < box.top + 36 || enemy.y > box.bottom - 36;
    return !nearDoor && inClearing(layout, enemy.x, enemy.y, -8) && !blockedAt(solidBlocks(layout), enemy.x, enemy.y);
  }));
}

export function lineOpen(a, b, blocks) { return clearLine(a, b, blocks); }
