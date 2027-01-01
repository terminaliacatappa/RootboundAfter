// Rootbound After - RA-03E atomic combat resolution engine.
// Pure, synchronous, deterministic. Never mutates inputs, never writes storage,
// never settles rewards. Produces the next RA-03D checkpoint for one action.

import { nextFocus, FOCUS_MAX } from '../ra-02/focus.mjs';
import { validateCheckpoint, FIRST_ENEMY_SLOT, MAX_PARTY } from '../ra-03d/checkpoint.mjs';
import { ENEMIES } from '../ra-03d/enemies.mjs';

export const SKILL_COST = 2;
export const GUARD_HEAL = 5;
export const BALM_HEAL = 9;
export const REGROW_HEAL = 5;

const PARTY_SPECIAL = Object.freeze({
  cat: 'Flurry',
  pigeon: 'Balm',
  otter: 'Surge',
});

const reply = (status, save, reason, extra) => {
  const out = { status, save, reason };
  if (extra) Object.assign(out, extra);
  return out;
};

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

const isNonBlankString = (v) => typeof v === 'string' && v.trim().length > 0;
const isCount = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isPositiveCount = (v) => isCount(v) && v > 0;
const isFiniteNonNegative = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isPositiveFinite = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const clone = (v) => structuredClone(v);
const encounterKeyOf = (runId, step, branch) => `${runId}:s${step}:b${branch}`;
const checkpointIdOf = (key, attempt, seq) => `${key}:a${attempt}:c${seq}`;
const resultIdOf = (key, attempt, seq) => `${key}:a${attempt}:r${seq}`;

// battle.js: Math.max(1, Math.round(atk) - def)
const hit = (atk, def) => Math.max(1, Math.round(atk) - def);
const alive = (c) => c.hp > 0;

function nextActor(combatants) {
  let best = null;
  for (const c of combatants) {
    if (!alive(c)) continue;
    if (!best || c.nextAt < best.nextAt
      || (c.nextAt === best.nextAt && (c.speed > best.speed
        || (c.speed === best.speed && c.slot < best.slot)))) {
      best = c;
    }
  }
  return best;
}

function bySlot(combatants, slot) {
  return combatants.find((c) => c.slot === slot) ?? null;
}

function livingSide(combatants, side) {
  return combatants.filter((c) => c.side === side && alive(c)).sort((a, b) => a.slot - b.slot);
}

function specialFor(species) {
  return typeof species === 'string' && has(PARTY_SPECIAL, species) ? PARTY_SPECIAL[species] : PARTY_SPECIAL.cat;
}

function speciesOf(run, combatant) {
  if (combatant.side !== 'party') return null;
  const member = run.party.find((m) => m.id === combatant.residentId);
  return member?.species;
}

function enemyMove(combatant) {
  const def = ENEMIES[combatant.kind];
  if (!def) return null;
  if (combatant.kind === 'banyan' && combatant.turnsTaken % 3 === 2) return 'Upheaval';
  if (combatant.kind === 'fern' && combatant.turnsTaken % 2 === 0) return 'Regrow';
  return def.move;
}

// battle.js chooseTarget without the tutorial override.
function chooseEnemyTarget(actor, partyLiving) {
  const guarding = partyLiving.find((u) => u.guard);
  if (guarding) return guarding;
  if (partyLiving.length === 0) return null;
  return partyLiving[(actor.turnsTaken + actor.slot) % partyLiving.length];
}

