// Rootbound After - RA-05C provisional enemy variety tuning.
// Every value in this file is PROVISIONAL. Base HP, Attack, Defence, Speed
// and move names stay in review/ra-03d/enemies.mjs and are never redefined
// here. Mimosa Thorn timing continues to come from RA-05A PROVISIONAL_TUNING.
// Hub walk/run speeds are not overridden.

export const VARIETY_VERSION = 2;
export const MAX_ENEMIES = 4;
export const VARIETY_KINDS = Object.freeze(['mimosa', 'pandan', 'pitcher', 'fern']);

// Shared opening stagger so a mixed pack does not leave idle on the same tick.
// Index 0 keeps the RA-05A Mimosa idle duration.
export const PROVISIONAL_VARIETY_TUNING = Object.freeze({
  attackStaggerTicks: 14,
  enemyIdleTicks: 18,

  pandanMoveSpeed: 64,
  pandanDetectionDistance: 280,
  pandanPreferredDistance: 34,
  pandanAttackRange: 54,
  pandanTelegraphTicks: 42,
  pandanActiveTicks: 8,
  pandanRecoveryTicks: 50,
  pandanSweepRange: 52,
  pandanArcRadians: 1.22,

  pitcherMoveSpeed: 58,
  pitcherDetectionDistance: 280,
  pitcherPreferredDistance: 72,
  pitcherAttackRange: 88,
  pitcherTelegraphTicks: 44,
  pitcherActiveTicks: 6,
  pitcherRecoveryTicks: 52,
  pitcherStrikeRange: 92,
  pitcherStrikeWidth: 20,

  fernMoveSpeed: 68,
  fernDetectionDistance: 280,
  fernPreferredDistance: 118,
  fernMinFireDistance: 72,
  fernAttackRange: 156,
  fernTelegraphTicks: 46,
  fernActiveTicks: 4,
  fernRecoveryTicks: 56,
  fernProjectileSpeed: 102,
  fernProjectileSpread: 1.12,
  fernProjectileLifetimeTicks: 72,
  fernProjectileRadius: 5,
  fernProjectileCount: 3,
  fernRetreatSlack: 10,
});

const INTEGER_KEYS = Object.freeze([
  'attackStaggerTicks',
  'enemyIdleTicks',
  'pandanTelegraphTicks',
  'pandanActiveTicks',
  'pandanRecoveryTicks',
  'pitcherTelegraphTicks',
  'pitcherActiveTicks',
  'pitcherRecoveryTicks',
  'fernTelegraphTicks',
  'fernActiveTicks',
  'fernRecoveryTicks',
  'fernProjectileLifetimeTicks',
  'fernProjectileCount',
]);

const POSITIVE_KEYS = Object.freeze([
  'pandanMoveSpeed',
  'pandanDetectionDistance',
  'pandanAttackRange',
  'pandanTelegraphTicks',
  'pandanActiveTicks',
  'pandanSweepRange',
  'pandanArcRadians',
  'pitcherMoveSpeed',
  'pitcherDetectionDistance',
  'pitcherAttackRange',
  'pitcherTelegraphTicks',
  'pitcherActiveTicks',
  'pitcherStrikeRange',
  'pitcherStrikeWidth',
  'fernMoveSpeed',
  'fernDetectionDistance',
  'fernPreferredDistance',
  'fernAttackRange',
  'fernTelegraphTicks',
  'fernActiveTicks',
  'fernProjectileSpeed',
  'fernProjectileSpread',
  'fernProjectileLifetimeTicks',
  'fernProjectileRadius',
  'fernProjectileCount',
]);

export function mergeVarietyTuning(overrides) {
  const tuning = { ...PROVISIONAL_VARIETY_TUNING };
  if (overrides == null) return tuning;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('enemyTuning must be a plain object');
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.prototype.hasOwnProperty.call(PROVISIONAL_VARIETY_TUNING, key)) {
      throw new RangeError(`Unknown enemy tuning key: ${key}`);
    }
    const value = overrides[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`Invalid enemy tuning value for ${key}`);
    }
    tuning[key] = value;
  }
  for (const key of INTEGER_KEYS) {
    if (!Number.isInteger(tuning[key]) || tuning[key] < 0) {
      throw new RangeError(`${key} must be a non-negative integer`);
    }
  }
  for (const key of POSITIVE_KEYS) {
    if (tuning[key] <= 0) throw new RangeError(`${key} must be positive`);
  }
  if (tuning.pandanArcRadians > Math.PI * 2) {
    throw new RangeError('pandanArcRadians must be in (0, 2π]');
  }
  if (tuning.fernProjectileSpread > Math.PI * 2) {
    throw new RangeError('fernProjectileSpread must be in (0, 2π]');
  }
  if (tuning.fernProjectileCount < 1 || tuning.fernProjectileCount > 7) {
    throw new RangeError('fernProjectileCount must be 1-7');
  }
  if (tuning.fernMinFireDistance < 0 || tuning.fernRetreatSlack < 0) {
    throw new RangeError('fern distances must be non-negative');
  }
  if (Object.values(tuning).some((value) => value < 0)) {
    throw new RangeError('Negative enemy tuning value');
  }
  return tuning;
}

export function kindTuning(kind, varietyTuning) {
  if (kind === 'pandan') {
    return {
      moveSpeed: varietyTuning.pandanMoveSpeed,
      detectionDistance: varietyTuning.pandanDetectionDistance,
      preferredDistance: varietyTuning.pandanPreferredDistance,
      attackRange: varietyTuning.pandanAttackRange,
      telegraphTicks: varietyTuning.pandanTelegraphTicks,
      activeTicks: varietyTuning.pandanActiveTicks,
      recoveryTicks: varietyTuning.pandanRecoveryTicks,
    };
  }
  if (kind === 'pitcher') {
    return {
      moveSpeed: varietyTuning.pitcherMoveSpeed,
      detectionDistance: varietyTuning.pitcherDetectionDistance,
      preferredDistance: varietyTuning.pitcherPreferredDistance,
      attackRange: varietyTuning.pitcherAttackRange,
      telegraphTicks: varietyTuning.pitcherTelegraphTicks,
      activeTicks: varietyTuning.pitcherActiveTicks,
      recoveryTicks: varietyTuning.pitcherRecoveryTicks,
    };
  }
  if (kind === 'fern') {
    return {
      moveSpeed: varietyTuning.fernMoveSpeed,
      detectionDistance: varietyTuning.fernDetectionDistance,
      preferredDistance: varietyTuning.fernPreferredDistance,
      attackRange: varietyTuning.fernAttackRange,
      telegraphTicks: varietyTuning.fernTelegraphTicks,
      activeTicks: varietyTuning.fernActiveTicks,
      recoveryTicks: varietyTuning.fernRecoveryTicks,
    };
  }
  return null;
}
