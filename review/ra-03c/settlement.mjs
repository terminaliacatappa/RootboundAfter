// Rootbound After - RA-03C expedition settlement.
// Pure, dependency-free state transformation. No storage, browser APIs,
// randomness, timestamps or revision changes. Never mutates inputs.

export const MATERIALS = Object.freeze(['wood', 'fibre', 'seed', 'shell']);
export const RECEIPT_LIMIT = 100;

const DEFEAT_SHARE_DIVISOR = 4; // 25%, rounded down per material

// ---------- helpers ----------

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function clone(value) {
  return structuredClone(value);
}

// Returns a normalised material map, or null if invalid.
function readMaterials(map) {
  if (!isPlainObject(map)) return null;
  const out = {};
  for (const key of Object.keys(map)) {
    if (!MATERIALS.includes(key)) return null;
    if (!isCount(map[key])) return null;
    out[key] = map[key];
  }
  return out;
}

// Adds b into a (both normalised). Returns null on overflow.
function addMaterials(a, b) {
  const out = { ...a };
  for (const key of Object.keys(b)) {
    const sum = (out[key] ?? 0) + b[key];
    if (!Number.isSafeInteger(sum)) return null;
    out[key] = sum;
  }
  return out;
}

function nonZero(map) {
  const out = {};
  for (const key of MATERIALS) if (map[key] > 0) out[key] = map[key];
  return out;
}

function encounterKeyOf(runId, step, branch) {
  return `${runId}:s${step}:b${branch}`;
}

const reply = (status, save, reason) => ({ status, save, reason });

// ---------- request ----------

function readRequest(request) {
  if (!isPlainObject(request)) return null;
  const { runId, step, branch, attempt, checkpointId, resultId } = request;
  if (!isNonBlankString(runId) || !isCount(step) || !isCount(branch)) return null;
  if (!isCount(attempt) || attempt < 1) return null;
  if (!isNonBlankString(checkpointId) || !isNonBlankString(resultId)) return null;
  return { runId, step, branch, attempt, checkpointId, resultId };
}

// ---------- main ----------

