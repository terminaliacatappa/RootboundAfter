// Cover and pursuit on the RA-08 map. Uses RA-08 movement bounds.
import {move, clearLine} from './world.mjs';
import {TICK_DT} from '../ra-05a/tuning.mjs';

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
      const dx = target.x - enemy.x, dy = target.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      const step = Math.min(speed * TICK_DT, d);
      move(enemy, dx / d * step, dy / d * step, blocks);
      return true;
    },
  };
}
