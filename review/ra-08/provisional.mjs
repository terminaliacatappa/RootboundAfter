// RA-08 provisional decisions. Every value here is reversible and is not a
// permanent design lock. Owner decisions are marked. No lore is introduced.

export const PROVISIONAL = Object.freeze({
  label: 'RA-08 provisional config',
  seed: 'ra-08',
  mapVersion: 'ra-08-rooms-1',
  savePrefix: 'rootboundAfter.playtest.ra08.v1.',
  startingFocus: 1,
  capacity: Object.freeze({hero: 3, kaya: 3}),
  dodge: Object.freeze({cooldown: 60, minimum: 18, ticks: 10, distance: 60}),
  windupTicks: 7,
  breakableHp: Object.freeze({crate: 1, debris: 1, overgrowth: 2}),
  carrier: Object.freeze({
    speedFactor: 0.72,
    attackFactor: 0.75,
    reachFactor: 0.85,
  }),
  equipmentOrder: Object.freeze(['base', 'equipment', 'instinct', 'carrier', 'clamp']),
  limits: Object.freeze({
    reachMin: 16,
    reachMax: 46,
    speedMin: 8,
    speedMax: 22,
    dodgeReductionMax: 0.7,
    recoveryMin: 8,
  }),
  // Existing camp gear. Effects below reuse those records and map them onto
  // the RA-08 hooks named in the brief. The mapping is provisional.
  loadout: Object.freeze({hero: 'charm', kaya: 'claw'}),
  gear: Object.freeze({
    claw: Object.freeze({id: 'claw', name: 'Shell claw', attack: 3, reach: 4, cadence: 0, dodgeReduction: 0}),
    bark: Object.freeze({id: 'bark', name: 'Bark guard', defense: 1, reach: 0, cadence: 0, dodgeReduction: 0}),
    charm: Object.freeze({id: 'charm', name: 'Tide charm', speed: 4, reach: 0, cadence: 2, dodgeReduction: 0.25}),
    vest: Object.freeze({id: 'vest', name: 'Woven vest', maxHp: 12, reach: 0, cadence: 0, dodgeReduction: 0}),
  }),
  // Functional playtest names. Ids stay provisional. These are proposals, not lore.
  instincts: Object.freeze({
    PLACEHOLDER_INSTINCT_REACH: Object.freeze({
      id: 'PLACEHOLDER_INSTINCT_REACH', label: 'Long Reach',
      detail: 'Swipe reach +4 px', rankDetail: '+3 px per extra rank',
      affects: 'attack', reach: 4, rankReach: 3,
    }),
    PLACEHOLDER_INSTINCT_DODGE: Object.freeze({
      id: 'PLACEHOLDER_INSTINCT_DODGE', label: 'Quick Dodge',
      detail: 'Dodge wait -15%', rankDetail: '-10% per extra rank',
      affects: 'dodge', dodgeReduction: 0.15, rankDodge: 0.1,
    }),
    PLACEHOLDER_INSTINCT_SKILL: Object.freeze({
      id: 'PLACEHOLDER_INSTINCT_SKILL', label: 'Wide Skill',
      detail: 'Skill reach +8 px', rankDetail: '+4 px per extra rank',
      affects: 'skill', skillReach: 8, rankSkill: 4,
    }),
  }),
  evolution: Object.freeze({
    id: 'PLACEHOLDER_EVOLUTION_REACH_DODGE',
    label: 'Long Reach and Quick Dodge',
    detail: 'Swipe reach +6 px and dodge wait -22%',
    from: Object.freeze(['PLACEHOLDER_INSTINCT_REACH', 'PLACEHOLDER_INSTINCT_DODGE']),
    reach: 6,
    dodgeReduction: 0.22,
  }),
  injured: Object.freeze({
    id: 'PLACEHOLDER_INJURED_CAT',
    label: 'Injured cat',
    species: 'cat',
  }),
  variants: Object.freeze({
    pandan: 'charge',
    fern: 'burrow',
    pitcher: 'ranged',
    mimosa: 'area',
  }),
  // Burrow ferns warn inside the engage ring. Default fern kiting sits outside it.
  enemyTuning: Object.freeze({
    fernPreferredDistance: 68,
    fernMinFireDistance: 28,
    fernRetreatSlack: 12,
    fernAttackRange: 132,
  }),
  hazardSlow: 0.55,
  exitRadius: 38,
  engageDistance: 106,
});

export const OWNER_DECISIONS = Object.freeze([
  'Proposed Instinct names: Long Reach, Quick Dodge, Wide Skill, and the Long Reach and Quick Dodge evolution. Ids remain provisional.',
  'The injured animal has no established name; the playtest uses PLACEHOLDER_INJURED_CAT.',
  'Camp gear is mapped onto reach, cadence and dodge cooldown for this playtest.',
  'Carrier speed, attack and reach factors are provisional.',
  'Nest fern burrow and Pandan charge are encounter variants of existing species.',
  'Burrow fern warning distance is tuned so the plant can telegraph inside the engage ring.',
  'Room graph, breakable drops and hazard slow are playtest fixtures.',
  'Starting Focus 1 and capacity 3 match the earlier isolated footpath fixture.',
]);