function readFocusOption(focus, entrants) {
  if (focus === undefined) return { error: 'focus-required' };
  const values = [];
  if (typeof focus === 'number') {
    if (!Number.isInteger(focus) || focus < 0 || focus > FOCUS_MAX) return { error: 'focus-invalid' };
    for (let i = 0; i < entrants.length; i++) values.push(focus);
    return { values };
  }
  if (Array.isArray(focus)) {
    if (focus.length !== entrants.length) return { error: 'focus-invalid' };
    for (const v of focus) {
      if (!Number.isInteger(v) || v < 0 || v > FOCUS_MAX) return { error: 'focus-invalid' };
      values.push(v);
    }
    return { values };
  }
  if (isPlainObject(focus)) {
    for (const m of entrants) {
      if (!has(focus, m.id)) return { error: 'focus-invalid' };
      const v = focus[m.id];
      if (!Number.isInteger(v) || v < 0 || v > FOCUS_MAX) return { error: 'focus-invalid' };
      values.push(v);
    }
    return { values };
  }
  return { error: 'focus-invalid' };
}

function readRunForInit(run) {
  if (!isPlainObject(run)) return { error: 'run-malformed' };
  if (!isNonBlankString(run.id)) return { error: 'run-id-invalid' };
  if (!isCount(run.step) || !isCount(run.branch)) return { error: 'run-step-branch-invalid' };
  if (!Array.isArray(run.stops) || run.step >= run.stops.length) return { error: 'run-step-out-of-route' };
  const fork = run.stops[run.step];
  if (!Array.isArray(fork) || run.branch >= fork.length) return { error: 'run-branch-out-of-route' };
  const stop = fork[run.branch];
  if (!isPlainObject(stop) || !Array.isArray(stop.enemies) || stop.enemies.length === 0) {
    return { error: 'run-branch-not-battle' };
  }
  if (!stop.enemies.every(isNonBlankString)) return { error: 'run-stop-enemies-invalid' };
  for (const kind of stop.enemies) {
    if (!has(ENEMIES, kind)) return { error: 'enemy-definition-missing' };
  }
  if (!Array.isArray(run.party) || run.party.length === 0 || run.party.length > MAX_PARTY) {
    return { error: 'run-party-size-invalid' };
  }
  const ids = new Set();
  for (const m of run.party) {
    if (!isPlainObject(m) || !isNonBlankString(m.id) || ids.has(m.id)) return { error: 'run-party-member-invalid' };
    ids.add(m.id);
    if (!isPositiveCount(m.maxHp) || !isCount(m.hp) || m.hp > m.maxHp) return { error: 'run-party-hp-invalid' };
    if (!isFiniteNonNegative(m.attack) || !isFiniteNonNegative(m.defense) || !isPositiveFinite(m.speed)) {
      return { error: 'run-party-stats-invalid' };
    }
  }
  const entrants = run.party.filter((m) => m.hp > 0);
  if (entrants.length === 0) return { error: 'run-no-living-entrants' };
  return { stop, entrants };
}

function nextAttempt(run, options) {
  let attempt = 1;
  if (run.battleStart != null || run.pending === true) {
    // The controller must also check receipts against the full save before retry.
    const check = validateCheckpoint(wrapSave(run));
    if (check.mode !== 'retry') return { error: 'retry-boundary-invalid' };
    attempt = run.battleStart.attempt + 1;
  }
  if (!isPositiveCount(attempt) || (options.attempt !== undefined && options.attempt !== attempt)) {
    return { error: 'attempt-invalid' };
  }
  return { attempt };
}

function buildCombatants(entrants, kinds, focusValues) {
  const combatants = [];
  entrants.forEach((m, i) => {
    combatants.push({
      slot: i,
      side: 'party',
      residentId: m.id,
      hp: m.hp,
      maxHp: m.maxHp,
      atk: m.attack,
      def: m.defense,
      speed: m.speed,
      focus: focusValues[i],
      down: false,
      guard: false,
      turnsTaken: 0,
      nextAt: 100 / m.speed,
    });
  });
  kinds.forEach((kind, i) => {
    const d = ENEMIES[kind];
    combatants.push({
      slot: FIRST_ENEMY_SLOT + i,
      side: 'enemy',
      kind,
      hp: d.maxHp,
      maxHp: d.maxHp,
      atk: d.atk,
      def: d.def,
      speed: d.speed,
      down: false,
      guard: false,
      turnsTaken: 0,
      nextAt: 100 / d.speed,
    });
  });
  return combatants;
}

