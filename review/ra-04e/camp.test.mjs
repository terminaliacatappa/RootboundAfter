// RA-04E tests for camp builders, snapshot parity and economy commands.
// Does not import or modify previously approved test files.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialCamp,
  createPartySnapshot,
  createItinerary,
  isEligiblePartyMember,
  createCampBuilders,
  applyBuildHousing,
  applyInviteResident,
  applyTogglePartyMember,
  applyTrainResident,
  applyAssignJob,
  applyCollectJob,
  applyCollectAllJobs,
  applyCraftItem,
  applyMeetBird,
  applyRecruitBird,
  housingPrice,
  trainingCost,
  blankUnit,
  GUESTS,
  GEAR,
  HOMES,
  DEFAULT_HERO,
} from './camp.mjs';
import {
  loadedHarness,
  campCommandInput,
  sequenceRandom,
  clone,
  deepFreeze,
  namedError,
  SAVE_KEY,
} from './helpers.mjs';

function stored(storage) {
  return JSON.parse(storage.getItem(SAVE_KEY));
}

function fundedCamp(extra = {}) {
  const camp = {
    ...createInitialCamp(),
    wallet: { wood: 20, fibre: 20, seed: 20, shell: 20 },
    rev: 1,
    ...extra,
  };
  return camp;
}

test('initial camp matches camp.js initial() resources, residents and counters', () => {
  const camp = createInitialCamp();
  assert.deepEqual(camp, {
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
    homes: { cat: 1, pigeon: 0, otter: 0 },
    units: { hero: { level: 1, equipment: null, cosmetic: null, items: [], job: null } },
    party: ['hero'],
    run: null,
    count: 0,
    wins: 0,
    report: null,
  });
  assert.equal(Object.hasOwn(camp, 'rev'), false);
  assert.equal(Object.hasOwn(camp.units.hero, 'focus'), false);
  const again = createInitialCamp();
  again.wallet.wood = 99;
  assert.equal(createInitialCamp().wallet.wood, 3);
});

test('character snapshot matches camp.js unit() stats, gear and full HP', () => {
  const save = createInitialCamp();
  save.units.hero.equipment = 'claw';
  save.units.hero.cosmetic = 'scarf';
  save.units.hero.level = 3;
  save.units.kaya = { ...blankUnit(), level: 4, equipment: 'vest' };
  save.units.visitor = { ...blankUnit(), name: 'Myna', plumage: 'myna' };
  save.party = ['hero', 'kaya', 'visitor'];

  const snapshot = createPartySnapshot(save, { hero: { name: 'Mochi', design: { coat: '#abcdef' } } });
  assert.equal(snapshot.length, 3);

  const hero = snapshot[0];
  assert.equal(hero.id, 'hero');
  assert.equal(hero.name, 'Mochi');
  assert.equal(hero.species, 'cat');
  assert.equal(hero.design.coat, '#abcdef');
  assert.equal(hero.design.face, 'Freddie');
  assert.equal(hero.level, 3);
  // camp.js: hero base [36,10,2,14], l=2, then claw +3 attack
  assert.equal(hero.maxHp, 36 + 2 * 4);
  assert.equal(hero.hp, hero.maxHp);
  assert.equal(hero.attack, 10 + 2 + 3);
  assert.equal(hero.defense, 2 + Math.floor(2 / 3));
  assert.equal(hero.speed, 14 + Math.floor(2 / 2));
  assert.deepEqual(hero.cosmetic, { kind: 'scarf', color: GEAR.scarf.color });
  assert.equal(Object.hasOwn(hero, 'focus'), false);

  const kaya = snapshot[1];
  assert.equal(kaya.name, 'Kaya');
  assert.equal(kaya.species, 'cat');
  assert.equal(kaya.design.face, 'Round');
  assert.equal(kaya.design.eye, '#e4bd40');
  // kaya [34,10,2,15], level 4, l=3, vest +12 maxHp
  assert.equal(kaya.maxHp, 34 + 3 * 4 + 12);
  assert.equal(kaya.hp, kaya.maxHp);
  assert.equal(kaya.attack, 10 + 3);
  assert.equal(kaya.defense, 2 + Math.floor(3 / 3));
  assert.equal(kaya.speed, 15 + Math.floor(3 / 2));

  const bird = snapshot[2];
  assert.equal(bird.species, 'bird');
  assert.equal(bird.name, 'Myna');
  assert.equal(bird.plumage, 'myna');
  assert.equal(bird.design, null);
  assert.equal(bird.maxHp, 25);
  assert.equal(bird.attack, 8);
});

