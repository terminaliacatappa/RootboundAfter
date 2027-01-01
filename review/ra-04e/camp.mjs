// Rootbound After - RA-04E camp builders and economy rules.
// Faithful ports of camp.js initial camp, party snapshots, itinerary rolls,
// eligibility and ordinary camp mutations. No storage, DOM, or playable
// activation. Never mutates caller objects. Does not invent Focus defaults.

export const MATERIALS = Object.freeze(['wood', 'fibre', 'seed', 'shell']);
export const JOB_RESOURCES = Object.freeze(['wood', 'fibre', 'seed']);
export const JOB_DURATION_MS = 60000;
export const JOB_YIELD = 2;
export const MAX_PARTY = 4;
export const MAX_LEVEL = 5;
export const MAX_HOME_LEVEL = 2;

// camp.js lines 6–10
export const HOMES = Object.freeze({
  cat: Object.freeze({ name: 'Cat shelter', beds: 2, price: Object.freeze({ wood: 5, fibre: 4, shell: 1 }) }),
  pigeon: Object.freeze({ name: 'Pigeon roost', beds: 1, price: Object.freeze({ wood: 3, fibre: 2 }) }),
  otter: Object.freeze({ name: 'Otter holt', beds: 1, price: Object.freeze({ wood: 2, fibre: 3 }) }),
});

// camp.js lines 12–20
export const GEAR = Object.freeze({
  claw: Object.freeze({ name: 'Shell claw', price: Object.freeze({ wood: 2, fibre: 2, shell: 1 }), effect: Object.freeze({ attack: 3 }) }),
  bark: Object.freeze({ name: 'Bark guard', price: Object.freeze({ wood: 3, fibre: 1 }), effect: Object.freeze({ defense: 1 }) }),
  charm: Object.freeze({ name: 'Tide charm', price: Object.freeze({ fibre: 4, shell: 2 }), effect: Object.freeze({ speed: 4 }) }),
  vest: Object.freeze({ name: 'Woven vest', price: Object.freeze({ wood: 3, fibre: 4, shell: 1 }), effect: Object.freeze({ maxHp: 12 }) }),
  scarf: Object.freeze({ name: 'Coral scarf', price: Object.freeze({ fibre: 2 }), color: '#ed6149' }),
  flower: Object.freeze({ name: 'Golden bloom', price: Object.freeze({ seed: 2, fibre: 1 }), color: '#ffcd42' }),
  bandana: Object.freeze({ name: 'Sea bandana', price: Object.freeze({ shell: 1, fibre: 3 }), color: '#48d5cb' }),
});

// camp.js lines 21–31. Stats are [hp, atk, def, spd].
export const GUESTS = Object.freeze({
  visitor: Object.freeze(['Bird', 'bird', Object.freeze([25, 8, 1, 18])]),
  kaya: Object.freeze(['Kaya', 'cat', Object.freeze([34, 10, 2, 15]), 'Calico', '#fff0cc', '#322632', '#ea782c', 'Round']),
  pip: Object.freeze(['Pip', 'cat', Object.freeze([29, 11, 1, 17]), 'Tuxedo', '#312b39', '#fff3da', '#aaaaae', 'Kitten']),
  kopi: Object.freeze(['Kopi', 'cat', Object.freeze([40, 9, 3, 12]), 'Colourpoint', '#f2dcb6', '#584143', '#885f51', 'Broad']),
  sage: Object.freeze(['Sage', 'cat', Object.freeze([33, 11, 2, 14]), 'Marbled', '#a2a6b0', '#414253', '#edeacd', 'Lynx']),
  guava: Object.freeze(['Guava', 'pigeon', Object.freeze([25, 8, 1, 18])]),
  fern: Object.freeze(['Fern', 'pigeon', Object.freeze([28, 8, 1, 17])]),
  kelp: Object.freeze(['Kelp', 'otter', Object.freeze([40, 9, 3, 12])]),
  pebble: Object.freeze(['Pebble', 'otter', Object.freeze([36, 10, 3, 12])]),
});

// cast.js line 3. Hero design is not stored on the camp save.
export const HERO_DESIGN_DEFAULT = Object.freeze({
  style: 'Original', face: 'Freddie', floof: 50, ink: '#39262b', accent: '#e67b31',
  build: 50, head: 50, fur: 50, ears: 50, angle: 50, paws: 50, tail: 50, plume: 50,
  curve: 'Full', toes: 'Soft', earType: 'Pointed', coat: '#c99d62', mark: '#fff0cc',
  eye: '#dcba2c', pattern: 'Natural',
});