function wrapSave(run) {
  return {
    rev: 0,
    wallet: { wood: 0, fibre: 0, seed: 0, shell: 0 },
    wins: 0,
    run,
  };
}

/**
 * Create a sequence-zero turn checkpoint on a cloned run.
 * options.focus is required: a 0-5 integer, a per-slot array, or a residentId map.
 * options.attempt is optional and defaults to 1, or previous attempt+1 on retry.
 */
export function createBattleCheckpoint(run, options) {
  const parsed = readRunForInit(run);
  if (parsed.error) return { status: 'invalid', run, reason: parsed.error };
  if (!isPlainObject(options)) return { status: 'invalid', run, reason: 'options-malformed' };
  const focus = readFocusOption(options.focus, parsed.entrants);
  if (focus.error) return { status: 'invalid', run, reason: focus.error };
  if (run.checkpoint != null) return { status: 'invalid', run, reason: 'checkpoint-exists' };
  const att = nextAttempt(run, options);
  if (att.error) return { status: 'invalid', run, reason: att.error };
  const next = clone(run);
  const key = encounterKeyOf(next.id, next.step, next.branch);
  const attempt = att.attempt;
  const combatants = buildCombatants(parsed.entrants, parsed.stop.enemies, focus.values);
  const actor = nextActor(combatants);

  next.pending = true;
  next.battleStart = {
    encounterKey: key,
    step: next.step,
    branch: next.branch,
    attempt,
    initialCheckpointId: checkpointIdOf(key, attempt, 0),
    enemies: parsed.stop.enemies.map((kind, i) => ({ slot: FIRST_ENEMY_SLOT + i, kind })),
    partyEntry: parsed.entrants.map((m, i) => ({ slot: i, residentId: m.id, hp: m.hp })),
  };
  next.checkpoint = {
    version: 1,
    id: checkpointIdOf(key, attempt, 0),
    runId: next.id,
    phase: 'turn',
    seq: 0,
    encounter: { key, step: next.step, branch: next.branch, attempt },
    actorSlot: actor.slot,
    combatants,
    lastAction: null,
  };

  const checked = validateCheckpoint(wrapSave(next));
  if (!checked.valid || checked.mode !== 'resume') {
    return { status: 'invalid', run, reason: checked.reason ?? 'output-invalid' };
  }
  return { status: 'created', run: next, reason: null };
}

function readIntent(intent) {
  if (!isPlainObject(intent)) return null;
  for (const [field, alias] of [['checkpointId','baseCheckpointId'], ['seq','baseSequence'], ['targetSlot','target']]) {
    if (has(intent,field) && has(intent,alias) && intent[field] !== intent[alias]) return null;
  }
  const checkpointId = intent.checkpointId ?? intent.baseCheckpointId;
  const seq = intent.seq ?? intent.baseSequence;
  const actorSlot = intent.actorSlot;
  const action = intent.action;
  if (!isNonBlankString(checkpointId) || !isCount(seq) || !isCount(actorSlot) || !isNonBlankString(action)) {
    return null;
  }
  const targetSlot = has(intent, 'targetSlot') ? intent.targetSlot
    : has(intent, 'target') ? intent.target
    : undefined;
  if (targetSlot !== undefined && !isCount(targetSlot)) return null;
  return { checkpointId, seq, actorSlot, action, targetSlot };
}

function canonicalAction(raw) {
  const key = raw.trim();
  const lower = key.toLowerCase();
  if (lower === 'strike') return 'Strike';
  if (lower === 'guard') return 'Guard';
  if (lower === 'flurry') return 'Flurry';
  if (lower === 'balm') return 'Balm';
  if (lower === 'surge') return 'Surge';
  if (lower === 'skill') return 'skill';
  return key;
}

