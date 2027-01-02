// Pixel landscape for a generated RA-08 layout. Palette follows the Old Footpath.
import {W, H} from './world.mjs';

function sheet(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas;
}

export function paintLandscape(layout) {
  const base = sheet(W, H);
  const c = base.getContext('2d');
  c.fillStyle = '#1d4a38';
  c.fillRect(0, 0, W, H);
  for (let y = 0; y < 180; y += 12) {
    c.fillStyle = y < 60 ? '#7ec4c8' : y < 120 ? '#a8dcc8' : '#d6e8bc';
    c.fillRect(0, y, W, 12);
  }
  c.fillStyle = '#6aa49c';
  for (let i = 0; i < 18; i++) c.fillRect(40 + i * 70, 70 + (i % 3) * 8, 28, 90);
  c.fillStyle = '#245844';
  for (let i = 0; i < 80; i++) c.fillRect((i * 97) % W, 200 + (i * 53) % (H - 220), 3, 2);

  const fillHall = hall => {
    c.fillStyle = '#8d7348';
    c.fillRect(Math.round(hall.x - hall.w / 2), Math.round(hall.y - hall.h / 2), Math.round(hall.w), Math.round(hall.h));
    c.fillStyle = '#c4a471';
    c.fillRect(Math.round(hall.x - hall.w / 2 + 6), Math.round(hall.y - hall.h / 2 + 6), Math.round(hall.w - 12), Math.round(hall.h - 12));
  };
  for (const hall of layout.halls) fillHall(hall);

  for (const room of layout.rooms) {
    c.fillStyle = room.floor === 'ridge' ? '#6d7d62' : '#3f6a45';
    c.fillRect(room.left, room.top, room.w, room.h);
    c.fillStyle = room.floor === 'path' ? '#c4a471' : '#b08958';
    c.fillRect(room.left + 16, room.top + 16, room.w - 32, room.h - 32);
    c.fillStyle = '#8d7348';
    c.fillRect(room.left, room.top, room.w, 8);
    c.fillRect(room.left, room.bottom - 8, room.w, 8);
    c.fillRect(room.left, room.top, 8, room.h);
    c.fillRect(room.right - 8, room.top, 8, room.h);
    if (room.landmark === 'van') {
      c.fillStyle = '#c4622d'; c.fillRect(room.x - 28, room.y - 18, 56, 28);
      c.fillStyle = '#f2d7a2'; c.fillRect(room.x - 16, room.y - 12, 14, 10);
    } else if (room.landmark === 'shelter') {
      c.fillStyle = '#6a5340'; c.fillRect(room.x - 36, room.y - 28, 72, 10);
      c.fillStyle = '#d8c39a'; c.fillRect(room.x - 30, room.y - 18, 60, 22);
    } else if (room.landmark === 'bunker') {
      c.fillStyle = '#6d7568'; c.fillRect(room.x - 40, room.y - 24, 80, 36);
      c.fillStyle = '#1b2421'; c.fillRect(room.x - 12, room.y - 8, 24, 20);
    } else if (room.landmark === 'pump') {
      c.fillStyle = '#7d8680'; c.fillRect(room.x - 34, room.y - 22, 68, 32);
      c.fillStyle = '#9ad0c8'; c.fillRect(room.x - 8, room.y - 8, 16, 8);
    } else if (room.landmark === 'lookout') {
      c.fillStyle = '#d7c39a'; c.fillRect(room.x - 40, room.y - 8, 80, 8);
    }
  }

  for (const hazard of layout.hazards) {
    c.fillStyle = '#68c8b766';
    c.beginPath(); c.ellipse(hazard.x, hazard.y, hazard.r, hazard.r * 0.45, 0, 0, 7); c.fill();
  }

  const items = [];
  for (const room of layout.rooms) {
    for (const [dx, dy] of [[-room.w / 2 - 28, 10], [room.w / 2 + 24, -16]]) {
      const tile = sheet(36, 52);
      const t = tile.getContext('2d');
      t.fillStyle = '#563831'; t.fillRect(16, 28, 5, 22);
      t.fillStyle = '#2f6a3c'; t.fillRect(6, 8, 24, 22);
      t.fillStyle = '#4c8a45'; t.fillRect(10, 4, 16, 12);
      items.push({tile, x: room.x + dx, y: room.y + dy, foot: 48});
    }
  }
  items.sort((a, b) => a.y - b.y);
  return {base, items};
}

