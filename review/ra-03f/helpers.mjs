// Isolated test doubles and fixtures for RA-03F. Not imported by production modules.

export function namedError(name, message = name) {
  const error = new Error(message);
  error.name = name;
  return error;
}

export function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const api = {
    data,
    failGet: null,
    failSet: null,
    failGetAfterSet: false,
    mismatchReadBack: false,
    onSet: null,
    getItem(key) {
      if (api.failGet) throw api.failGet;
      if (!data.has(key)) return null;
      return data.get(key);
    },
    setItem(key, value) {
      if (typeof api.onSet === 'function') api.onSet(key, value);
      if (api.failSet) throw api.failSet;
      data.set(key, String(value));
      if (api.mismatchReadBack) data.set(key, '{"tampered":true}');
      if (api.failGetAfterSet) {
        api.failGet = namedError('UnknownError', 'read-back failed');
      }
    },
    snapshot() {
      return Object.fromEntries(data.entries());
    },
  };
  return api;
}

export function createMemoryLocks() {
  const held = new Map();
  const api = {
    held,
    failRequest: null,
    async request(name, options, callback) {
      if (api.failRequest) throw api.failRequest;
      const ifAvailable = options?.ifAvailable === true;
      if (held.has(name)) {
        if (ifAvailable) return callback(null);
        throw new Error('waiting locks are unused in this double');
      }
      const lock = { name, mode: options?.mode ?? 'exclusive', clientId: options?.clientId ?? null };
      held.set(name, lock);
      try {
        return await callback(lock);
      } finally {
        if (held.get(name) === lock) held.delete(name);
      }
    },
    async query() {
      return {
        held: [...held.values()].map((lock) => ({
          name: lock.name,
          mode: lock.mode,
          clientId: lock.clientId,
        })),
        pending: [],
      };
    },
    drop(name) {
      held.delete(name);
    },
  };
  return api;
}

export function blankUnit(extra = {}) {
  return { level: 1, equipment: null, cosmetic: null, items: [], job: null, ...extra };
}

export function initialCamp(extra = {}) {
  return {
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
    homes: { cat: 1, pigeon: 1, otter: 1 },
    units: {
      hero: blankUnit(),
      'pigeon-1': blankUnit({ equipment: 'scarf', cosmetic: 'flower', job: { resource: 'seed', ends: 1 } }),
      'otter-1': blankUnit({ equipment: 'claw', cosmetic: 'bandana', job: { resource: 'wood', ends: 2 } }),
    },
    party: ['hero', 'pigeon-1', 'otter-1'],
    run: null,
    count: 0,
    wins: 0,
    report: null,
    ...extra,
  };
}

export function livingParty() {
  return [
    { id: 'hero', name: 'Hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 14 },
    { id: 'pigeon-1', name: 'Guava', species: 'pigeon', hp: 24, maxHp: 24, attack: 6, defense: 1, speed: 15 },
    { id: 'otter-1', name: 'Kelp', species: 'otter', hp: 28, maxHp: 28, attack: 9, defense: 3, speed: 11 },
  ];
}

export function expeditionStops() {
  return [
    [
      { name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 3, wood: 2, shell: 1 } },
      { name: 'Sea wall', enemies: ['pandan'], loot: { seed: 2, fibre: 3, shell: 1 } },
    ],
    [{ name: 'Sandbar', loot: { shell: 2, seed: 2 } }],
    [{ name: 'Banyan court', enemies: ['banyan'], loot: { wood: 3, fibre: 3, seed: 5, shell: 3 } }],
  ];
}

export function routeSave(extra = {}) {
  const camp = initialCamp();
  return {
    ...camp,
    rev: extra.rev ?? 3,
    count: 1,
    run: {
      id: extra.id ?? 'exp-1',
      step: extra.step ?? 0,
      branch: extra.branch === undefined ? null : extra.branch,
      pending: false,
      party: extra.party ?? livingParty(),
      bag: extra.bag ?? {},
      bonus: extra.bonus ?? [],
      stops: extra.stops ?? expeditionStops(),
      checkpoint: null,
      battleStart: null,
    },
    settlementReceipts: extra.receipts ?? [],
    ...extra.save,
  };
}

export function legacyRouteSave() {
  const save = routeSave();
  delete save.rev;
  delete save.settlementReceipts;
  delete save.run.id;
  delete save.run.branch;
  delete save.run.checkpoint;
  delete save.run.battleStart;
  return save;
}

export function legacyPendingSave() {
  const save = legacyRouteSave();
  save.run.pending = true;
  return save;
}

export function clone(value) {
  return structuredClone(value);
}

export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export function createRunIdFactory(prefix = 'run') {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${n}`;
  };
}
