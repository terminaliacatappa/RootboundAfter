// Rootbound After - RA-05C snapshot compatibility.
// Valid RA-05A version 1 Mimosa snapshots upgrade into the variety schema.
// Production saves and checkpoints are not modified.

import { restoreArena as restoreRa05a } from '../ra-05a/arena.mjs';
import { mergeVarietyTuning, VARIETY_VERSION } from './tuning.mjs';
import { enrichMimosaTelegraph } from './telegraph.mjs';

function clone(value) {
  return structuredClone(value);
}

export function isRa05aSnapshot(snapshot) {
  return snapshot && snapshot.version === 1 && snapshot.enemyVariety !== true;
}

export function adaptRa05aSnapshot(snapshot) {
  const restored = restoreRa05a(snapshot);
  const next = clone(restored);
  next.version = VARIETY_VERSION;
  next.enemyVariety = true;
  next.projectiles = [];
  next.nextProjectileId = 1;
  next.nextAttackId = 1;
  next.enemyTuning = mergeVarietyTuning(null);
  next.enemies = next.enemies.map((enemy, index) => {
    const upgraded = {
      ...enemy,
      kind: 'mimosa',
      attackId: enemy.telegraph ? `atk-${index + 1}` : null,
    };
    if (upgraded.telegraph) {
      enrichMimosaTelegraph(upgraded, upgraded.attackId);
      next.nextAttackId = Math.max(next.nextAttackId, index + 2);
    }
    return upgraded;
  });
  return next;
}
