// View-model mapping from a committed expedition checkpoint.
// Reads Focus, HP, slots and order. Never invents Focus or resolves combat.

import { ENEMIES } from '../ra-03d/enemies.mjs';
import { FOCUS_MAX } from '../ra-02/focus.mjs';
import { SKILL_COST } from '../ra-03e/combat.mjs';
import { previewOrder } from './order.mjs';

export const FOCUS_PIPS = FOCUS_MAX;
export { SKILL_COST };

const SPECIALS = Object.freeze({
  cat: Object.freeze({ name: 'Flurry', hint: 'Hit all foes' }),
  pigeon: Object.freeze({ name: 'Balm', hint: 'Heal all allies' }),
  otter: Object.freeze({ name: 'Surge', hint: 'Pierce armour' }),
});

export function specialFor(species) {
  return SPECIALS[species] ?? SPECIALS.cat;
}

export function actionNeedsTarget(action) {
  return action === 'Strike' || action === 'Surge';
}

export function partyMember(run, combatant) {
  return run?.party?.find((member) => member.id === combatant.residentId) ?? null;
}

export function unitName(run, combatant) {
  if (!combatant) return '';
  if (combatant.side === 'enemy') return ENEMIES[combatant.kind]?.name ?? combatant.kind;
  return partyMember(run, combatant)?.name ?? combatant.residentId;
}

export function livingEnemies(combatants) {
  return (combatants ?? []).filter((unit) => unit.side === 'enemy' && unit.hp > 0)
    .sort((a, b) => a.slot - b.slot);
}

export function defaultTargetSlot(combatants, preferred) {
  const living = livingEnemies(combatants);
  if (preferred != null && living.some((unit) => unit.slot === preferred)) return preferred;
  return living[0]?.slot ?? null;
}

export function mapCombatant(run, combatant) {
  const member = combatant.side === 'party' ? partyMember(run, combatant) : null;
  const enemy = combatant.side === 'enemy' ? ENEMIES[combatant.kind] : null;
  return {
    slot: combatant.slot,
    side: combatant.side,
    foe: combatant.side === 'enemy',
    residentId: combatant.residentId ?? null,
    kind: combatant.kind ?? null,
    name: unitName(run, combatant),
    species: member?.species ?? (combatant.side === 'enemy' ? 'enemy' : 'cat'),
    design: member?.design ?? null,
    plumage: member?.plumage ?? null,
    hp: combatant.hp,
    maxHp: combatant.maxHp,
    atk: combatant.atk,
    def: combatant.def,
    speed: combatant.speed,
    focus: combatant.side === 'party' ? combatant.focus : null,
    down: combatant.hp <= 0 || combatant.down === true,
    guard: combatant.guard === true,
    turnsTaken: combatant.turnsTaken,
    nextAt: combatant.nextAt,
    enemyMove: enemy?.move ?? null,
  };
}

export function buildViewModel(snapshot, extras = {}) {
  const save = snapshot?.save ?? extras.save ?? null;
  const run = save?.run ?? null;
  const checkpoint = extras.checkpoint ?? run?.checkpoint ?? null;
  const combatants = checkpoint?.combatants ?? [];
  const units = combatants.map((unit) => mapCombatant(run, unit));
  const actor = units.find((unit) => unit.slot === checkpoint?.actorSlot) ?? null;
  const targetSlot = defaultTargetSlot(combatants, extras.targetSlot);
  const target = units.find((unit) => unit.slot === targetSlot) ?? null;
  const special = actor?.side === 'party' ? specialFor(actor.species) : specialFor('cat');
  const actingFocus = actor?.side === 'party' ? actor.focus : null;
  return {
    generation: snapshot?.generation ?? extras.generation ?? null,
    rev: snapshot?.rev ?? extras.rev ?? null,
    mode: snapshot?.mode ?? extras.mode ?? null,
    phase: checkpoint?.phase ?? null,
    checkpointId: checkpoint?.id ?? null,
    seq: checkpoint?.seq ?? null,
    actorSlot: checkpoint?.actorSlot ?? null,
    actor,
    targetSlot,
    target,
    units,
    party: units.filter((unit) => unit.side === 'party'),
    enemies: units.filter((unit) => unit.side === 'enemy'),
    order: previewOrder(combatants, 7).map((unit) => mapCombatant(run, unit)),
    actingFocus,
    skillCost: SKILL_COST,
    skillAffordable: actor?.side === 'party' && Number.isInteger(actor.focus) && actor.focus >= SKILL_COST,
    special,
    result: checkpoint?.result ?? extras.result ?? null,
    lastAction: checkpoint?.lastAction ?? null,
    presentation: snapshot?.presentation ?? null,
  };
}

export function focusPips(value) {
  const focus = Number.isInteger(value) ? Math.max(0, Math.min(FOCUS_PIPS, value)) : 0;
  return Array.from({ length: FOCUS_PIPS }, (_, index) => index < focus);
}

export function clone(value) {
  return value == null ? value : structuredClone(value);
}
