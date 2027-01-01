// Rootbound After - RA-05E provisional companion AI tuning.
// Every value in this file is PROVISIONAL. Character HP, Attack, Defence and
// Speed stay on the established party records. Practice-arena walk/run
// overrides remain encounter-local and are not redefined here.

export const PARTY_VERSION = 3;

export const TACTIC_IDS = Object.freeze(['balanced', 'aggressive', 'defensive', 'support']);

export const DEFAULT_TACTIC = 'balanced';

// Shared decision cadence. Companions do not replan every 60 Hz tick.
export const PROVISIONAL_AI_TUNING = Object.freeze({
  reactionDelayTicks: 8,
  decisionIntervalTicks: 6,
  commitTicks: 10,
  targetCommitTicks: 28,
  dodgeCommitTicks: 12,
  threatHorizonTicks: 18,
  candidateCount: 8,
  arriveRadius: 10,
  allySeparation: 30,
  stackDistance: 22,
  followWalkMagnitude: 0.55,
  dodgeRunMagnitude: 1,
  approachRunDistance: 70,
  meleeSlack: 4,
  retargetScoreDelta: 18,
  stuckTicks: 14,
  stuckMoveEpsilon: 0.35,
  projectileLookahead: 16,
  maxThreats: 16,
  maxCandidates: 12,
});

// First GDD tactical-autonomy presets. Weights are scoring coefficients, not
// combat stats. Future player-defined priorities can overlay the same keys.
export const PROVISIONAL_TACTICS = Object.freeze({
  balanced: Object.freeze({
    id: 'balanced',
    attackWeight: 1,
    threatWeight: 1,
    riskTolerance: 0.42,
    guardBias: 0.45,
    followDistance: 68,
    maxPlayerDistance: 150,
    engageRange: 150,
    protectPlayer: 0.55,
    preferLowHp: 0.35,
    preferNear: 1,
    spreadTargets: 0.4,
    holdNearAllies: 0.5,
    attackWhenSafeOnly: false,
    supportExtension: false,
  }),
  aggressive: Object.freeze({
    id: 'aggressive',
    attackWeight: 1.45,
    threatWeight: 0.55,
    riskTolerance: 0.78,
    guardBias: 0.22,
    followDistance: 92,
    maxPlayerDistance: 220,
    engageRange: 190,
    protectPlayer: 0.25,
    preferLowHp: 0.55,
    preferNear: 1.15,
    spreadTargets: 0.25,
    holdNearAllies: 0.2,
    attackWhenSafeOnly: false,
    supportExtension: false,
  }),
  defensive: Object.freeze({
    id: 'defensive',
    attackWeight: 0.7,
    threatWeight: 1.4,
    riskTolerance: 0.22,
    guardBias: 0.72,
    followDistance: 46,
    maxPlayerDistance: 88,
    engageRange: 110,
    protectPlayer: 1.15,
    preferLowHp: 0.2,
    preferNear: 0.85,
    spreadTargets: 0.35,
    holdNearAllies: 0.9,
    attackWhenSafeOnly: false,
    supportExtension: false,
  }),
  support: Object.freeze({
    id: 'support',
    attackWeight: 0.5,
    threatWeight: 1.55,
    riskTolerance: 0.18,
    guardBias: 0.8,
    followDistance: 38,
    maxPlayerDistance: 72,
    engageRange: 96,
    protectPlayer: 0.95,
    preferLowHp: 0.15,
    preferNear: 0.7,
    spreadTargets: 0.3,
    holdNearAllies: 1.1,
    attackWhenSafeOnly: true,
    // Reserved for approved future healing and support abilities.
    supportExtension: true,
  }),
});

export const TARGET_SCORE_WEIGHTS = Object.freeze({
  distance: 1,
  remainingHp: 22,
  immediateDanger: 16,
  threatToPlayer: 20,
  commitment: 24,
  accessibility: 12,
  nearbyAllies: 10,
});

const INTEGER_KEYS = Object.freeze([
  'reactionDelayTicks',
  'decisionIntervalTicks',
  'commitTicks',
  'targetCommitTicks',
  'dodgeCommitTicks',
  'threatHorizonTicks',
  'candidateCount',
  'stuckTicks',
  'projectileLookahead',
  'maxThreats',
  'maxCandidates',
]);

export function mergeAiTuning(overrides) {
  const tuning = { ...PROVISIONAL_AI_TUNING };
  if (overrides == null) return tuning;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('aiTuning must be a plain object');
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.prototype.hasOwnProperty.call(PROVISIONAL_AI_TUNING, key)) {
      throw new RangeError(`Unknown AI tuning key: ${key}`);
    }
    const value = overrides[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`Invalid AI tuning value for ${key}`);
    }
    tuning[key] = value;
  }
  for (const key of INTEGER_KEYS) {
    if (!Number.isInteger(tuning[key]) || tuning[key] < 0) {
      throw new RangeError(`${key} must be a non-negative integer`);
    }
  }
  if (tuning.candidateCount < 4 || tuning.candidateCount > 12) {
    throw new RangeError('candidateCount must be 4-12');
  }
  if (tuning.maxCandidates < 4 || tuning.maxCandidates > 16) {
    throw new RangeError('maxCandidates must be 4-16');
  }
  if (tuning.maxThreats < 1 || tuning.maxThreats > 32) {
    throw new RangeError('maxThreats must be 1-32');
  }
  if (Object.values(tuning).some((value) => value < 0)) {
    throw new RangeError('Negative AI tuning value');
  }
  return tuning;
}

export function tacticById(id) {
  if (!TACTIC_IDS.includes(id)) throw new RangeError(`Unknown tactic: ${id}`);
  return PROVISIONAL_TACTICS[id];
}

export function mergeTactics(overrides) {
  const tactics = {};
  for (const id of TACTIC_IDS) tactics[id] = { ...PROVISIONAL_TACTICS[id] };
  if (overrides == null) return tactics;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('tacticTuning must be a plain object');
  }
  for (const id of Object.keys(overrides)) {
    if (!TACTIC_IDS.includes(id)) throw new RangeError(`Unknown tactic: ${id}`);
    const patch = overrides[id];
    if (patch == null || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new TypeError(`tacticTuning.${id} must be a plain object`);
    }
    for (const key of Object.keys(patch)) {
      if (key === 'id') continue;
      if (!Object.prototype.hasOwnProperty.call(PROVISIONAL_TACTICS[id], key)) {
        throw new RangeError(`Unknown tactic key: ${id}.${key}`);
      }
      const value = patch[key];
      if (typeof PROVISIONAL_TACTICS[id][key] === 'boolean') {
        if (typeof value !== 'boolean') throw new TypeError(`Invalid tactic value for ${id}.${key}`);
      } else if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new TypeError(`Invalid tactic value for ${id}.${key}`);
      }
      tactics[id][key] = value;
    }
  }
  return tactics;
}