function needsTarget(action) {
  return action === 'Strike' || action === 'Surge'
    || action === 'Thorn' || action === 'Blade' || action === 'Drain'
    || action === 'Spore' || action === 'Root lash';
}

function applyHeal(unit, cap) {
  const amount = Math.min(unit.maxHp - unit.hp, cap);
  unit.hp += amount;
  return amount;
}

function applyDamage(unit, raw) {
  const reduced = unit.guard ? Math.ceil(raw * 0.5) : raw;
  const damage = Math.min(unit.hp, reduced);
  unit.hp -= damage;
  unit.down = unit.hp === 0;
  return damage;
}

function record(events, event) {
  events.push(event);
}

function resolvePartyAction(run, actor, action, targetSlot, combatants, events) {
  const species = speciesOf(run, actor);
  const special = specialFor(species);
  let move = action;
  if (move === 'skill') move = special;
  if (move !== 'Strike' && move !== 'Guard' && move !== special) {
    return { error: 'action-invalid' };
  }

  if (move === 'Strike' || move === 'Surge') {
    if (targetSlot === undefined) return { error: 'target-required' };
    const target = bySlot(combatants, targetSlot);
    if (!target || target.side !== 'enemy' || !alive(target)) return { error: 'target-invalid' };
  }

  if (move === 'Strike' || move === 'Guard') {
    actor.focus = nextFocus(actor.focus, move === 'Strike' ? 'strike' : 'guard');
    record(events, { type: 'focus', slot: actor.slot, focus: actor.focus });
  } else {
    if (actor.focus < SKILL_COST) return { error: 'insufficient-focus' };
    actor.focus = nextFocus(actor.focus, 'skill', SKILL_COST);
    record(events, { type: 'focus', slot: actor.slot, focus: actor.focus });
  }

  const targets = [];
  if (move === 'Guard') {
    const healed = applyHeal(actor, GUARD_HEAL);
    actor.guard = true;
    targets.push(actor.slot);
    record(events, { type: 'heal', slot: actor.slot, amount: healed, hp: actor.hp, source: 'guard' });
    record(events, { type: 'guard', slot: actor.slot, active: true });
  } else if (move === 'Balm') {
    for (const ally of livingSide(combatants, 'party')) {
      const healed = applyHeal(ally, BALM_HEAL);
      targets.push(ally.slot);
      record(events, { type: 'heal', slot: ally.slot, amount: healed, hp: ally.hp, source: 'balm' });
    }
  } else if (move === 'Flurry') {
    for (const foe of livingSide(combatants, 'enemy')) {
      const raw = hit(actor.atk * 1.2, foe.def);
      const damage = applyDamage(foe, raw);
      targets.push(foe.slot);
      record(events, {
        type: 'damage', slot: foe.slot, amount: damage, hp: foe.hp,
        guarded: foe.guard, down: foe.down,
      });
      if (foe.down) record(events, { type: 'down', slot: foe.slot });
    }
  } else {
    const target = bySlot(combatants, targetSlot);
    const raw = move === 'Surge' ? actor.atk * 2 : hit(actor.atk, target.def);
    const damage = applyDamage(target, raw);
    targets.push(target.slot);
    record(events, {
      type: 'damage', slot: target.slot, amount: damage, hp: target.hp,
      guarded: target.guard, down: target.down, pierce: move === 'Surge',
    });
    if (target.down) record(events, { type: 'down', slot: target.slot });
  }
  return { move, targets };
}