export function drawPlant(g, enemy, px, py, warn, time, reduced) {
  const sway = reduced ? 0 : Math.sin(time * 3 + enemy.x) * warn * 2;
  g.save();
  g.translate(px + sway, py);
  g.fillStyle = '#10241ccc';
  g.beginPath(); g.ellipse(0, 4, 16, 5, 0, 0, 7); g.fill();
  if (enemy.kind === 'mimosa') {
    g.fillStyle = '#3f7a38';
    const fold = 16 - warn * 8;
    g.fillRect(-fold, -28, fold * 2, 18);
    g.fillStyle = '#d76b9a';
    g.fillRect(-6, -34, 5, 5); g.fillRect(4, -32, 5, 5);
    if (warn > 0.2) { g.fillStyle = '#fff6cc'; g.fillRect(-10, -30, 2, 4); g.fillRect(8, -28, 2, 4); }
  } else if (enemy.kind === 'pandan') {
    g.fillStyle = '#6b4a32'; g.fillRect(-8, -10, 16, 12);
    g.fillStyle = '#3f8a45';
    const spread = 18 + warn * 8;
    g.fillRect(-spread, -36 - warn * 6, 8, 28);
    g.fillRect(-4, -42 - warn * 8, 8, 34);
    g.fillRect(spread - 8, -34 - warn * 4, 8, 26);
  } else if (enemy.kind === 'pitcher') {
    g.fillStyle = '#3f7a38'; g.fillRect(-3, -18, 6, 18);
    g.fillStyle = '#b4532b';
    g.fillRect(-10 - warn * 3, -40 - warn * 4, 16 + warn * 6, 24 + warn * 4);
    g.fillStyle = '#f0c27a'; g.fillRect(-8, -42 - warn * 4, 12, 4);
  } else {
    g.fillStyle = '#2f6a3c';
    const curl = warn * 10;
    g.fillRect(-20 + curl, -30, 14, 22);
    g.fillRect(6 - curl, -32, 14, 24);
    g.fillRect(-6, -40 + curl, 12, 20);
  }
  g.restore();
}

export function drawBreakable(g, obj, px, py) {
  if (obj.broken) {
    if (!obj.collected) {
      g.fillStyle = obj.drop === 'shell' ? '#f0e2c0' : obj.drop === 'seed' ? '#d7b15a' : '#c4a471';
      g.fillRect(px - 3, py - 3, 6, 6);
    }
    g.fillStyle = obj.kind === 'crate' ? '#8a6236' : obj.kind === 'debris' ? '#8d8680' : '#3f7a38';
    g.fillRect(px - 8, py + 2, 5, 3); g.fillRect(px + 2, py + 3, 6, 2);
    return;
  }
  const hurt = obj.hp < obj.maxHp;
  if (obj.kind === 'crate') {
    g.fillStyle = hurt ? '#8a6236' : '#b8884a';
    g.fillRect(px - 12, py - 16, 24, 18);
    g.fillStyle = '#6a4524'; g.fillRect(px - 12, py - 8, 24, 2);
  } else if (obj.kind === 'debris') {
    g.fillStyle = '#9a948c'; g.fillRect(px - 10, py - 8, 18, 10);
    g.fillStyle = '#6d675f'; g.fillRect(px - 4, py - 12, 10, 6);
  } else {
    g.fillStyle = hurt ? '#2f6a3c' : '#4c8a45';
    g.fillRect(px - 12, py - 18, 24, 16);
    g.fillStyle = '#2a4a28'; g.fillRect(px - 2, py - 6, 4, 8);
  }
}