// play/game.js line 13 defaults when no profile is present.
export const DEFAULT_HERO = Object.freeze({
  name: 'Freddie',
  design: HERO_DESIGN_DEFAULT,
});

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
  return value == null ? value : structuredClone(value);
}

function fail(reason) {
  return { ok: false, reason };
}

function ok(extra = {}) {
  return { ok: true, reason: null, ...extra };
}

// camp.js line 57
export function blankUnit() {
  return { level: 1, equipment: null, cosmetic: null, items: [], job: null };
}

// camp.js line 58
export function createInitialCamp() {
  return {
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
    homes: { cat: 1, pigeon: 0, otter: 0 },
    units: { hero: blankUnit() },
    party: ['hero'],
    run: null,
    count: 0,
    wins: 0,
    report: null,
  };
}

// camp.js lines 32–35
export function craftDesign(info) {
  const [name, species, , style, coat, ink, accent, face] = info;
  if (species !== 'cat') return null;
  return {
    face, style, coat, ink, accent,
    eye: name === 'Pip' ? '#86cacc' : '#e4bd40',
    mark: '#fff0cc', pattern: 'Natural',
    head: 50, floof: name === 'Sage' ? 72 : 44, build: name === 'Kopi' ? 72 : 45,
    fur: 50, ears: 50, angle: 50, paws: 50, tail: 50, plume: 50,
    curve: 'Full', toes: 'Soft', earType: 'Pointed',
  };
}

// camp.js line 73
export function residentSpecies(id) {
  if (id === 'hero') return 'cat';
  if (typeof id !== 'string' || !Object.hasOwn(GUESTS, id)) return null;
  const info = GUESTS[id];
  return info ? info[1] : null;
}

/**
 * camp.js line 76: cats and the story visitor may remain in save.party.
 * Unknown ids are ineligible. camp.js would throw on guests[id][1]; the
 * approved RA-04D helper returns false, and the controller treats a throw
 * as eligibility-threw. Returning false keeps injection compatible.
 */
export function isEligiblePartyMember(id) {
  if (id === 'visitor') return true;
  return residentSpecies(id) === 'cat';
}

function unitRecord(save, id) {
  const data = save?.units?.[id];
  return isPlainObject(data) ? data : blankUnit();
}

function addEffects(target, qty) {
  for (const [key, amount] of Object.entries(qty)) {
    target[key] = (target[key] || 0) + amount;
  }
}

function resolveHero(hero) {
  const source = isPlainObject(hero) ? hero : DEFAULT_HERO;
  const name = isNonBlankString(source.name) ? source.name : DEFAULT_HERO.name;
  const design = isPlainObject(source.design)
    ? { ...HERO_DESIGN_DEFAULT, ...source.design }
    : { ...HERO_DESIGN_DEFAULT };
  return { name, design };
}

/**
 * camp.js unit() lines 84–93, used by depart at line 368 as s.party.map(unit).
 * Always snapshots full HP. Copies Focus only when the unit record already
 * has a focus field. Does not invent starting Focus.
 *
 * Hero name and design are not on the camp save. Pass options.hero from the
 * playable profile, or accept the Freddie / catDefault fallback.
 */
export function createPartySnapshot(save, options = {}) {
  if (!isPlainObject(save) || !Array.isArray(save.party)) {
    throw new TypeError('party-snapshot-save-invalid');
  }
  const hero = resolveHero(options.hero);
  return save.party.map((id) => snapshotMember(save, id, hero));
}

function snapshotMember(save, id, hero) {
  if (!isNonBlankString(id)) throw new TypeError('party-snapshot-id-invalid');
  const isHero = id === 'hero';
  const info = GUESTS[id];
  if (!isHero && !info) throw new TypeError('party-snapshot-unknown-resident');
  const data = unitRecord(save, id);
  const level = isCount(data.level) && data.level >= 1 ? data.level : 1;
  const l = level - 1;
  const [hp, atk, def, spd] = isHero ? [36, 10, 2, 14] : info[2];
  const species = isHero ? 'cat' : info[1];
  const member = {
    id,
    name: isHero ? hero.name : info[0],
    species,
    design: isHero ? clone(hero.design) : craftDesign(info),
    level,
    maxHp: hp + l * 4,
    attack: atk + l,
    defense: def + Math.floor(l / 3),
    speed: spd + Math.floor(l / 2),
    equipment: data.equipment ?? null,
    cosmetic: data.cosmetic ? { kind: data.cosmetic, color: GEAR[data.cosmetic]?.color } : null,
    job: data.job ?? null,
  };
  if (id === 'visitor') {
    member.plumage = data.plumage;
    member.name = data.name || 'Bird';
  }
  if (data.equipment) {
    const item = GEAR[data.equipment];
    if (!item?.effect) throw new TypeError('party-snapshot-equipment-invalid');
    addEffects(member, item.effect);
  }
  member.hp = member.maxHp;
  if (Object.prototype.hasOwnProperty.call(data, 'focus')) member.focus = data.focus;
  return member;
}

