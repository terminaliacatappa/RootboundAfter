// Cover and pursuit on the RA-08 map. Uses RA-08 movement bounds.
import {move, clearLine, W, H} from './world.mjs';
import {TICK_DT} from '../ra-05a/tuning.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function first(blocks, a, b, px = 0, py = px) {
  let hit = null, best = Infinity;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const box of blocks) {
    const x = box[0] - a.x, y = box[1] - a.y, w = box[2] + px, h = box[3] + py;
    if (Math.abs(x) > w + Math.abs(dx) || Math.abs(y) > h + Math.abs(dy)) continue;
    if ((!dx && Math.abs(x) > w) || (!dy && Math.abs(y) > h)) continue;
    const x1 = dx ? (x - w) / dx : 0, x2 = dx ? (x + w) / dx : 1;
    const y1 = dy ? (y - h) / dy : 0, y2 = dy ? (y + h) / dy : 1;
    const entry = Math.max(0, Math.min(x1, x2), Math.min(y1, y2));
    if (entry < best && entry <= Math.min(1, Math.max(x1, x2), Math.max(y1, y2))) {
      best = entry;
      hit = box;
    }
  }
  return hit;
}

const obstacle = (blocks, a, b) => first(blocks, a, b, 8.99, 6.99);

function waypoint(start, goal, blocks) {
  const open = [{p: start, cost: 0, estimate: distance(start, goal)}];
  const costs = new Map();
  for (let count = 0; open.length && count < 20; count++) {
    open.sort((a, b) => a.estimate - b.estimate);
    const node = open.shift();
    if (!obstacle(blocks, node.p, goal)) return node.via;
    const [cx, cy, w, h] = obstacle(blocks, node.p, goal);
    for (const x of [cx - w - 11, cx + w + 11]) for (const y of [cy - h - 9, cy + h + 9]) {
      if (x < 40 || x > W - 40 || y < 260 || y > H - 45) continue;
      const p = {x, y}, cost = node.cost + distance(node.p, p), key = x + ',' + y;
      if (cost >= (costs.get(key) ?? Infinity) || obstacle(blocks, node.p, p)) continue;
      costs.set(key, cost);
      open.push({p, cost, estimate: cost + distance(p, goal), via: node.via ?? p});
    }
  }
  return null;
}

export function createTerrain(blocks) {
  return {
    blocked: (a, b) => !clearLine(a, b, blocks),
    constrain(actor, x, y) {
      const p = {x, y};
      move(p, actor.x - x, actor.y - y, blocks);
      Object.assign(actor, p);
    },
    pursue(enemy, target, speed) {
      if (clearLine(enemy, target, blocks)) return false;
      const p = waypoint(enemy, target, blocks);
      if (!p) return true;
      const d = distance(enemy, p);
      if (d > 0) {
        enemy.facingX = (p.x - enemy.x) / d;
        enemy.facingY = (p.y - enemy.y) / d;
        const step = Math.min(speed * TICK_DT, d);
        move(enemy, enemy.facingX * step, enemy.facingY * step, blocks);
      }
      return true;
    },
  };
}