test('default hero snapshot uses playable Freddie fallbacks and preserves Focus when present', () => {
  const save = createInitialCamp();
  const plain = createPartySnapshot(save);
  assert.equal(plain[0].name, DEFAULT_HERO.name);
  assert.equal(plain[0].design.face, 'Freddie');
  assert.equal(plain[0].maxHp, 36);
  assert.equal(plain[0].attack, 10);
  assert.equal(plain[0].defense, 2);
  assert.equal(plain[0].speed, 14);
  assert.equal(Object.hasOwn(plain[0], 'focus'), false);

  save.units.hero.focus = 3;
  const kept = createPartySnapshot(save);
  assert.equal(kept[0].focus, 3);
});

test('party eligibility matches cats and the story visitor', () => {
  assert.equal(isEligiblePartyMember('hero'), true);
  assert.equal(isEligiblePartyMember('kaya'), true);
  assert.equal(isEligiblePartyMember('pip'), true);
  assert.equal(isEligiblePartyMember('kopi'), true);
  assert.equal(isEligiblePartyMember('sage'), true);
  assert.equal(isEligiblePartyMember('visitor'), true);
  assert.equal(isEligiblePartyMember('guava'), false);
  assert.equal(isEligiblePartyMember('fern'), false);
  assert.equal(isEligiblePartyMember('kelp'), false);
  assert.equal(isEligiblePartyMember('pebble'), false);
  assert.equal(isEligiblePartyMember('unknown'), false);
});

test('deterministic itinerary keeps camp.js stop names, loot keys and party-size branches', () => {
  const rolls = sequenceRandom([0, 0, 0, 0]);
  const one = createItinerary(1, { random: rolls });
  assert.equal(one.length, 5);
  assert.deepEqual(one[0][0].enemies, ['mimosa']);
  assert.deepEqual(one[0][1].enemies, ['pandan']);
  assert.equal(one[0][0].loot.wood, 2);
  assert.equal(one[0][1].loot.fibre, 3);
  assert.equal(one[1][0].name, 'Driftwood pile');
  assert.deepEqual(one[2][0].enemies, ['mimosa']);
  assert.deepEqual(one[2][1].enemies, ['pitcher']);
  assert.equal(one[3][1].boost, 'attack');
  assert.deepEqual(one[4][0].enemies, ['banyan']);

  const two = createItinerary(2, { random: sequenceRandom([0.9, 0.9, 0.9, 0.9]) });
  assert.deepEqual(two[0][0].enemies, ['mimosa', 'pandan']);
  assert.equal(two[0][0].loot.fibre, 2);
  assert.equal(two[1][0].name, 'Sandbar');
  assert.deepEqual(two[2][0].enemies, ['mimosa', 'pandan']);
  assert.deepEqual(two[2][1].enemies, ['pitcher', 'fern']);
  assert.equal(two[3][1].boost, 'defense');
  assert.deepEqual(two[4][0].enemies, ['banyan']);

  const four = createItinerary(4, { random: sequenceRandom([0, 0.9, 0.4, 0]) });
  assert.deepEqual(four[2][0].enemies, ['mimosa', 'pandan', 'fern']);
  assert.deepEqual(four[2][1].enemies, ['pitcher', 'mimosa', 'pandan']);
  assert.deepEqual(four[4][0].enemies, ['banyan', 'mimosa']);
  assert.equal(four[1][1].heal, 0.35);
  assert.equal(four[3][0].heal, 1);
  assert.equal(four[3][1].heal, 0.30);
});

