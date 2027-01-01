// Rootbound After - RA-04D expedition route transitions.
// Pure, dependency-free state transformations. No storage, browser APIs,
// randomness, timestamps or revision changes. Never mutates inputs.
// Loot, healing and boosts are read from the saved route definition only.

export const MATERIALS = Object.freeze(['wood', 'fibre', 'seed', 'shell']);
export const RETREAT_FACTOR = 0.5;
export const CLEAR_FACTOR = 1;

// camp.js guests species, used only for the existing eligibility rule:
// eligible = species is cat, or the resident is the story visitor.
const CAMP_SPECIES = Object.freeze({
  hero: 'cat',
  visitor: 'bird',
  kaya: 'cat',
  pip: 'cat',
  kopi: 'cat',
  sage: 'cat',
  guava: 'pigeon',
  fern: 'pigeon',
  kelp: 'otter',
  pebble: 'otter',
});

const BOOSTS = Object.freeze(['attack', 'defense', 'speed']);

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

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function clone(value) {
  return structuredClone(value);
}

const reply = (status, save, reason) => ({ status, save, reason });

/**
 * Original camp.js party eligibility (`camp.js` lines 73–76):
 * cats and the story visitor may remain in `save.party`.
 * Unknown ids are treated as ineligible, matching a missing guests entry.
 */
export function campPartyEligible(id) {
  if (id === 'visitor') return true;
  return CAMP_SPECIES[id] === 'cat';
}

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

function addMaterials(a, b) {
  const out = { ...a };
  for (const key of Object.keys(b)) {
    const sum = (out[key] ?? 0) + b[key];
    if (!Number.isSafeInteger(sum)) return null;
    out[key] = sum;
  }
  return out;
}

function rewardShare(bag, factor) {
  const loot = {};
  for (const [key, amount] of Object.entries(bag)) {
    const kept = Math.floor(amount * factor);
    if (!Number.isSafeInteger(kept) || kept < 0) return null;
    if (kept) loot[key] = kept;
  }
  return loot;
}

function isCombatStop(stop) {
  return Array.isArray(stop?.enemies) && stop.enemies.length > 0;
}

function readStop(stop) {
  if (!isPlainObject(stop) || !isNonBlankString(stop.name)) return { error: 'stop-malformed' };
  const loot = readMaterials(stop.loot);
  if (!loot) return { error: 'loot-invalid' };
  if (stop.heal !== undefined && (!isFiniteNumber(stop.heal) || stop.heal < 0 || stop.heal > 1)) {
    return { error: 'heal-invalid' };
  }
  if (stop.boost !== undefined) {
    if (!BOOSTS.includes(stop.boost) || !isCount(stop.amount) || !stop.amount) {
      return { error: 'boost-invalid' };
    }
  }
  if (stop.enemies !== undefined) {
    if (!Array.isArray(stop.enemies) || stop.enemies.length === 0
      || !stop.enemies.every(isNonBlankString)) {
      return { error: 'stop-enemies-invalid' };
    }
  }
  return { stop, loot };
}

function readStops(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return { error: 'itinerary-invalid' };
  for (const fork of stops) {
    if (!Array.isArray(fork) || fork.length === 0) return { error: 'itinerary-invalid' };
    for (const stop of fork) {
      const parsed = readStop(stop);
      if (parsed.error) return parsed;
    }
  }
  return { stops };
}

function readPartySnapshot(party, expectedIds) {
  if (!Array.isArray(party) || party.length === 0 || party.length > 4) {
    return { error: 'party-snapshot-invalid' };
  }
  if (!Array.isArray(expectedIds) || party.length !== expectedIds.length) {
    return { error: 'party-snapshot-invalid' };
  }
  const ids = new Set();
  for (let i = 0; i < party.length; i++) {
    const member = party[i];
    if (!isPlainObject(member) || !isNonBlankString(member.id) || member.id !== expectedIds[i]) {
      return { error: 'party-snapshot-invalid' };
    }
    if (ids.has(member.id)) return { error: 'party-snapshot-invalid' };
    ids.add(member.id);
    if (!isCount(member.maxHp) || member.maxHp < 1 || !isCount(member.hp) || member.hp > member.maxHp) {
      return { error: 'party-snapshot-invalid' };
    }
    if (!isFiniteNumber(member.attack) || member.attack < 0
      || !isFiniteNumber(member.defense) || member.defense < 0
      || !isFiniteNumber(member.speed) || member.speed <= 0) {
      return { error: 'party-snapshot-invalid' };
    }
  }
  return { party };
}