function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}

/**
 * camp.js itinerary() lines 202–223.
 * Production uses Math.random. Tests may inject options.random without
 * changing the four independent picks or their probabilities.
 */
export function createItinerary(partyLength, options = {}) {
  const random = typeof options.random === 'function' ? options.random : Math.random;
  const n = partyLength;
  const m = pick(['wood', 'fibre'], random);
  const other = m === 'wood' ? 'fibre' : 'wood';
  const guard = pick(['mimosa', 'pandan'], random);
  const easy = n === 1 ? [guard] : n === 2 ? ['mimosa', 'pandan'] : ['mimosa', guard, 'fern'];
  const hard = n === 1 ? ['pitcher'] : n === 2 ? ['pitcher', 'fern'] : ['pitcher', 'mimosa', 'pandan'];
  const boss = n > 3 ? ['banyan', 'mimosa'] : ['banyan'];
  const pool = [
    { name: 'Driftwood pile', loot: { wood: 5, seed: 2, shell: 1 } },
    { name: 'Weaver’s hollow', loot: { fibre: 5, seed: 2, shell: 1 } },
    { name: 'Sandbar', loot: { shell: 2, seed: 2 } },
  ];
  const find = pick(pool, random);
  return [
    [{ name: 'Old footpath', enemies: n === 1 ? ['mimosa'] : ['mimosa', guard], loot: { seed: 3, [m]: 2, shell: 1 } },
      { name: 'Sea wall', enemies: n === 1 ? ['pandan'] : ['pandan', 'mimosa'], loot: { seed: 2, [other]: 3, shell: 1 } }],
    [find, { name: 'Wild figs', heal: 0.35, boost: 'speed', amount: 2, loot: { seed: 2, shell: 1 } }],
    [{ name: 'Tidal creek', enemies: easy, loot: { [other]: 3, seed: 3, shell: 1 } },
      { name: 'Flooded arcade', enemies: hard, loot: { [m]: 3, seed: 3, shell: 2 } }],
    [{ name: 'Freshwater spring', heal: 1, loot: { fibre: 1 } },
      { name: 'Salt garden', heal: 0.30, boost: pick(['attack', 'defense'], random), amount: 2, loot: { shell: 1 } }],
    [{ name: 'Banyan court', enemies: boss, loot: { wood: 3, fibre: 3, seed: 5, shell: 3 } }],
  ];
}

export function createCampBuilders({ random, now, hero } = {}) {
  const rng = typeof random === 'function' ? random : Math.random;
  const clock = typeof now === 'function' ? now : Date.now;
  const heroInfo = resolveHero(hero);
  return {
    createInitialCamp,
    createPartySnapshot: (save) => createPartySnapshot(save, { hero: heroInfo }),
    createItinerary: (partyLength) => createItinerary(partyLength, { random: rng }),
    isEligiblePartyMember,
    now: clock,
    hero: heroInfo,
  };
}

function housingMembers(key) {
  return Object.keys(GUESTS).filter((id) => residentSpecies(id) === key);
}

function filledBeds(save, key) {
  return housingMembers(key).filter((id) => !!save.units[id]).length;
}

function bedCapacity(save, key) {
  return save.homes[key] * HOMES[key].beds;
}

// camp.js lines 140–143
export function housingPrice(save, key) {
  if (save.homes[key] === 0) return { ...HOMES[key].price };
  return key === 'cat' ? { ...HOMES.cat.price } : { wood: 5, fibre: 5, shell: 2 };
}

// camp.js line 144
export function trainingCost(level) {
  return { seed: level + 1, shell: level - 1 };
}

function canPay(save, price) {
  return Object.entries(price).every(([key, amount]) => isCount(save.wallet?.[key]) && save.wallet[key] >= amount);
}

function pay(save, price) {
  if (!canPay(save, price)) return false;
  for (const key of Object.keys(price)) save.wallet[key] -= price[key];
  return true;
}

