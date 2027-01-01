// Rootbound After - RA-03D combat checkpoint validator.
// Pure, synchronous, deterministic. Never mutates, repairs or writes the save,
// never runs combat or settlement. Wraps the approved RA-01 classifier.

import { recoveryMode } from '../ra-01/recovery.mjs';

import { ENEMIES } from './enemies.mjs';

export const MATERIALS = Object.freeze(['wood', 'fibre', 'seed', 'shell']);
export const MAX_PARTY = 4;
export const FIRST_ENEMY_SLOT = 4;
export const FOCUS_MAX = 5;
// Upper bound on turns per combatant when re-accumulating nextAt, so a corrupt
// counter cannot force an unbounded loop. Far above any real battle length.
export const MAX_TURNS_PER_COMBATANT = 10000;

// ---------- small helpers ----------

const ok = (mode) => ({ valid: true, mode, reason: null });
const fail = (mode, reason) => ({ valid: false, mode, reason });

class Reject extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}
const reject = (reason) => { throw new Reject(reason); };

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

const encounterKeyOf = (runId, step, branch) => `${runId}:s${step}:b${branch}`;
const checkpointIdOf = (key, attempt, seq) => `${key}:a${attempt}:c${seq}`;
const resultIdOf = (key, attempt, seq) => `${key}:a${attempt}:r${seq}`;

function checkMaterials(map, reason) {
  if (!isPlainObject(map)) reject(reason);
  for (const k of Object.keys(map)) {
    if (!MATERIALS.includes(k) || !isCount(map[k])) reject(reason);
  }
}

// Same ordering as battle.js order(): lowest nextAt, highest speed, lowest slot.
function nextActor(combatants) {
  let best = null;
  for (const c of combatants) {
    if (c.hp <= 0) continue;
    if (!best || c.nextAt < best.nextAt
      || (c.nextAt === best.nextAt && (c.speed > best.speed
        || (c.speed === best.speed && c.slot < best.slot)))) {
      best = c;
    }
  }
  return best;
}

// Re-accumulate nextAt exactly as the game does (start at 100/speed, then
// += 100/speed per turn). Addition only, never multiplication.
function accumulatedNextAt(speed, turns) {
  const step = 100 / speed;
  let t = step;
  for (let i = 0; i < turns; i++) t += step;
  return t;
}

// ---------- receipts ----------

const RECEIPT_KEY = /^(.+):s(0|[1-9]\d*):b(0|[1-9]\d*)$/;

function readReceipts(save) {
  if (!has(save, 'settlementReceipts') || save.settlementReceipts === undefined) return [];
  const list = save.settlementReceipts;
  if (!Array.isArray(list)) reject('receipts-not-array');
  const out = [];
  const stepsByRun = new Map();
  for (const r of list) {
    if (!isPlainObject(r) || !isNonBlankString(r.resultId) || !isNonBlankString(r.runId)
      || !isNonBlankString(r.encounterKey) || !isPositiveCount(r.attempt)
      || (r.outcome !== 'victory' && r.outcome !== 'defeat') || typeof r.terminal !== 'boolean'
      || (r.outcome === 'defeat' && !r.terminal)) {
      reject('receipt-malformed');
    }
    const m = RECEIPT_KEY.exec(r.encounterKey);
    if (!m || m[1] !== r.runId) reject('receipt-key-invalid');
    const prefix = `${r.encounterKey}:a${r.attempt}:r`;
    if (!r.resultId.startsWith(prefix) || !/^[1-9]\d*$/.test(r.resultId.slice(prefix.length))) {
      reject('receipt-result-id-invalid');
    }
    const step = Number(m[2]);
    const steps = stepsByRun.get(r.runId) ?? [];
    if (steps.some((s) => s.step === step)) reject('receipt-duplicate-step');
    steps.push({ step, terminal: r.terminal });
    stepsByRun.set(r.runId, steps);
    out.push({ runId: r.runId, step, branch: Number(m[3]), terminal: r.terminal });
  }
  // A terminal receipt must be the only terminal one for its run and its highest step.
  for (const steps of stepsByRun.values()) {
    const terminals = steps.filter((s) => s.terminal);
    if (terminals.length > 1) reject('receipt-terminal-contradiction');
    if (terminals.length === 1 && steps.some((s) => s.step > terminals[0].step)) {
      reject('receipt-terminal-contradiction');
    }
  }
  return out;
}