export function filterEligibleParty(party, isEligible) {
  if (!Array.isArray(party)) return { error: 'party-invalid' };
  const eligible = typeof isEligible === 'function' ? isEligible : campPartyEligible;
  const next = [];
  for (const id of party) {
    if (!isNonBlankString(id)) return { error: 'party-invalid' };
    let keep;
    try {
      keep = eligible(id);
    } catch {
      return { error: 'eligibility-threw' };
    }
    if (typeof keep !== 'boolean') {
      if (keep instanceof Promise) keep.catch(() => {});
      return { error: 'eligibility-invalid' };
    }
    if (keep) next.push(id);
  }
  if (!next.includes('hero') || next.length === 0 || next.length > 4
    || new Set(next).size !== next.length) {
    return { error: 'party-invalid' };
  }
  return { party: next };
}

function applyStopEffects(run, stop) {
  const bag = readMaterials(run.bag);
  if (!bag) return { error: 'bag-invalid' };
  const loot = readMaterials(stop.loot);
  if (!loot) return { error: 'loot-invalid' };
  const nextBag = addMaterials(bag, loot);
  if (!nextBag) return { error: 'overflow' };

  if (!Array.isArray(run.party) || run.party.length === 0) return { error: 'party-invalid' };
  const party = [];
  for (const member of run.party) {
    if (!isPlainObject(member)) return { error: 'party-invalid' };
    const next = { ...member };
    if (stop.heal) {
      if (!isCount(next.maxHp) || next.maxHp < 1 || !isCount(next.hp) || next.hp > next.maxHp) {
        return { error: 'party-hp-invalid' };
      }
      const healed = next.hp + Math.ceil(next.maxHp * stop.heal);
      if (!Number.isSafeInteger(healed)) return { error: 'overflow' };
      next.hp = Math.min(next.maxHp, healed);
    }
    if (stop.boost) {
      if (!isFiniteNumber(next[stop.boost])) return { error: 'boost-invalid' };
      const boosted = next[stop.boost] + stop.amount;
      if (!Number.isSafeInteger(boosted)) return { error: 'overflow' };
      next[stop.boost] = boosted;
    }
    party.push(next);
  }

  const bonus = Array.isArray(run.bonus) ? run.bonus.slice() : [];
  if (run.bonus !== undefined && !Array.isArray(run.bonus)) return { error: 'bonus-invalid' };
  if (stop.boost) bonus.push(`+${stop.amount} ${stop.boost}`);

  return { bag: nextBag, party, bonus };
}

function finishRun(save, result, factor, steps, isEligible) {
  const bag = readMaterials(save.run.bag);
  if (!bag) return reply('invalid', save, 'bag-invalid');
  const wallet = readMaterials(save.wallet);
  if (!wallet) return reply('invalid', save, 'wallet-invalid');
  const loot = rewardShare(bag, factor);
  if (!loot) return reply('invalid', save, 'overflow');
  const nextWallet = addMaterials(wallet, loot);
  if (!nextWallet) return reply('invalid', save, 'overflow');

  const filtered = filterEligibleParty(save.party, isEligible);
  if (filtered.error) return reply('invalid', save, filtered.error);

  const next = clone(save);
  next.wallet = nextWallet;
  if (result === 'Clear') {
    if (!isCount(save.wins) || !Number.isSafeInteger(save.wins + 1)) {
      return reply('invalid', save, 'wins-invalid');
    }
    next.wins = save.wins + 1;
  }
  next.report = { result, loot, steps };
  next.run = null;
  next.party = filtered.party;
  return reply('committed', next, result === 'Clear' ? 'clear' : 'retreat');
}

/**
 * Depart on a new expedition. `party` and `stops` must come from trusted
 * builders; callers cannot supply loot tables through this function's save.
 */