function addWallet(save, qty) {
  const updated = {};
  for (const [key, amount] of Object.entries(qty)) {
    const current = Object.hasOwn(save.wallet, key) ? save.wallet[key] : 0;
    if (!isCount(current)) return false;
    const next = current + amount;
    if (!Number.isSafeInteger(next) || next < 0) return false;
    updated[key] = next;
  }
  Object.assign(save.wallet, updated);
  return true;
}

function awayOnTrail(save, id) {
  return !!save.run?.party?.some((member) => member && member.id === id);
}

function unlocked(save, id) {
  return isNonBlankString(id) && Object.hasOwn(save.units, id) && isPlainObject(save.units[id]);
}

function joined(save, id) {
  return Array.isArray(save.party) && save.party.includes(id);
}

function requireCamp(save) {
  if (!isPlainObject(save) || !isPlainObject(save.units) || !isPlainObject(save.wallet)
    || !isPlainObject(save.homes) || !Array.isArray(save.party)) {
    return fail('camp-invalid');
  }
  return null;
}

function clockNow(options) {
  if (typeof options?.now === 'function') return options.now();
  if (typeof options?.now === 'number') return options.now;
  return Date.now();
}

/** camp.js lines 334 and 140–143 */
export function applyBuildHousing(save, key) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (!isNonBlankString(key) || !Object.hasOwn(HOMES, key)) return fail('housing-unknown');
  if (!isCount(save.homes[key])) return fail('housing-invalid');
  if (save.homes[key] >= MAX_HOME_LEVEL) return fail('housing-max-level');
  const price = housingPrice(save, key);
  if (!pay(save, price)) return fail('insufficient-materials');
  save.homes[key] += 1;
  return ok();
}

/** camp.js lines 335–338 */
export function applyInviteResident(save, id) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (!isNonBlankString(id) || !Object.hasOwn(GUESTS, id) || id === 'visitor') return fail('invite-unknown');
  if (unlocked(save, id)) return fail('already-resident');
  const species = residentSpecies(id);
  if (!Object.hasOwn(HOMES, species)) return fail('invite-unknown');
  if (filledBeds(save, species) >= bedCapacity(save, species)) return fail('no-bed');
  const price = { seed: species === 'cat' ? 1 : 2 };
  if (!pay(save, price)) return fail('insufficient-materials');
  save.units[id] = blankUnit();
  if (isEligiblePartyMember(id) && !save.run && save.party.length < MAX_PARTY) {
    save.party.push(id);
  }
  return ok();
}

/** camp.js lines 339–341 */
export function applyTogglePartyMember(save, id) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (save.run) return fail('run-already-active');
  if (id === 'hero') return fail('hero-locked');
  if (!isEligiblePartyMember(id)) return fail('party-ineligible');
  if (!unlocked(save, id)) return fail('not-resident');
  if (save.units[id].job) return fail('resident-working');
  if (joined(save, id)) {
    save.party = save.party.filter((memberId) => memberId !== id);
    return ok();
  }
  if (save.party.length >= MAX_PARTY) return fail('party-full');
  save.party.push(id);
  return ok();
}

/** camp.js lines 342 and 144 */
export function applyTrainResident(save, id) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (!unlocked(save, id)) return fail('not-resident');
  if (awayOnTrail(save, id)) return fail('resident-away');
  if (save.units[id].job) return fail('resident-working');
  if (!isCount(save.units[id].level) || save.units[id].level < 1) return fail('level-invalid');
  if (save.units[id].level >= MAX_LEVEL) return fail('max-level');
  if (!pay(save, trainingCost(save.units[id].level))) return fail('insufficient-materials');
  save.units[id].level += 1;
  return ok();
}

/** camp.js lines 343–345 */
export function applyAssignJob(save, id, resource, options = {}) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (id === 'hero') return fail('hero-cannot-gather');
  if (!unlocked(save, id)) return fail('not-resident');
  if (awayOnTrail(save, id)) return fail('resident-away');
  if (save.units[id].job) return fail('already-working');
  if (!JOB_RESOURCES.includes(resource)) return fail('job-resource-invalid');
  const now = clockNow(options);
  if (!isCount(now)) return fail('clock-invalid');
  if (!isCount(now + JOB_DURATION_MS)) return fail('clock-invalid');
  save.units[id].job = { resource, ends: now + JOB_DURATION_MS };
  save.party = save.party.filter((memberId) => memberId !== id);
  return ok();
}

