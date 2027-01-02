// Seeded Serapong rooms from authored templates. Geometry only.
import {PROVISIONAL} from './provisional.mjs';
import {W, H, move, clearLine} from './world.mjs';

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
  yard: {id: 'yard', name: 'The old footpath', w: 300, h: 230, floor: 'court', landmark: 'van'},
  shelter: {id: 'shelter', name: 'Rain shelter', w: 300, h: 230, floor: 'court', landmark: 'shelter'},
  bunker: {id: 'bunker', name: 'Hillside bunker', w: 300, h: 230, floor: 'court', landmark: 'bunker'},
  pump: {id: 'pump', name: 'Pump house', w: 300, h: 230, floor: 'court', landmark: 'pump'},
  lookout: {id: 'lookout', name: 'Harbour lookout', w: 320, h: 200, floor: 'ridge', landmark: 'lookout'},
  secret: {id: 'secret', name: 'Side court', w: 220, h: 180, floor: 'court'},
});

// Inspect text is copied from the established Old Footpath landmarks.
export const LANDMARK_TEXT = Object.freeze({
  van: ['The old footpath', 'A vine has slipped through the steering wheel. The little van is rooted here now.'],
  shelter: ['Rain shelter', 'A faded route map hangs under the eaves. Someone has lined a nest with the missing corner.'],
  bunker: ['Hillside bunker', 'A cool draught slips under the ferns. Somewhere inside, a drop of water falls.'],
  pump: ['Pump house', 'The pipe is cold under your paw. Water still runs beneath the road.'],
  lookout: ['Harbour lookout', 'A white wake curls past the cranes. From here it looks like a single loose thread.'],
});

function room(template, cx, cy) {
  return {
    id: template.id, name: template.name, landmark: template.landmark || null,
    x: cx, y: cy, w: template.w, h: template.h, floor: template.floor,
    left: cx - template.w / 2, right: cx + template.w / 2,
    top: cy - template.h / 2, bottom: cy + template.h / 2,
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

function corridor(a, b) {
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  return {
    x, y,
    w: Math.max(56, Math.abs(a.x - b.x)),
    h: Math.max(56, Math.abs(a.y - b.y)),
  };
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

  const rooms = [
    room(TEMPLATES.trailhead, cx, 1380),
    room(TEMPLATES.yard, left, 1120),
    room(TEMPLATES.shelter, right, 1120),
    room(TEMPLATES.bunker, left, 780),
    room(TEMPLATES.pump, right, 780),
    room(TEMPLATES.lookout, cx, 420),
    room(TEMPLATES.secret, secretEast ? outerRight + 230 : outerLeft - 230, 780),
  ];
  const byId = Object.fromEntries(rooms.map(r => [r.id, r]));

  // Main route stays open. The loop and the secret are optional branches.
  const links = [
    ['trailhead', 'yard'], ['trailhead', 'shelter'],
    ['yard', 'bunker'], ['shelter', 'pump'],
    ['bunker', 'lookout'], ['pump', 'lookout'],
    [loopEast ? 'pump' : 'bunker', 'secret'],
    ['yard', 'shelter'],
  ];

  const gaps = Object.fromEntries(rooms.map(r => [r.id, {n: [], s: [], e: [], w: []}]));
  const halls = [];
  for (const [a, b] of links) {
    const A = byId[a], B = byId[b];
    halls.push(corridor(A, B));
    if (Math.abs(A.x - B.x) > Math.abs(A.y - B.y)) {
      const doorY = (A.y + B.y) / 2;
      gaps[a][A.x < B.x ? 'e' : 'w'].push(doorY);
      gaps[b][B.x < A.x ? 'e' : 'w'].push(doorY);
    } else {
      const doorX = (A.x + B.x) / 2;
      gaps[a][A.y < B.y ? 's' : 'n'].push(doorX);
      gaps[b][B.y < A.y ? 's' : 'n'].push(doorX);
    }
  }

  const blocks = [];
  for (const r of rooms) addRoomWalls(blocks, r, gaps[r.id]);

  const spawn = {x: cx, y: 1400};
  const exits = [
    {id: 'trailhead', x: cx, y: 1428},
    {id: 'lookout', x: cx, y: 400},
  ];

  const encounters = [
    {id: 'yard', room: 'yard', variant: 'charge', enemies: [{kind: 'pandan', dx: 0, dy: -20}]},
    {id: 'shelter', room: 'shelter', variant: 'area', enemies: [{kind: 'mimosa', dx: 10, dy: -16}]},
    {id: 'bunker', room: 'bunker', variant: 'burrow', enemies: [{kind: 'fern', dx: -8, dy: -12}]},
    {id: 'pump', room: 'pump', variant: 'ranged', enemies: [{kind: 'pitcher', dx: 16, dy: -8}, {kind: 'mimosa', dx: -36, dy: 24}]},
  ].map(group => {
    const r = byId[group.room];
    return {
      id: group.id, cleared: false, variant: group.variant,
      enemies: group.enemies.map((e, i) => ({
        id: group.id + '-' + i, kind: e.kind, variant: group.variant,
        x: r.x + e.dx, y: r.y + e.dy, hp: 1,
      })),
    };
  });

  const breakables = [
    {id: 'crate-yard', kind: 'crate', room: 'yard', dx: -70, dy: 40, hp: PROVISIONAL.breakableHp.crate, drop: 'wood'},
    {id: 'debris-shelter', kind: 'debris', room: 'shelter', dx: 64, dy: 36, hp: PROVISIONAL.breakableHp.debris, drop: 'shell'},
    {id: 'growth-bunker', kind: 'overgrowth', room: 'bunker', dx: 58, dy: 48, hp: PROVISIONAL.breakableHp.overgrowth, drop: 'fibre'},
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
    x: byId.trailhead.x + 48, y: byId.trailhead.y - 8,
    carriedBy: null, extracted: false,
  };

  const sites = rooms.filter(r => r.landmark).map(r => {
    const [name, note] = LANDMARK_TEXT[r.landmark];
    return {id: r.landmark, x: r.x, y: r.y - 36, name, note, room: r.id};
  });

  return {
    seed: String(seed), mirror, rooms, halls, blocks, spawn, exits, encounters,
    breakables, nodes, hazards, rescue, sites, secretId: 'secret',
  };
}

export function solidBlocks(layout, broken = []) {
  const gone = new Set(broken);
  const props = layout.breakables.filter(b => !b.broken && !gone.has(b.id)).map(b => [b.x, b.y, 14, 12]);
  return layout.blocks.concat(props);
}

export function walkable(layout, x, y, blocks) {
  if (x < 48 || x > W - 48 || y < 280 || y > H - 56) return false;
  const p = {x, y};
  move(p, 0, 0, blocks);
  return p.x === x && p.y === y;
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
    const room = layout.rooms.find(r => r.id === group.id || r.id === group.room);
    const host = layout.rooms.find(r => Math.hypot(r.x - enemy.x, r.y - enemy.y) < Math.max(r.w, r.h));
    const box = host || room;
    if (!box) return false;
    const nearDoor = enemy.x < box.left + 36 || enemy.x > box.right - 36 || enemy.y < box.top + 36 || enemy.y > box.bottom - 36;
    return !nearDoor;
  }));
}

export function lineOpen(a, b, blocks) { return clearLine(a, b, blocks); }