// Receipts that belong to the active run must all be for earlier, non-terminal steps.
function checkReceiptsAgainstRun(receipts, run) {
  if (!isNonBlankString(run.id)) return;
  for (const r of receipts) {
    if (r.runId !== run.id) continue;
    if (r.terminal) reject('receipt-terminal-for-active-run');
    if (r.step === run.step) reject('encounter-already-settled');
    if (r.step > run.step) reject('receipt-ahead-of-run');
    if (!run.stops[r.step]?.[r.branch]?.enemies) reject('receipt-branch-invalid');
  }
}

// ---------- expedition snapshot ----------

function checkSnapshot(run) {
  if (!isCount(run.step)) reject('run-step-invalid');
  if (!Array.isArray(run.stops) || run.stops.length === 0) reject('run-stops-invalid');
  if (run.step >= run.stops.length) reject('run-step-out-of-route');
  for (const fork of run.stops) {
    if (!Array.isArray(fork) || fork.length === 0) reject('run-stops-invalid');
    for (const stop of fork) {
      if (!isPlainObject(stop)) reject('run-stops-invalid');
      if (has(stop, 'enemies') && (!Array.isArray(stop.enemies) || stop.enemies.length === 0
        || !stop.enemies.every(isNonBlankString))) reject('run-stop-enemies-invalid');
      checkMaterials(stop.loot, 'run-stop-loot-invalid');
    }
  }
  if (!Array.isArray(run.party) || run.party.length === 0 || run.party.length > MAX_PARTY) {
    reject('run-party-size-invalid');
  }
  const ids = new Set();
  for (const m of run.party) {
    if (!isPlainObject(m) || !isNonBlankString(m.id)) reject('run-party-member-invalid');
    if (ids.has(m.id)) reject('run-party-duplicate');
    ids.add(m.id);
    if (!isPositiveCount(m.maxHp) || !isCount(m.hp) || m.hp > m.maxHp) reject('run-party-hp-invalid');
    if (!isFiniteNonNegative(m.attack) || !isFiniteNonNegative(m.defense) || !isPositiveFinite(m.speed)) {
      reject('run-party-stats-invalid');
    }
  }
  checkMaterials(run.bag, 'run-bag-invalid');
  if (has(run, 'bonus') && !Array.isArray(run.bonus)) reject('run-bonus-invalid');
}

// ---------- boundary ----------

function checkBoundary(run, key, stop, entrants) {
  const bs = run.battleStart;
  if (bs === undefined || bs === null) reject('boundary-missing');
  if (!isPlainObject(bs)) reject('boundary-malformed');
  if (bs.encounterKey !== key || bs.step !== run.step || bs.branch !== run.branch) reject('boundary-identity-mismatch');
  if (!isPositiveCount(bs.attempt)) reject('boundary-attempt-invalid');
  if (bs.initialCheckpointId !== checkpointIdOf(key, bs.attempt, 0)) reject('boundary-initial-id-mismatch');
  if (!Array.isArray(bs.enemies) || bs.enemies.length !== stop.enemies.length) reject('boundary-enemies-mismatch');
  stop.enemies.forEach((kind, i) => {
    const e = bs.enemies[i];
    if (!isPlainObject(e) || e.slot !== FIRST_ENEMY_SLOT + i || e.kind !== kind) reject('boundary-enemies-mismatch');
  });
  if (!Array.isArray(bs.partyEntry) || bs.partyEntry.length !== entrants.length) reject('boundary-party-mismatch');
  entrants.forEach((m, i) => {
    const e = bs.partyEntry[i];
    if (!isPlainObject(e) || e.slot !== i || e.residentId !== m.id || e.hp !== m.hp) reject('boundary-party-mismatch');
  });
  return bs;
}

// ---------- combatants ----------