function resolveEnemyAction(actor, combatants, events) {
  const move = enemyMove(actor);
  if (!move) return { error: 'enemy-definition-missing' };
  const partyLiving = livingSide(combatants, 'party');
  const targets = [];

  if (move === 'Regrow') {
    for (const foe of livingSide(combatants, 'enemy')) {
      const healed = applyHeal(foe, REGROW_HEAL);
      targets.push(foe.slot);
      record(events, { type: 'heal', slot: foe.slot, amount: healed, hp: foe.hp, source: 'regrow' });
    }
    return { move, targets, targetSlot: undefined };
  }

  if (move === 'Upheaval') {
    for (const ally of partyLiving) {
      const raw = hit(actor.atk * 0.78, ally.def);
      const damage = applyDamage(ally, raw);
      targets.push(ally.slot);
      record(events, {
        type: 'damage', slot: ally.slot, amount: damage, hp: ally.hp,
        guarded: ally.guard, down: ally.down,
      });
      if (ally.down) record(events, { type: 'down', slot: ally.slot });
    }
    return { move, targets, targetSlot: undefined };
  }

  const victim = chooseEnemyTarget(actor, partyLiving);
  if (!victim) return { error: 'no-living-target' };
  const raw = hit(actor.atk, victim.def);
  const damage = applyDamage(victim, raw);
  targets.push(victim.slot);
  record(events, {
    type: 'damage', slot: victim.slot, amount: damage, hp: victim.hp,
    guarded: victim.guard, down: victim.down,
  });
  if (victim.down) record(events, { type: 'down', slot: victim.slot });
  if (move === 'Drain') {
    const healed = applyHeal(actor, Math.ceil(damage / 2));
    record(events, { type: 'heal', slot: actor.slot, amount: healed, hp: actor.hp, source: 'drain' });
  }
  return { move, targets, targetSlot: victim.slot };
}

function finishTurn(actor) {
  actor.nextAt += 100 / actor.speed;
  actor.turnsTaken += 1;
}

function buildResult(run, combatants, lastAction, seq) {
  const key = run.checkpoint.encounter.key;
  const attempt = run.checkpoint.encounter.attempt;
  const partyLiving = combatants.some((c) => c.side === 'party' && alive(c));
  const enemyLiving = combatants.some((c) => c.side === 'enemy' && alive(c));
  const outcome = partyLiving && !enemyLiving ? 'victory' : 'defeat';
  const isFinal = run.step === run.stops.length - 1;
  const entrants = run.party.filter((m) => m.hp > 0);
  const party = entrants.map((m, i) => {
    const c = bySlot(combatants, i);
    return { slot: i, residentId: m.id, hp: c.hp, focus: c.focus, down: c.hp === 0 };
  });
  return {
    version: 1,
    id: checkpointIdOf(key, attempt, seq),
    runId: run.id,
    phase: 'result',
    seq,
    encounter: { ...run.checkpoint.encounter },
    result: {
      resultId: resultIdOf(key, attempt, seq),
      committedAtSeq: seq,
      outcome,
      terminal: outcome === 'defeat' ? true : isFinal,
      party,
    },
    combatants,
    lastAction,
  };
}

function continueTurn(run, combatants, lastAction, seq) {
  const actor = nextActor(combatants);
  if (actor.guard) {
    actor.guard = false;
    record(lastAction.events, { type: 'guard', slot: actor.slot, active: false });
  }
  const key = run.checkpoint.encounter.key;
  const attempt = run.checkpoint.encounter.attempt;
  return {
    version: 1,
    id: checkpointIdOf(key, attempt, seq),
    runId: run.id,
    phase: 'turn',
    seq,
    encounter: { ...run.checkpoint.encounter },
    actorSlot: actor.slot,
    combatants,
    lastAction,
  };
}

/**
 * Pure enemy intent for the current checkpoint. Repeatable and side-effect free.
 */
