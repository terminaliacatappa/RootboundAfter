// Rootbound After - RA-05A provisional arena tuning.
// Every value in this file is PROVISIONAL and exists only for the RA-05A
// experiment. Hub walk/run speeds 84 and 156 are preserved from the existing
// prototype. The running-start hop is visual only and grants no invulnerability.

export const TICK_HZ = 60;
export const TICK_DT = 1 / TICK_HZ;
export const MAX_PARTY = 4;
export const ARENA_VERSION = 1;

// Existing hub locomotion. Not new combat stats.
export const HUB_WALK_SPEED = 84;
export const HUB_RUN_SPEED = 156;
export const WALK_SPEED_CAP = 0.68;
export const RUN_BLEND = 0.32;
export const MOVE_EPSILON = 0.001;

export const PROVISIONAL_TUNING = Object.freeze({
  arenaWidth: 360,
  arenaHeight: 640,
  playerRadius: 12,
  enemyRadius: 16,
  walkSpeed: HUB_WALK_SPEED,
  runSpeed: HUB_RUN_SPEED,
  meleeReach: 28,
  attackArcRadians: Math.PI / 2,
  attackActiveTicks: 4,
  attackRecoveryBaseTicks: 20,
  attackRecoveryMinTicks: 8,
  attackRecoveryReferenceSpeed: 14,
  guardDurationTicks: 30,
  guardRecoveryTicks: 24,
  guardDamageFactor: 0.5,
  invulnerabilityTicks: 30,
  knockbackDistance: 18,
  skillRecoveryTicks: 20,
  enemyIdleTicks: 18,
  enemyApproachSpeed: 72,
  enemyAggroRange: 280,
  enemyAttackRange: 78,
  enemyTelegraphTicks: 36,
  enemyAttackActiveTicks: 8,
  enemyRecoverTicks: 42,
  thornRadius: 34,
  collisionIterations: 2,
});

export function mergeTuning(overrides) {
  const tuning = { ...PROVISIONAL_TUNING };
  if (overrides == null) return tuning;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('tuning must be a plain object');
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.prototype.hasOwnProperty.call(PROVISIONAL_TUNING, key)) {
      throw new RangeError(`Unknown tuning key: ${key}`);
    }
    const value = overrides[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`Invalid tuning value for ${key}`);
    }
    tuning[key] = value;
  }
  if (tuning.arenaWidth <= 0 || tuning.arenaHeight <= 0) {
    throw new RangeError('Arena dimensions must be positive');
  }
  if (tuning.playerRadius <= 0 || tuning.enemyRadius <= 0) {
    throw new RangeError('Collision radii must be positive');
  }
  if (tuning.walkSpeed < 0 || tuning.runSpeed < 0) {
    throw new RangeError('Movement speeds must be non-negative');
  }
  if (tuning.attackArcRadians <= 0 || tuning.attackArcRadians > Math.PI * 2) {
    throw new RangeError('Attack arc must be in (0, 2π]');
  }
  for (const key of [
    'attackActiveTicks', 'attackRecoveryBaseTicks', 'attackRecoveryMinTicks',
    'guardDurationTicks', 'guardRecoveryTicks', 'invulnerabilityTicks',
    'skillRecoveryTicks', 'enemyIdleTicks', 'enemyTelegraphTicks',
    'enemyAttackActiveTicks', 'enemyRecoverTicks', 'collisionIterations',
  ]) {
    if (!Number.isInteger(tuning[key]) || tuning[key] < 0) {
      throw new RangeError(`${key} must be a non-negative integer`);
    }
  }
  for (const key of ["attackActiveTicks", "guardDurationTicks", "enemyAttackActiveTicks", "enemyTelegraphTicks", "thornRadius", "attackRecoveryReferenceSpeed"]) {
    if (tuning[key] <= 0) throw new RangeError(key + " must be positive");
  }
  if (Object.values(tuning).some(v => v < 0)) throw new RangeError("Negative tuning value");
  if (tuning.collisionIterations < 1) {
    throw new RangeError('collisionIterations must be at least 1');
  }
  if (tuning.guardDamageFactor < 0 || tuning.guardDamageFactor > 1) {
    throw new RangeError('guardDamageFactor must be between 0 and 1');
  }
  return tuning;
}

export function locomotionSpeed(magnitude, walkSpeed, runSpeed) {
  if (magnitude <= MOVE_EPSILON) return 0;
  const speed = Math.min(1, magnitude);
  if (speed <= WALK_SPEED_CAP) return walkSpeed * speed / WALK_SPEED_CAP;
  return walkSpeed + (runSpeed - walkSpeed) * (speed - WALK_SPEED_CAP) / RUN_BLEND;
}

export function attackRecoveryTicks(speed, tuning) {
  const scaled = Math.round(tuning.attackRecoveryBaseTicks * tuning.attackRecoveryReferenceSpeed / speed);
  return Math.max(tuning.attackRecoveryMinTicks, scaled);
}

export function rawHit(attack, defence) {
  return Math.max(1, Math.round(Math.round(attack) - defence));
}