test('production itinerary keeps five forks and does not invent Focus', () => {
  const builders = createCampBuilders();
  const stops = builders.createItinerary(3);
  assert.equal(stops.length, 5);
  assert.equal(stops[0].length, 2);
  assert.ok(stops[0][0].enemies);
  assert.equal(stops[4][0].name, 'Banyan court');
  const snapshot = builders.createPartySnapshot(createInitialCamp());
  assert.equal(Object.hasOwn(snapshot[0], 'focus'), false);
});

test('housing prices and training costs match camp.js', () => {
  const camp = createInitialCamp();
  assert.deepEqual(housingPrice(camp, 'cat'), HOMES.cat.price);
  assert.deepEqual(housingPrice(camp, 'pigeon'), HOMES.pigeon.price);
  camp.homes.pigeon = 1;
  camp.homes.otter = 1;
  camp.homes.cat = 1;
  assert.deepEqual(housingPrice(camp, 'cat'), HOMES.cat.price);
  assert.deepEqual(housingPrice(camp, 'pigeon'), { wood: 5, fibre: 5, shell: 2 });
  assert.deepEqual(housingPrice(camp, 'otter'), { wood: 5, fibre: 5, shell: 2 });
  assert.deepEqual(trainingCost(1), { seed: 2, shell: 0 });
  assert.deepEqual(trainingCost(4), { seed: 5, shell: 3 });
});

test('pure economy rules reject insufficient materials, capacity and progression limits', () => {
  const camp = createInitialCamp();
  assert.equal(applyBuildHousing(camp, 'cat').reason, 'insufficient-materials');
  assert.equal(camp.homes.cat, 1);

  const funded = fundedCamp();
  assert.equal(applyInviteResident(funded, 'guava').reason, 'no-bed');
  funded.homes.pigeon = 1;
  assert.equal(applyInviteResident(funded, 'guava').ok, true);
  assert.equal(applyInviteResident(funded, 'fern').reason, 'no-bed');

  const party = fundedCamp();
  applyInviteResident(party, 'kaya');
  applyInviteResident(party, 'pip');
  party.homes.cat = 2;
  applyInviteResident(party, 'kopi');
  applyInviteResident(party, 'sage');
  assert.deepEqual(party.party, ['hero', 'kaya', 'pip', 'kopi']);
  assert.equal(applyTogglePartyMember(party, 'sage').reason, 'party-full');
  assert.equal(applyTogglePartyMember(party, 'hero').reason, 'hero-locked');

  const trained = fundedCamp();
  trained.units.hero.level = 5;
  assert.equal(applyTrainResident(trained, 'hero').reason, 'max-level');
  trained.units.hero.level = 4;
  trained.wallet.shell = 0;
  assert.equal(applyTrainResident(trained, 'hero').reason, 'insufficient-materials');
});