function checkCombatants(cp, entrants, bs, enemyDefs, { initial }) {
  if (!Array.isArray(cp.combatants)) reject('combatants-missing');
  const expected = entrants.length + bs.enemies.length;
  if (cp.combatants.length !== expected) reject('combatants-count-mismatch');
  const bySlot = new Map();
  for (const c of cp.combatants) {
    if (!isPlainObject(c) || !isCount(c.slot)) reject('combatant-malformed');
    if (bySlot.has(c.slot)) reject('combatant-duplicate-slot');
    bySlot.set(c.slot, c);
  }
  const list = [];
  entrants.forEach((m, i) => {
    const c = bySlot.get(i);
    if (!c || c.side !== 'party' || c.residentId !== m.id) reject('combatant-party-mismatch');
    if (c.maxHp !== m.maxHp || c.atk !== m.attack || c.def !== m.defense || c.speed !== m.speed) {
      reject('combatant-party-stats-mismatch');
    }
    if (!Number.isInteger(c.focus) || c.focus < 0 || c.focus > FOCUS_MAX) reject('combatant-focus-invalid');
    list.push(c);
  });
  bs.enemies.forEach((e, i) => {
    const c = bySlot.get(FIRST_ENEMY_SLOT + i);
    if (!c || c.side !== 'enemy' || c.kind !== e.kind) reject('combatant-enemy-mismatch');
    if (c.guard === true) reject('enemy-guard-invalid');
    if (has(c, 'focus') || has(c, 'residentId')) reject('combatant-enemy-fields-invalid');
    if (!isPositiveCount(c.maxHp) || !isFiniteNonNegative(c.atk) || !isFiniteNonNegative(c.def)) {
      reject('combatant-enemy-stats-invalid');
    }
    if (enemyDefs) {
      const d = enemyDefs[e.kind];
      if (!isPlainObject(d)) reject('enemy-definition-missing');
      if (c.maxHp !== d.maxHp || c.atk !== d.atk || c.def !== d.def || c.speed !== d.speed) {
        reject('combatant-enemy-stats-mismatch');
      }
    }
    list.push(c);
  });
  let turnSum = 0;
  for (const c of list) {
    if (!isCount(c.hp) || c.hp > c.maxHp) reject('combatant-hp-invalid');
    if (typeof c.down !== 'boolean' || c.down !== (c.hp === 0)) reject('combatant-down-invalid');
    if (typeof c.guard !== 'boolean') reject('combatant-guard-invalid');
    if (!isPositiveFinite(c.speed)) reject('combatant-speed-invalid');
    if (!isCount(c.turnsTaken)) reject('combatant-turns-invalid');
    if (c.turnsTaken > MAX_TURNS_PER_COMBATANT) reject('turn-limit');
    if (!isFiniteNonNegative(c.nextAt)) reject('combatant-next-at-invalid');
    if (c.nextAt !== accumulatedNextAt(c.speed, c.turnsTaken)) reject('combatant-next-at-mismatch');
    turnSum += c.turnsTaken;
  }
  if (turnSum !== cp.seq) reject('combatant-turns-seq-mismatch');
  if (initial) {
    for (const c of list) {
      if (c.turnsTaken !== 0 || c.guard) reject('initial-state-invalid');
      if (c.side === 'party' ? c.hp !== entrants[c.slot].hp : c.hp !== c.maxHp) reject('initial-state-invalid');
    }
  }
  return list;
}

// ---------- phases ----------

function checkTurn(cp, key, attempt, entrants, bs, enemyDefs) {
  const initial = cp.seq === 0;
  if (initial && cp.id !== bs.initialCheckpointId) reject('initial-id-mismatch');
  if (initial ? cp.lastAction !== null : !isPlainObject(cp.lastAction)) reject('last-action-invalid');
  if (!initial && cp.lastAction.seq !== cp.seq) reject('last-action-invalid');
  const list = checkCombatants(cp, entrants, bs, enemyDefs, { initial });
  const party = list.filter((c) => c.side === 'party');
  const foes = list.filter((c) => c.side === 'enemy');
  if (!party.some((c) => c.hp > 0) || !foes.some((c) => c.hp > 0)) reject('turn-battle-already-decided');
  const actor = nextActor(list);
  if (cp.actorSlot !== actor.slot) reject('actor-mismatch');
  if (actor.guard) reject('actor-guard-not-expired');
}

