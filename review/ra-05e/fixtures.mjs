// Rootbound After - RA-05E demonstration fixtures.
// Starting Focus 1 is an explicit playtest fixture only. Character statistics
// match the established Freddie and Kaya records.

export const FREDDIE = Object.freeze({
  id: 'hero',
  name: 'Freddie',
  species: 'cat',
  hp: 36,
  maxHp: 36,
  attack: 10,
  defense: 2,
  speed: 14,
});

export const KAYA = Object.freeze({
  id: 'kaya',
  name: 'Kaya',
  species: 'cat',
  hp: 34,
  maxHp: 34,
  attack: 10,
  defense: 2,
  speed: 15,
});

export const PRACTICE_MOVEMENT = Object.freeze({
  walkSpeed: 96.6,
  runSpeed: 179.4,
});

export function demoParty(overrides = {}) {
  return [
    { ...FREDDIE, x: 120, y: 200, ...(overrides.hero ?? {}) },
    { ...KAYA, x: 180, y: 200, ...(overrides.kaya ?? {}) },
  ];
}

export function demoEncounterConfig(overrides = {}) {
  return {
    seed: 'ra-05e-demo',
    startingFocus: 1,
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      ...(overrides.tuning ?? {}),
    },
    party: overrides.party ?? demoParty(),
    enemies: overrides.enemies ?? [
      { kind: 'mimosa', id: 'mimosa-0', x: 110, y: 70 },
      { kind: 'pandan', id: 'pandan-0', x: 190, y: 70 },
    ],
    playerId: 'hero',
    tactics: { hero: 'balanced', kaya: 'balanced' },
    ...overrides,
    tuning: {
      arenaWidth: 300,
      arenaHeight: 260,
      ...PRACTICE_MOVEMENT,
      ...(overrides.tuning ?? {}),
    },
  };
}