test('jobs, collection, crafting and bird recruitment follow camp.js', () => {
  const camp = fundedCamp();
  applyInviteResident(camp, 'kaya');
  camp.homes.pigeon = 1;
  assert.equal(applyInviteResident(camp, 'guava').ok, true);

  assert.equal(applyAssignJob(camp, 'hero', 'wood', { now: 1000 }).reason, 'hero-cannot-gather');
  assert.equal(applyAssignJob(camp, 'kaya', 'shell', { now: 1000 }).reason, 'job-resource-invalid');
  assert.equal(applyAssignJob(camp, 'kaya', 'wood', { now: 1000 }).ok, true);
  assert.equal(camp.units.kaya.job.ends, 61000);
  assert.equal(camp.party.includes('kaya'), false);
  assert.equal(applyCollectJob(camp, 'kaya', { now: 2000 }).reason, 'job-not-ready');
  assert.equal(applyCollectJob(camp, 'kaya', { now: 61000 }).ok, true);
  assert.equal(camp.wallet.wood, 22);
  assert.equal(camp.units.kaya.job, null);

  applyAssignJob(camp, 'guava', 'seed', { now: 0 });
  applyAssignJob(camp, 'kaya', 'fibre', { now: 0 });
  const collected = applyCollectAllJobs(camp, { now: 60000 });
  assert.equal(collected.ok, true);
  assert.deepEqual(collected.collected, { seed: 2, fibre: 2 });
  assert.equal(applyCollectAllJobs(camp, { now: 60000 }).reason, 'nothing-to-collect');

  const crafter = fundedCamp();
  assert.equal(applyCraftItem(crafter, 'hero', 'claw').ok, true);
  assert.equal(crafter.units.hero.equipment, 'claw');
  assert.deepEqual(crafter.units.hero.items, ['claw']);
  assert.equal(crafter.wallet.wood, 18);
  assert.equal(applyCraftItem(crafter, 'hero', 'claw').ok, true);
  assert.equal(crafter.units.hero.equipment, null);
  assert.equal(crafter.wallet.wood, 18);
  assert.equal(applyCraftItem(crafter, 'hero', 'scarf').ok, true);
  assert.equal(crafter.units.hero.cosmetic, 'scarf');

  const bird = fundedCamp();
  assert.equal(applyRecruitBird(bird, 'Bird').reason, 'bird-form-required');
  assert.equal(applyMeetBird(bird, 'hornbill').ok, true);
  assert.equal(bird.birdForm, 'hornbill');
  assert.equal(applyMeetBird(bird, 'myna').unchanged, true);
  assert.equal(bird.birdForm, 'hornbill');
  assert.equal(applyRecruitBird(bird, 'Hornbill').ok, true);
  assert.equal(bird.units.visitor.name, 'Hornbill');
  assert.equal(bird.units.visitor.plumage, 'hornbill');
  assert.equal(bird.party.includes('visitor'), true);
  assert.equal(applyRecruitBird(bird, 'Other').unchanged, true);
  assert.equal(bird.units.visitor.name, 'Hornbill');
});

test('controller commands persist valid economy edits and reject invalid ones', async () => {
  const { controller, commands, storage } = await loadedHarness(fundedCamp());
  const invited = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  assert.equal(invited.save.units.kaya.level, 1);
  assert.deepEqual(invited.save.party, ['hero', 'kaya']);
  assert.equal(invited.save.wallet.seed, 19);

  const trained = await commands.trainResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(trained.status, 'ok', trained.reason);
  assert.equal(trained.save.units.kaya.level, 2);

  const housed = await commands.buildHousing(controller, campCommandInput(controller, { key: 'pigeon' }));
  assert.equal(housed.status, 'ok', housed.reason);
  assert.equal(housed.save.homes.pigeon, 1);

  const poor = await loadedHarness(createInitialCamp({ }));
  const denied = await poor.commands.buildHousing(poor.controller, campCommandInput(poor.controller, { key: 'cat' }));
  assert.equal(denied.status, 'rejected');
  assert.equal(denied.reason, 'insufficient-materials');
  assert.equal(poor.controller.getState().save.homes.cat, 1);

  const unknown = await commands.inviteResident(controller, campCommandInput(controller, { id: 'nobody' }));
  assert.equal(unknown.reason, 'invite-unknown');
  assert.equal(stored(storage).units.kaya.level, 2);
});