function checkResult(cp, key, attempt, entrants, bs, enemyDefs, isFinal) {
  if (cp.seq < 1) reject('result-seq-invalid');
  const r = cp.result;
  if (!isPlainObject(r)) reject('result-malformed');
  if (r.resultId !== resultIdOf(key, attempt, cp.seq)) reject('result-id-mismatch');
  if (r.committedAtSeq !== cp.seq) reject('result-seq-mismatch');
  if (r.outcome !== 'victory' && r.outcome !== 'defeat') reject('result-outcome-invalid');
  if (typeof r.terminal !== 'boolean') reject('result-terminal-invalid');
  if (r.outcome === 'defeat' && !r.terminal) reject('result-defeat-not-terminal');
  if (r.outcome === 'victory' && r.terminal !== isFinal) reject('result-terminal-contradicts-route');
  if (!Array.isArray(r.party) || r.party.length !== entrants.length) reject('result-party-mismatch');
  const bySlot = new Map();
  for (const p of r.party) {
    if (!isPlainObject(p) || !isCount(p.slot) || bySlot.has(p.slot)) reject('result-party-mismatch');
    bySlot.set(p.slot, p);
  }
  entrants.forEach((m, i) => {
    const p = bySlot.get(i);
    if (!p || p.residentId !== m.id) reject('result-party-mismatch');
    if (!isCount(p.hp) || p.hp > m.maxHp) reject('result-party-hp-invalid');
    if (!Number.isInteger(p.focus) || p.focus < 0 || p.focus > FOCUS_MAX) reject('result-party-focus-invalid');
    if (typeof p.down !== 'boolean' || p.down !== (p.hp === 0)) reject('result-party-down-invalid');
  });
  const survivors = r.party.filter((p) => p.hp > 0).length;
  if (r.outcome === 'victory' && survivors === 0) reject('result-victory-without-survivor');
  if (r.outcome === 'defeat' && survivors > 0) reject('result-defeat-with-survivor');

  // Optional final combatant state: must agree with the outcome on both sides.
  if (has(cp, 'combatants') && cp.combatants !== undefined && cp.combatants !== null) {
    const list = checkCombatants(cp, entrants, bs, enemyDefs, { initial: false });
    const party = list.filter((c) => c.side === 'party');
    const foes = list.filter((c) => c.side === 'enemy');
    for (const c of party) {
      const p = bySlot.get(c.slot);
      if (c.hp !== p.hp || c.focus !== p.focus) reject('result-combatants-party-mismatch');
    }
    if (r.outcome === 'victory' && foes.some((c) => c.hp > 0)) reject('result-victory-enemy-standing');
    if (r.outcome === 'defeat' && !foes.some(c => c.hp > 0)) reject('result-no-survivors');
    if (r.outcome === 'defeat' && party.some((c) => c.hp > 0)) reject('result-defeat-party-standing');
  }
}

// Full payload check for a checkpoint that already passed the RA-01 envelope.
function checkPayload(run, key, bs, entrants, enemyDefs, isFinal) {
  const cp = run.checkpoint;
  const enc = cp.encounter;
  if (!isPlainObject(enc)) reject('encounter-malformed');
  if (enc.key !== key || enc.step !== run.step || enc.branch !== run.branch) reject('encounter-mismatch');
  if (enc.attempt !== bs.attempt) reject('attempt-mismatch');
  if (!isCount(cp.seq)) reject('seq-invalid');
  if (cp.id !== checkpointIdOf(key, bs.attempt, cp.seq)) reject('checkpoint-id-mismatch');
  if (cp.phase === 'turn') checkTurn(cp, key, bs.attempt, entrants, bs, enemyDefs);
  else checkResult(cp, key, bs.attempt, entrants, bs, enemyDefs, isFinal);
}

// ---------- main ----------

/**
 * @param save    Parsed camp save (rootboundAfter.camp.v1).
 * @param options Optional. { enemyDefinitions: { [kind]: { maxHp, atk, def, speed } } }
 *                When supplied, enemy combat stats are checked against it.
 */