export function chooseEnemyIntent(save) {
  if (!isPlainObject(save) || !isPlainObject(save.run) || !isPlainObject(save.run.checkpoint)) {
    return { status: 'invalid', intent: null, reason: 'save-malformed' };
  }
  const checked = validateCheckpoint(save);
  if (!checked.valid || checked.mode !== 'resume') {
    return { status: 'invalid', intent: null, reason: checked.reason ?? 'checkpoint-invalid' };
  }
  const cp = save.run.checkpoint;
  const actor = bySlot(cp.combatants, cp.actorSlot);
  if (!actor || actor.side !== 'enemy') return { status: 'invalid', intent: null, reason: 'actor-not-enemy' };
  const move = enemyMove(actor);
  if (!move) return { status: 'invalid', intent: null, reason: 'enemy-definition-missing' };
  const intent = {
    checkpointId: cp.id,
    seq: cp.seq,
    actorSlot: actor.slot,
    action: move,
  };
  if (needsTarget(move)) {
    const victim = chooseEnemyTarget(actor, livingSide(cp.combatants, 'party'));
    if (!victim) return { status: 'invalid', intent: null, reason: 'no-living-target' };
    intent.targetSlot = victim.slot;
  }
  return { status: 'ready', intent, reason: null };
}

/**
 * Resolve one confirmed action against a save. Returns a cloned next save
 * without writing it. Stale or invalid intents leave the original save.
 */
export function resolveAction(save, intent) {
  if (!isPlainObject(save)) return reply('invalid', save, 'save-malformed');
  const parsed = readIntent(intent);
  if (!parsed) return reply('invalid', save, 'intent-malformed');

  const checked = validateCheckpoint(save);
  if (!checked.valid) return reply('invalid', save, checked.reason ?? 'checkpoint-invalid');
  if (checked.mode !== 'resume') return reply('invalid', save, 'phase-not-turn');

  const cp = save.run.checkpoint;
  if (parsed.checkpointId !== cp.id || parsed.seq !== cp.seq) {
    return reply('stale', save, 'intent-stale');
  }
  if (parsed.actorSlot !== cp.actorSlot) return reply('invalid', save, 'actor-mismatch');

  const actorNow = bySlot(cp.combatants, cp.actorSlot);
  if (!actorNow || !alive(actorNow)) return reply('invalid', save, 'actor-invalid');

  const next = clone(save);
  const run = next.run;
  const combatants = run.checkpoint.combatants;
  const actor = bySlot(combatants, run.checkpoint.actorSlot);
  const events = [];
  let resolved;

  if (actor.side === 'party') {
    const action = canonicalAction(parsed.action);
    resolved = resolvePartyAction(run, actor, action, parsed.targetSlot, combatants, events);
  } else {
    const expected = enemyMove(actor);
    const action = parsed.action;
    if (action !== expected && canonicalAction(action) !== expected) {
      return reply('invalid', save, 'action-invalid');
    }
    if (!needsTarget(expected) && parsed.targetSlot !== undefined) return reply('invalid', save, 'target-invalid');
    if (needsTarget(expected)) {
      const victim = chooseEnemyTarget(actor, livingSide(combatants, 'party'));
      if (!victim) return reply('invalid', save, 'no-living-target');
      if (parsed.targetSlot !== undefined && parsed.targetSlot !== victim.slot) {
        return reply('invalid', save, 'target-invalid');
      }
    }
    resolved = resolveEnemyAction(actor, combatants, events);
  }

  if (resolved.error) return reply('invalid', save, resolved.error);

  finishTurn(actor);
  const seq = cp.seq + 1;
  const lastAction = {
    seq,
    actorSlot: actor.slot,
    action: resolved.move,
    targets: resolved.targets,
    events,
  };

  const partyLiving = combatants.some((c) => c.side === 'party' && alive(c));
  const enemyLiving = combatants.some((c) => c.side === 'enemy' && alive(c));
  if (!partyLiving || !enemyLiving) {
    run.checkpoint = buildResult(run, combatants, lastAction, seq);
  } else {
    run.checkpoint = continueTurn(run, combatants, lastAction, seq);
  }

  const out = validateCheckpoint(next);
  if (!out.valid) return reply('invalid', save, out.reason ?? 'output-invalid');
  return reply('resolved', next, null);
}
