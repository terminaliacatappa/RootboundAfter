// Modifier order: base, equipment, instinct, carrier, clamp.
// Permanent camp stats are never written.
import {attackRecoveryTicks, PROVISIONAL_TUNING as tuning} from '../ra-05a/tuning.mjs';
import {cooldownTicks} from '../ra-07d/dodge.mjs';
import {PROVISIONAL} from './provisional.mjs';

const clamp = (v, l, h) => Math.min(h, Math.max(l, v));

export function blankInstincts(party) {
  return Object.fromEntries(party.map(a => [a.id, {owned: {}, evolved: null}]));
}

export function chooseInstinct(record, id) {
  const spec = PROVISIONAL.instincts[id];
  if (!spec) throw new RangeError('Unknown instinct');
  const owned = {...record.owned};
  owned[id] = (owned[id] || 0) + 1;
  let evolved = record.evolved;
  const [a, b] = PROVISIONAL.evolution.from;
  if (!evolved && owned[a] && owned[b]) evolved = PROVISIONAL.evolution.id;
  return {owned, evolved};
}

export function instinctBonus(record) {
  const bonus = {reach: 0, dodgeReduction: 0, skillReach: 0};
  if (!record) return bonus;
  for (const [id, rank] of Object.entries(record.owned || {})) {
    const spec = PROVISIONAL.instincts[id];
    if (!spec || rank < 1) continue;
    bonus.reach += (spec.reach || 0) + (rank - 1) * (spec.rankReach || 0);
    bonus.dodgeReduction += (spec.dodgeReduction || 0) + (rank - 1) * (spec.rankDodge || 0);
    bonus.skillReach += (spec.skillReach || 0) + (rank - 1) * (spec.rankSkill || 0);
  }
  if (record.evolved === PROVISIONAL.evolution.id) {
    bonus.reach += PROVISIONAL.evolution.reach;
    bonus.dodgeReduction += PROVISIONAL.evolution.dodgeReduction;
  }
  return bonus;
}

export function fixtureBase(member) {
  const kaya = member.id === 'kaya';
  return {
    attack: Number.isFinite(member.baseAttack) ? member.baseAttack : 10,
    defense: Number.isFinite(member.baseDefense) ? member.baseDefense : 2,
    speed: Number.isFinite(member.baseSpeed) ? member.baseSpeed : (kaya ? 15 : 14),
    maxHp: Number.isFinite(member.baseMaxHp) ? member.baseMaxHp : (kaya ? 34 : 36),
  };
}

export function effectiveStats(member, record, carrying) {
  const gear = PROVISIONAL.gear[member.gear] || null;
  const instinct = instinctBonus(record);
  const base = fixtureBase(member);
  let attack = base.attack + (gear?.attack || 0);
  let defense = base.defense + (gear?.defense || 0);
  let speed = base.speed + (gear?.speed || 0);
  let maxHp = base.maxHp + (gear?.maxHp || 0);
  let reach = tuning.meleeReach + (gear?.reach || 0) + instinct.reach;
  let dodgeReduction = (gear?.dodgeReduction || 0) + instinct.dodgeReduction;
  let cadence = gear?.cadence || 0;
  let skillReach = 72 + instinct.skillReach;
  if (carrying) {
    attack *= PROVISIONAL.carrier.attackFactor;
    speed *= PROVISIONAL.carrier.speedFactor;
    reach *= PROVISIONAL.carrier.reachFactor;
  }
  attack = Math.max(1, Math.round(attack));
  defense = Math.max(0, Math.round(defense));
  speed = clamp(Math.round(speed), PROVISIONAL.limits.speedMin, PROVISIONAL.limits.speedMax);
  if (!Number.isFinite(speed) || speed <= 0) speed = base.speed;
  reach = clamp(Math.round(reach), PROVISIONAL.limits.reachMin, PROVISIONAL.limits.reachMax);
  dodgeReduction = clamp(dodgeReduction, 0, PROVISIONAL.limits.dodgeReductionMax);
  const recovery = Math.max(PROVISIONAL.limits.recoveryMin, attackRecoveryTicks(speed, tuning) - cadence);
  return {
    attack, defense, speed, maxHp, reach, dodgeReduction, cadence, skillReach, recovery,
    dodgeCooldown: cooldownTicks(dodgeReduction),
    gearName: gear?.name || null,
  };
}

export function applyStats(member, stats) {
  member.attack = stats.attack;
  member.defense = stats.defense;
  member.speed = stats.speed;
  member.maxHp = stats.maxHp;
  if (member.hp > member.maxHp) member.hp = member.maxHp;
  member.reach = stats.reach;
  member.recoveryShown = stats.recovery;
  member.dodgeCooldown = stats.dodgeCooldown;
  member.skillReach = stats.skillReach;
}