export function validateCheckpoint(save, options) {
  try {
    return classify(save, options);
  } catch (e) {
    if (e instanceof Reject) return fail('blocked', e.reason);
    return fail('blocked', 'validator-error');
  }
}

function classify(save, options) {
  if (!isPlainObject(save)) return fail('blocked', 'save-malformed');
  let enemyDefs = ENEMIES;
  if (options !== undefined) {
    if (!isPlainObject(options)) return fail('blocked', 'options-malformed');
    if (options.enemyDefinitions !== undefined) {
      if (!isPlainObject(options.enemyDefinitions)) return fail('blocked', 'options-malformed');
      enemyDefs = options.enemyDefinitions;
    }
  }

  const receipts = readReceipts(save);
  const run = save.run;
  if (run != null && !isPlainObject(run)) return fail('blocked', 'run-malformed');
  checkMaterials(save.wallet, 'wallet-invalid');
  if (has(save,'rev') && !isCount(save.rev)) reject('rev-invalid');
  if (run === undefined || run === null) {
    return recoveryMode(run) === 'idle' ? ok('idle') : fail('blocked', 'classifier-disagreement');
  }


  // Never downgrade a newer checkpoint, pending or not.
  const cp = run.checkpoint;
  if (isPlainObject(cp) && typeof cp.version === 'number' && cp.version > 1) {
    return fail('future', 'checkpoint-version-unsupported');
  }

  checkSnapshot(run);
  checkReceiptsAgainstRun(receipts, run);

  const base = recoveryMode(run);
  if (typeof run.pending !== 'boolean') reject('pending-invalid');
  if (has(run,'id') && !isNonBlankString(run.id)) reject('run-id-invalid');
  if (!isCount(save.wins)) reject('wins-invalid');
  for (const fork of run.stops) for (const stop of fork) {
    for (const kind of stop.enemies ?? []) {
      if (!has(enemyDefs, kind) || !isPlainObject(enemyDefs[kind])) reject('enemy-definition-missing');
    }
  }
  if (base === 'route') {
    if (cp != null || run.battleStart != null || run.branch != null) reject('route-with-battle');
    return ok('route');
  }
  if (!run.party.some(m => m.hp > 0)) reject('run-no-living-entrants');

  // Pending from here on.
  const isLegacy = !has(run, 'id') || run.id === undefined;
  if (isLegacy) {
    if ((has(run, 'checkpoint') && run.checkpoint !== undefined && run.checkpoint !== null)
      || (has(run, 'battleStart') && run.battleStart !== undefined && run.battleStart !== null)) {
      return fail('blocked', 'legacy-run-with-modern-data');
    }
    const fork = run.stops[run.step];
    if (!fork.some((s) => has(s, 'enemies'))) return fail('blocked', 'legacy-pending-without-battle');
    if (run.branch != null) reject('legacy-run-with-modern-data');
    return fail('retry', 'legacy-pending-encounter');
  }

  if (!isNonBlankString(run.id)) return fail('blocked', 'run-id-invalid');
  if (!isCount(run.branch)) return fail('blocked', 'run-branch-invalid');
  const fork = run.stops[run.step];
  if (run.branch >= fork.length) return fail('blocked', 'run-branch-out-of-route');
  const stop = fork[run.branch];
  if (!has(stop, 'enemies')) return fail('blocked', 'run-branch-not-battle');

  const key = encounterKeyOf(run.id, run.step, run.branch);
  const entrants = run.party.filter((m) => m.hp > 0);
  if (entrants.length === 0) return fail('blocked', 'run-no-living-entrants');
  const bs = checkBoundary(run, key, stop, entrants);   // throws -> blocked
  const isFinal = run.step === run.stops.length - 1;

  if (base === 'retry') return fail('retry', 'checkpoint-envelope-invalid');

  // resume or settle: any payload defect is a damaged checkpoint with a verified boundary.
  try {
    checkPayload(run, key, bs, entrants, enemyDefs, isFinal);
  } catch (e) {
    if (e instanceof Reject) return fail(e.reason === 'turn-limit' ? 'blocked' : 'retry', e.reason);
    throw e;
  }
  return ok(base);
}