test('capacity, party and progression restrictions reject without writing', async () => {
  const save = fundedCamp({
    homes: { cat: 1, pigeon: 0, otter: 0 },
    units: {
      hero: blankUnit(),
      kaya: blankUnit(),
      pip: blankUnit(),
    },
    party: ['hero', 'kaya', 'pip'],
  });
  const { controller, commands, storage } = await loadedHarness(save);
  const before = storage.getItem(SAVE_KEY);
  const noBed = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kopi' }));
  assert.equal(noBed.reason, 'no-bed');
  const pigeon = await commands.inviteResident(controller, campCommandInput(controller, { id: 'guava' }));
  assert.equal(pigeon.reason, 'no-bed');
  assert.equal(storage.getItem(SAVE_KEY), before);

  const maxed = fundedCamp();
  maxed.units.hero.level = 5;
  const cap = await loadedHarness(maxed);
  const train = await cap.commands.trainResident(cap.controller, campCommandInput(cap.controller, { id: 'hero' }));
  assert.equal(train.reason, 'max-level');
  assert.equal(cap.controller.getState().save.units.hero.level, 5);
});

test('repeated and stale commands cannot apply twice', async () => {
  const { controller, commands, storage } = await loadedHarness(fundedCamp());
  const rendered = campCommandInput(controller);
  const first = await commands.inviteResident(controller, { ...rendered, id: 'kaya' });
  assert.equal(first.status, 'ok', first.reason);
  const duplicate = await commands.inviteResident(controller, { ...rendered, id: 'pip' });
  assert.equal(duplicate.status, 'stale');
  assert.equal(duplicate.reason, 'stale-revision');
  assert.equal(controller.getState().save.units.pip, undefined);
  assert.equal(stored(storage).rev, 2);

  const staleGeneration = await commands.trainResident(controller, {
    generation: rendered.generation - 1,
    rev: controller.getState().rev,
    id: 'hero',
  });
  assert.equal(staleGeneration.status, 'stale');
  assert.equal(staleGeneration.reason, 'session-invalid');

  const missingGeneration = await commands.buildHousing(controller, { rev: controller.getState().rev, key: 'pigeon' });
  assert.equal(missingGeneration.reason, 'generation-required');
  const missingRevision = await commands.buildHousing(controller, {
    generation: controller.getState().generation,
    key: 'pigeon',
  });
  assert.equal(missingRevision.reason, 'revision-required');
});

test('confirmed save failure keeps the previous camp until a deliberate retry', async () => {
  const { controller, commands, storage } = await loadedHarness(fundedCamp());
  storage.failSet = namedError('QuotaExceededError');
  const failed = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(failed.status, 'paused');
  assert.equal(failed.reason, 'quota-exceeded');
  assert.equal(controller.getState().save.units.kaya, undefined);
  assert.equal(stored(storage).units.kaya, undefined);

  const blocked = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(blocked.status, 'paused');
  storage.failSet = null;
  await controller.retrySave();
  const retried = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(retried.status, 'ok', retried.reason);
  assert.equal(retried.save.units.kaya.level, 1);
  assert.equal(retried.save.wallet.seed, 19);
});