export function departExpedition(save, { party, stops } = {}) {
  if (!isPlainObject(save)) return reply('invalid', save, 'save-not-object');
  if (save.run != null) return reply('rejected', save, 'run-already-active');
  if (!isCount(save.count)) return reply('invalid', save, 'count-invalid');
  if (!Number.isSafeInteger(save.count + 1)) return reply('invalid', save, 'overflow');
  if (!Array.isArray(save.party) || save.party.length === 0) {
    return reply('invalid', save, 'party-invalid');
  }

  const snapshot = readPartySnapshot(party, save.party);
  if (snapshot.error) return reply('invalid', save, snapshot.error);
  const itinerary = readStops(stops);
  if (itinerary.error) return reply('invalid', save, itinerary.error);

  const next = clone(save);
  next.report = null;
  next.count = save.count + 1;
  // Match camp.js depart: no run.id, branch, checkpoint or battleStart.
  // The first successful battle-start commit assigns run.id.
  next.run = {
    step: 0,
    stops: clone(itinerary.stops),
    party: clone(snapshot.party),
    bag: {},
    bonus: [],
    pending: false,
  };
  return reply('committed', next, 'departed');
}

/**
 * Visit a non-combat route stop. Combat forks are rejected.
 * Caller-supplied loot, heal or boost values are ignored by requiring
 * the controller to pass only step and branch.
 */
export function visitRouteStop(save, { step, branch, isEligiblePartyMember } = {}) {
  if (!isPlainObject(save)) return reply('invalid', save, 'save-not-object');
  const run = save.run;
  if (!isPlainObject(run)) return reply('rejected', save, 'no-active-run');
  if (run.pending === true) return reply('rejected', save, 'pending-combat');
  if (run.pending !== false || run.checkpoint != null || run.battleStart != null || run.branch != null) {
    return reply('invalid', save, 'route-with-battle');
  }
  if (!isCount(step) || !isCount(branch)) return reply('invalid', save, 'step-or-branch-invalid');
  if (!isCount(run.step) || step !== run.step) return reply('stale', save, 'step-mismatch');
  if (!Array.isArray(run.stops) || run.step >= run.stops.length) {
    return reply('invalid', save, 'step-out-of-route');
  }
  const fork = run.stops[run.step];
  if (!Array.isArray(fork) || branch >= fork.length) {
    return reply('invalid', save, 'branch-out-of-route');
  }
  const parsed = readStop(fork[branch]);
  if (parsed.error) return reply('invalid', save, parsed.error);
  if (isCombatStop(parsed.stop)) return reply('rejected', save, 'combat-route');

  const applied = applyStopEffects(run, parsed.stop);
  if (applied.error) return reply('invalid', save, applied.error);
  if (!isCount(run.step) || !Number.isSafeInteger(run.step + 1)) {
    return reply('invalid', save, 'overflow');
  }

  const next = clone(save);
  next.run.bag = applied.bag;
  next.run.party = applied.party;
  next.run.bonus = applied.bonus;
  next.run.step = run.step + 1;
  next.run.pending = false;
  if (next.run.checkpoint != null || next.run.battleStart != null || next.run.branch != null) {
    return reply('invalid', save, 'route-with-battle');
  }

  if (next.run.step === next.run.stops.length) {
    return finishRun(next, 'Clear', CLEAR_FACTOR, next.run.step, isEligiblePartyMember);
  }
  return reply('committed', next, 'visited');
}

export function retreatExpedition(save, { isEligiblePartyMember } = {}) {
  if (!isPlainObject(save)) return reply('invalid', save, 'save-not-object');
  const run = save.run;
  if (!isPlainObject(run)) return reply('rejected', save, 'no-active-run');
  if (run.pending === true) return reply('rejected', save, 'pending-combat');
  if (run.pending !== false || run.checkpoint != null || run.battleStart != null || run.branch != null) {
    return reply('invalid', save, 'route-with-battle');
  }
  if (!isCount(run.step) || !Array.isArray(run.stops) || run.step >= run.stops.length) {
    return reply('invalid', save, 'route-invalid');
  }
  return finishRun(save, 'Retreat', RETREAT_FACTOR, run.step, isEligiblePartyMember);
}

export function dismissExpeditionReport(save) {
  if (!isPlainObject(save)) return reply('invalid', save, 'save-not-object');
  if (save.run != null) return reply('rejected', save, 'run-already-active');
  if (save.report == null) return reply('rejected', save, 'no-report');
  if (!isPlainObject(save.report)) return reply('invalid', save, 'report-invalid');
  const next = clone(save);
  next.report = null;
  return reply('committed', next, 'dismissed');
}