/** camp.js lines 346–347 */
export function applyCollectJob(save, id, options = {}) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (!unlocked(save, id)) return fail('not-resident');
  const job = save.units[id].job;
  const now = clockNow(options);
  if (!isCount(now)) return fail('clock-invalid');
  if (!job || !Number.isFinite(job.ends) || job.ends > now) return fail('job-not-ready');
  if (!MATERIALS.includes(job.resource)) return fail('job-resource-invalid');
  if (!addWallet(save, { [job.resource]: JOB_YIELD })) return fail('overflow');
  save.units[id].job = null;
  return ok();
}

/** camp.js lines 348–357 */
export function applyCollectAllJobs(save, options = {}) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  const now = clockNow(options);
  if (!isCount(now)) return fail('clock-invalid');
  const collected = {};
  const ready = [];
  for (const [id, data] of Object.entries(save.units)) {
    if (data?.job && Number.isFinite(data.job.ends) && data.job.ends <= now) {
      if (!MATERIALS.includes(data.job.resource)) return fail('job-resource-invalid');
      collected[data.job.resource] = (collected[data.job.resource] || 0) + JOB_YIELD;
      ready.push(id);
    }
  }
  // camp.js still saves an empty collect-all. Commands skip the write so a
  // repeated tap cannot bump revision with no economy change.
  if (ready.length === 0) return fail('nothing-to-collect');
  if (!addWallet(save, collected)) return fail('overflow');
  for (const id of ready) save.units[id].job = null;
  return ok({ collected });
}

/** camp.js lines 358–365 */
export function applyCraftItem(save, id, itemId) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (!unlocked(save, id)) return fail('not-resident');
  if (awayOnTrail(save, id)) return fail('resident-away');
  if (!isNonBlankString(itemId) || !Object.hasOwn(GEAR, itemId)) return fail('item-unknown');
  const item = GEAR[itemId];
  if (!item) return fail('item-unknown');
  const data = save.units[id];
  if (!Array.isArray(data.items)) return fail('items-invalid');
  const slot = item.color ? 'cosmetic' : 'equipment';
  if (!data.items.includes(itemId)) {
    if (!pay(save, item.price)) return fail('insufficient-materials');
    data.items.push(itemId);
  }
  data[slot] = data[slot] === itemId ? null : itemId;
  return ok();
}

/**
 * camp.js meetBird lines 431–433.
 * BirdChoice.choose() is an async DOM dialog and cannot run inside
 * commitCampChange. The caller must supply the already chosen plumage.
 */
export function applyMeetBird(save, plumage) {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (save.birdForm) return ok({ unchanged: true, plumage: save.birdForm });
  if (!isNonBlankString(plumage)) return fail('plumage-required');
  save.birdForm = plumage;
  return ok({ plumage });
}

/** camp.js recruitBird lines 435–442 */
export function applyRecruitBird(save, name = 'Bird') {
  const invalid = requireCamp(save);
  if (invalid) return invalid;
  if (!save.birdForm) return fail('bird-form-required');
  if (unlocked(save, 'visitor')) return ok({ unchanged: true });
  if (!isNonBlankString(name)) return fail('bird-name-invalid');
  const birdName = name;
  save.units.visitor = { ...blankUnit(), name: birdName, plumage: save.birdForm };
  if (!save.run && save.party.length < MAX_PARTY) save.party.push('visitor');
  return ok();
}

export function applyCampCommand(save, command, options = {}) {
  if (!isPlainObject(command) || !isNonBlankString(command.type)) return fail('command-invalid');
  switch (command.type) {
    case 'build': return applyBuildHousing(save, command.key);
    case 'invite': return applyInviteResident(save, command.id);
    case 'party': return applyTogglePartyMember(save, command.id);
    case 'train': return applyTrainResident(save, command.id);
    case 'job': return applyAssignJob(save, command.id, command.resource, options);
    case 'collect': return applyCollectJob(save, command.id, options);
    case 'collectall': return applyCollectAllJobs(save, options);
    case 'craft': return applyCraftItem(save, command.id, command.item);
    case 'meetBird': return applyMeetBird(save, command.plumage);
    case 'recruitBird': return applyRecruitBird(save, command.name);
    default: return fail('command-unknown');
  }
}

export function previewCampCommand(save, command, options = {}) {
  const draft = clone(save);
  const result = applyCampCommand(draft, command, options);
  return { ...result, save: result.ok ? draft : clone(save) };
}