test('ordinary commands preserve an active expedition snapshot and unknown fields', async () => {
  const builders = createCampBuilders({ random: sequenceRandom([0, 0, 0, 0]) });
  const save = fundedCamp({
    extraField: { keep: true },
    birdForm: 'leaf',
    settlementReceipts: [],
    units: {
      hero: blankUnit(),
      kaya: blankUnit(),
      guava: { ...blankUnit(), equipment: 'scarf', cosmetic: 'flower' },
    },
    party: ['hero', 'kaya'],
    homes: { cat: 1, pigeon: 1, otter: 0 },
  });
  const { controller, commands } = await loadedHarness(save, { random: sequenceRandom([0, 0, 0, 0]) });
  const departed = await controller.departExpedition(campCommandInput(controller));
  assert.equal(departed.status, 'ok', departed.reason);
  const snapshot = clone(departed.save.run);
  const edited = await commands.trainResident(controller, campCommandInput(controller, { id: 'guava' }));
  assert.equal(edited.status, 'ok', edited.reason);
  assert.deepEqual(edited.save.run, snapshot);
  assert.equal(edited.save.units.guava.level, 2);
  assert.deepEqual(edited.save.extraField, { keep: true });
  assert.equal(edited.save.birdForm, 'leaf');
  assert.equal(edited.save.count, 1);
  assert.equal(edited.save.wins, 0);
  assert.deepEqual(edited.save.settlementReceipts, []);

  const partyEdit = await commands.togglePartyMember(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(partyEdit.reason, 'run-already-active');
  assert.deepEqual(controller.getState().save.run, snapshot);
  void builders;
});

test('first camp creation can happen through an ordinary economy command', async () => {
  const { controller, commands, storage } = await loadedHarness(null);
  assert.equal(controller.getState().status, 'missing');
  const invited = await commands.inviteResident(controller, campCommandInput(controller, { id: 'kaya' }));
  assert.equal(invited.status, 'ok', invited.reason);
  assert.equal(invited.save.rev, 1);
  assert.deepEqual(invited.save.party, ['hero', 'kaya']);
  assert.equal(invited.save.wallet.seed, 3);
  assert.equal(invited.save.wallet.wood, 3);
  assert.equal(stored(storage).units.hero.level, 1);
});

test('frozen builder inputs are not mutated', () => {
  const save = deepFreeze(fundedCamp({
    units: { hero: { ...blankUnit(), focus: 2 }, kaya: blankUnit() },
    party: ['hero', 'kaya'],
  }));
  const snapshot = createPartySnapshot(save);
  assert.equal(save.units.hero.focus, 2);
  assert.equal(snapshot[0].focus, 2);
  snapshot[0].hp = 1;
  assert.equal(save.units.hero.level, 1);
});

test('controller rejects ineligible party edits, missing bird form and poor crafts', async () => {
  const save = fundedCamp({
    homes: { cat: 1, pigeon: 1, otter: 0 },
    units: {
      hero: blankUnit(),
      guava: blankUnit(),
    },
    party: ['hero'],
    wallet: { wood: 0, fibre: 0, seed: 0, shell: 0 },
  });
  const { controller, commands, storage } = await loadedHarness(save);
  const before = storage.getItem(SAVE_KEY);

  const pigeonParty = await commands.togglePartyMember(controller, campCommandInput(controller, { id: 'guava' }));
  assert.equal(pigeonParty.reason, 'party-ineligible');

  const recruit = await commands.recruitBird(controller, campCommandInput(controller, { name: 'Bird' }));
  assert.equal(recruit.reason, 'bird-form-required');

  const craft = await commands.craftItem(controller, campCommandInput(controller, { id: 'hero', item: 'claw' }));
  assert.equal(craft.reason, 'insufficient-materials');
  assert.equal(storage.getItem(SAVE_KEY), before);

  const met = await commands.meetBird(controller, campCommandInput(controller, { plumage: 'bulbul' }));
  assert.equal(met.status, 'ok', met.reason);
  assert.equal(met.save.birdForm, 'bulbul');
  const again = await commands.meetBird(controller, campCommandInput(controller, { plumage: 'myna' }));
  assert.equal(again.status, 'ok');
  assert.equal(again.reason, 'bird-already-met');
  assert.equal(again.save.birdForm, 'bulbul');
  assert.equal(again.rev, met.rev);

  const recruited = await commands.recruitBird(controller, campCommandInput(controller, { name: 'Bulbul' }));
  assert.equal(recruited.status, 'ok', recruited.reason);
  assert.equal(recruited.save.units.visitor.plumage, 'bulbul');
  assert.equal(recruited.save.party.includes('visitor'), true);
});

test('guest catalog matches camp.js resident ids and species', () => {
  assert.deepEqual(Object.keys(GUESTS), [
    'visitor', 'kaya', 'pip', 'kopi', 'sage', 'guava', 'fern', 'kelp', 'pebble',
  ]);
  assert.equal(GUESTS.visitor[1], 'bird');
  assert.equal(GUESTS.kelp[1], 'otter');
});
