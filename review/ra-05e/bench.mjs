// Rootbound After - RA-05E reproducible simulation benchmark.
// Wall-clock timing lives only in this script. The simulation itself stays
// deterministic and does not read clocks.

import { createArena, stepArena } from './arena.mjs';
import { demoEncounterConfig, PRACTICE_MOVEMENT } from './fixtures.mjs';

function timeScenario(name, config, ticks, inputAt) {
  let state = createArena(config);
  const start = process.hrtime.bigint();
  for (let i = 0; i < ticks; i++) {
    state = stepArena(state, inputAt(i, state)).state;
    if (state.outcome) state = createArena(config);
  }
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  return {
    name,
    ticks,
    elapsedMs,
    msPerTick: elapsedMs / ticks,
    hzBudget: 1000 / 60,
  };
}

const shared = {
  seed: 'ra-05e-bench',
  startingFocus: 1,
  tuning: { arenaWidth: 300, arenaHeight: 260, ...PRACTICE_MOVEMENT },
};

const pair = timeScenario(
  'one-player-one-companion-two-enemies',
  demoEncounterConfig({ seed: 'ra-05e-bench' }),
  600,
  (i) => ({ moveX: Math.sin(i / 19), moveY: Math.cos(i / 23) * 0.4, attackHeld: i % 17 === 0 }),
);

const four = timeScenario(
  'four-party-four-enemies',
  {
    ...shared,
    party: [
      { id: 'hero', species: 'cat', maxHp: 36, hp: 36, attack: 10, defense: 2, speed: 14, x: 80, y: 200 },
      { id: 'kaya', species: 'cat', maxHp: 34, hp: 34, attack: 10, defense: 2, speed: 15, x: 130, y: 210 },
      { id: 'pip', species: 'cat', maxHp: 29, hp: 29, attack: 11, defense: 1, speed: 17, x: 180, y: 210 },
      { id: 'kopi', species: 'cat', maxHp: 40, hp: 40, attack: 9, defense: 3, speed: 12, x: 230, y: 200 },
    ],
    enemies: [
      { kind: 'mimosa', id: 'm1', x: 70, y: 50 },
      { kind: 'pandan', id: 'p1', x: 120, y: 50 },
      { kind: 'pitcher', id: 'c1', x: 180, y: 50 },
      { kind: 'fern', id: 'f1', x: 230, y: 50 },
    ],
  },
  600,
  (i) => ({ moveX: Math.sin(i / 15), moveY: -0.2, attackHeld: i % 19 === 0, guardPressed: i % 53 === 0 }),
);

const overlap = timeScenario(
  'overlapping-telegraphs-and-projectiles',
  {
    ...shared,
    enemyTuning: { enemyIdleTicks: 0, attackStaggerTicks: 0, fernTelegraphTicks: 8 },
    party: [
      { id: 'hero', species: 'cat', maxHp: 360, hp: 360, attack: 10, defense: 2, speed: 14, x: 150, y: 180 },
      { id: 'kaya', species: 'cat', maxHp: 340, hp: 340, attack: 10, defense: 2, speed: 15, x: 170, y: 190 },
    ],
    enemies: [
      { kind: 'mimosa', id: 'm1', x: 120, y: 70 },
      { kind: 'pandan', id: 'p1', x: 150, y: 60 },
      { kind: 'pitcher', id: 'c1', x: 180, y: 70 },
      { kind: 'fern', id: 'f1', x: 150, y: 40 },
    ],
  },
  600,
  (i) => ({ moveX: Math.sin(i / 11) * 0.5, moveY: Math.cos(i / 13) * 0.3 }),
);

const rows = [pair, four, overlap];
for (const row of rows) {
  console.log(
    `${row.name}: ${row.msPerTick.toFixed(4)} ms/tick over ${row.ticks} ticks (${row.elapsedMs.toFixed(2)} ms total; 60 Hz budget ${row.hzBudget.toFixed(3)} ms)`,
  );
}
console.log('Machine caveat: timings are from this Cloud Agent VM and will vary on device hardware.');