export function settleResult(save, request) {
  if (!isPlainObject(save)) return reply('invalid', save, 'save-not-object');
  const req = readRequest(request);
  if (!req) return reply('invalid', save, 'request-malformed');

  // Receipts: missing counts as none (older saves); anything else must be well-formed.
  const receipts = save.settlementReceipts === undefined ? [] : save.settlementReceipts;
  if (!Array.isArray(receipts)) return reply('invalid', save, 'receipts-not-array');
  const seenSteps = new Set();
  for (const r of receipts) {
    if (!isPlainObject(r) || !isNonBlankString(r.resultId) || !isNonBlankString(r.runId)
      || !isNonBlankString(r.encounterKey) || !isCount(r.attempt) || !r.attempt
      || !['victory','defeat'].includes(r.outcome) || typeof r.terminal !== 'boolean'
      || (r.outcome === 'defeat' && !r.terminal)) {
      return reply('invalid', save, 'receipt-malformed');
    }
    const match = /:s(0|[1-9]\d*):b(0|[1-9]\d*)$/.exec(r.encounterKey);
    const prefix = r.encounterKey + ':a' + r.attempt + ':r';
    if (!match || r.encounterKey !== r.runId + match[0] || !r.resultId.startsWith(prefix)
      || !/^[1-9]\d*$/.test(r.resultId.slice(prefix.length))) {
      return reply('invalid', save, 'receipt-id-invalid');
    }
    const stepKey = r.runId + ':s' + match[1];
    if (seenSteps.has(stepKey)) return reply('invalid', save, 'duplicate-step');
    seenSteps.add(stepKey);
  }

  // Already settled: by result id, or by encounter (any attempt).
  const requestKey = encounterKeyOf(req.runId, req.step, req.branch);
  if (receipts.some((r) => r.resultId === req.resultId
    || (r.runId === req.runId && r.encounterKey === requestKey))) {
    return reply('already-settled', save, 'receipt-exists');
  }

  // Active pending expedition that matches the request.
  const run = save.run;
  if (run === undefined || run === null) return reply('stale', save, 'no-active-run');
  if (!isPlainObject(run)) return reply('invalid', save, 'run-not-object');
  if (run.pending !== true) return reply('stale', save, 'run-not-pending');
  if (!isNonBlankString(run.id)) return reply('invalid', save, 'run-id-invalid');
  if (run.id !== req.runId) return reply('stale', save, 'run-id-mismatch');
  if (!isCount(run.step) || !isCount(run.branch)) return reply('invalid', save, 'run-step-branch-invalid');
  if (run.step !== req.step || run.branch !== req.branch) return reply('stale', save, 'step-branch-mismatch');

  for (const r of receipts) {
    if (r.runId !== run.id) continue;
    const step = Number(r.encounterKey.slice(run.id.length + 2, r.encounterKey.lastIndexOf(':b')));
    if (r.terminal || step >= run.step) return reply('invalid', save, 'receipt-conflict');
  }

  // Route and selected branch.
  if (!Array.isArray(run.stops) || run.step >= run.stops.length) return reply('invalid', save, 'step-out-of-route');
  const branches = run.stops[run.step];
  if (!Array.isArray(branches) || run.branch >= branches.length) return reply('invalid', save, 'branch-out-of-route');
  const stop = branches[run.branch];
  if (!isPlainObject(stop)) return reply('invalid', save, 'stop-malformed');
  const loot = readMaterials(stop.loot);
  if (!loot) return reply('invalid', save, 'loot-invalid');
  const isFinal = run.step === run.stops.length - 1;

  // Materials.
  const bag = readMaterials(run.bag);
  if (!bag) return reply('invalid', save, 'bag-invalid');
  const wallet = readMaterials(save.wallet);
  if (!wallet) return reply('invalid', save, 'wallet-invalid');

  // Party snapshot (authoritative).
  if (!Array.isArray(run.party)) return reply('invalid', save, 'party-not-array');
  const members = new Map();
  for (const m of run.party) {
    if (!isPlainObject(m) || !isNonBlankString(m.id) || members.has(m.id)) return reply('invalid', save, 'party-member-invalid');
    if (!isCount(m.maxHp) || m.maxHp < 1 || !isCount(m.hp) || m.hp > m.maxHp) return reply('invalid', save, 'party-hp-invalid');
    members.set(m.id, m);
  }

  // Battle-start boundary.
  const bs = run.battleStart;
  const key = encounterKeyOf(run.id, run.step, run.branch);
  if (!isPlainObject(bs)) return reply('invalid', save, 'battle-start-missing');
  if (bs.encounterKey !== key || bs.step !== run.step || bs.branch !== run.branch
    || !isCount(bs.attempt) || bs.attempt < 1) {
    return reply('invalid', save, 'battle-start-mismatch');
  }
  if (!Array.isArray(bs.partyEntry)) return reply('invalid', save, 'party-entry-invalid');
  if (bs.initialCheckpointId !== key + ':a' + bs.attempt + ':c0'
    || !Array.isArray(stop.enemies) || !stop.enemies.length || !Array.isArray(bs.enemies)
    || bs.enemies.length !== stop.enemies.length
    || stop.enemies.some((kind,i) => !isNonBlankString(kind)
      || bs.enemies[i]?.slot !== 4+i || bs.enemies[i]?.kind !== kind)) {
    return reply('invalid',save,'battle-start-enemies-or-id');
  }
  const entrants = run.party.filter(m => m.hp > 0);
  if (members.size > 4 || !entrants.length || bs.partyEntry.length !== entrants.length) {
    return reply('invalid',save,'party-entry-count');
  }
  const entryIds = new Set();
  for (const e of bs.partyEntry) {
    if (!isPlainObject(e) || !isNonBlankString(e.residentId) || entryIds.has(e.residentId)) {
      return reply('invalid', save, 'party-entry-invalid');
    }
    const m = members.get(e.residentId);
    if (!m || e.slot !== entryIds.size || entrants[e.slot] !== m || e.hp !== m.hp || m.hp === 0) return reply('invalid', save, 'party-entry-conflict');
    entryIds.add(e.residentId);
  }

  // Checkpoint envelope and identity.
  const cp = run.checkpoint;
  if (!isPlainObject(cp) || cp.version !== 1 || cp.runId !== run.id || !isPlainObject(cp.encounter)) {
    return reply('invalid', save, 'checkpoint-malformed');
  }
  const enc = cp.encounter;
  if (enc.key !== key || enc.step !== run.step || enc.branch !== run.branch) {
    return reply('invalid', save, 'encounter-mismatch');
  }
  if (enc.attempt !== bs.attempt) return reply('invalid', save, 'attempt-boundary-mismatch');
  if (enc.attempt !== req.attempt) return reply('stale', save, 'attempt-mismatch');
  if (cp.id !== req.checkpointId) return reply('stale', save, 'checkpoint-id-mismatch');
  if (cp.phase !== 'result') return reply('invalid', save, 'phase-not-result');
  if (!isCount(cp.seq) || !cp.seq || cp.id !== `${key}:a${enc.attempt}:c${cp.seq}`) {
    return reply('invalid', save, 'checkpoint-seq-invalid');
  }

  // Result.
  const result = cp.result;
  if (!isPlainObject(result)) return reply('invalid', save, 'result-malformed');
  if (result.resultId !== req.resultId) return reply('stale', save, 'result-id-mismatch');
  if (result.resultId !== `${key}:a${enc.attempt}:r${cp.seq}` || result.committedAtSeq !== cp.seq) {
    return reply('invalid', save, 'result-seq-mismatch');
  }
  const { outcome, terminal } = result;
  if (outcome !== 'victory' && outcome !== 'defeat') return reply('invalid', save, 'outcome-invalid');
  if (typeof terminal !== 'boolean') return reply('invalid', save, 'terminal-invalid');
  if (outcome === 'defeat' && terminal !== true) return reply('invalid', save, 'defeat-not-terminal');
  if (outcome === 'victory' && terminal !== isFinal) return reply('invalid', save, 'terminal-contradicts-route');

  // Result party: exactly the combatants who entered battle.
  if (!Array.isArray(result.party)) return reply('invalid', save, 'result-party-invalid');
  const hpById = new Map();
  const slots = new Set();
  for (const p of result.party) {
    if (!isPlainObject(p) || !isNonBlankString(p.residentId) || hpById.has(p.residentId)) {
      return reply('invalid', save, 'result-party-member-invalid');
    }
    if (!entryIds.has(p.residentId)) return reply('invalid', save, 'result-party-not-in-battle');
    if (!isCount(p.slot) || p.slot > 3 || slots.has(p.slot)) return reply('invalid', save, 'result-party-slot-invalid');
    const m = members.get(p.residentId);
    if (entrants[p.slot] !== m || !isCount(p.focus) || p.focus > 5) return reply('invalid',save,'result-slot-or-focus');
    if (!isCount(p.hp) || p.hp > m.maxHp) return reply('invalid', save, 'result-party-hp-invalid');
    if (p.down !== (p.hp === 0)) return reply('invalid', save, 'result-party-down-invalid');
    slots.add(p.slot);
    hpById.set(p.residentId, p.hp);
  }
  if (hpById.size !== entryIds.size) return reply('invalid', save, 'result-party-incomplete');
  if (outcome === 'victory' && ![...hpById.values()].some((hp) => hp > 0)) {
    return reply('invalid', save, 'victory-without-survivor');
  }
  if (outcome === 'defeat' && [...hpById.values()].some((hp) => hp > 0)) {
    return reply('invalid', save, 'defeat-with-survivor');
  }

  // ---------- apply ----------
  const next = clone(save);
  const receipt = {
    resultId: result.resultId,
    runId: run.id,
    encounterKey: key,
    attempt: enc.attempt,
    outcome,
    terminal,
  };

  if (outcome === 'victory' && !isFinal) {
    const newBag = addMaterials(bag, loot);
    if (!newBag) return reply('invalid', save, 'overflow');
    const nr = next.run;
    nr.bag = newBag;
    nr.party = nr.party.map((m) => (hpById.has(m.id) ? { ...m, hp: hpById.get(m.id) } : m));
    nr.step = run.step + 1;
    nr.pending = false;
    nr.checkpoint = null;
    nr.battleStart = null;
    nr.branch = null;
  } else if (outcome === 'victory') {
    const finalBag = addMaterials(bag, loot);
    if (!finalBag) return reply('invalid', save, 'overflow');
    const newWallet = addMaterials(wallet, finalBag);
    if (!newWallet) return reply('invalid', save, 'overflow');
    if (!isCount(save.wins) || !Number.isSafeInteger(save.wins + 1)) return reply('invalid', save, 'wins-invalid');
    next.wallet = newWallet;
    next.wins = save.wins + 1;
    next.report = { result: 'Clear', loot: nonZero(finalBag), steps: run.step + 1 };
    next.run = null;
  } else {
    const share = {};
    for (const k of Object.keys(bag)) share[k] = Math.floor(bag[k] / DEFEAT_SHARE_DIVISOR);
    const newWallet = addMaterials(wallet, share);
    if (!newWallet) return reply('invalid', save, 'overflow');
    next.wallet = newWallet;
    next.report = { result: 'Defeat', loot: nonZero(share), steps: run.step };
    next.run = null;
  }

  // Receipts: append, then trim oldest unprotected beyond the limit.
  const protectedRunId = next.run ? next.run.id : null;
  const list = [...(next.settlementReceipts ?? []), receipt];
  let excess = list.length - RECEIPT_LIMIT;
  const kept = [];
  for (const r of list) {
    if (excess > 0 && r.runId !== protectedRunId) { excess -= 1; continue; }
    kept.push(r);
  }
  next.settlementReceipts = kept;

  return reply('committed', next, outcome === 'defeat' ? 'defeat' : (isFinal ? 'final-victory' : 'intermediate-victory'));
}
