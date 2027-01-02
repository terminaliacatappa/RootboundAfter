import {PROVISIONAL} from '../ra-08/provisional.mjs';
import {claimCache} from './basin.mjs';
// Isolated RA-08 playtest session. No campaign save access or migration.
import {canonicalSave} from '../ra-03f/storage.mjs';
import {
  changeTactic, departure, startRun, tickRun, chooseRunInstinct, carryRun, exitOptions, confirmExit, blocksOf,
} from './run.mjs';
import {routeVersion} from './route.mjs';
import {generateLayout} from './bounds.mjs';

export const FIELD_PREFIX = 'rootboundAfter.playtest.ra12c.v1.';
export const CHECKPOINT_TICKS = 30;

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// Store mutable progress once. Recover immutable geography by version + seed.
export function encodeRun(run) {
  const {layout,...progress}=run.field;
  return JSON.stringify({...run,routeVersion,field:progress});
}

export function decodeRun(raw, config, layout) {
  const run = JSON.parse(raw);
  if (run?.version !== 1 || run.runId !== config.runId || run.seed !== config.seed) throw new RangeError('Invalid checkpoint');
  if (!run.field || !Array.isArray(run.field.party) || run.field.party.length !== 2) throw new RangeError('Invalid checkpoint');
  if (!Array.isArray(run.field.breakables) || !run.field.rescue) throw new RangeError('Invalid checkpoint');
  if(run.routeVersion!==routeVersion || run.field.layout)throw new RangeError('Map version mismatch');
  delete run.routeVersion;
  run.field.layout=layout??generateLayout(config.seed);
  return run;
}

export function createRa08Session({slot = 'first', seed = PROVISIONAL.seed, storage, locks, mapVersion = routeVersion} = {}) {
  const config = departure(slot, seed);
  const first = startRun(config);
  const key = FIELD_PREFIX + encodeURIComponent(first.runId);
  const identity = canonicalSave({departure: config, mapVersion});
  let status = 'closed', epoch = 0, run = null, saved = null, raw = null, pending = null;
  let release = null, opening = null, lockTask = Promise.resolve(), detach = null;

  function view(events = [], reason = null) {
    freeze(run);
    return {status, reason, epoch, run, savedSeq: saved?.seq ?? null, events, token: {epoch, seq: run?.seq ?? null, runId: first.runId}};
  }
  function valid(t) { return t?.epoch === epoch && t.runId === first.runId && t.seq === (run?.seq ?? null); }
  function relinquish() { release?.(); release = null; }
  function halt(code) { status = code; run = saved; pending = null; relinquish(); return view(); }
  function read(access) {
    try { raw = storage.getItem(key); } catch { return halt('inaccessible'); }
    try {
      if (raw !== null) {
        const record = JSON.parse(raw);
        if (record?.version > 1 || record?.run?.version > 1) return halt('future');
        if (record?.version !== 1 || record.identity !== identity) return halt('incompatible');
        saved = decodeRun(JSON.stringify(record.run), config, first.field.layout);
      }
    } catch { return halt('invalid'); }
    run = saved;
    status = access ?? (run?.result ? 'finished' : run ? 'paused' : 'missing');
    if (run?.result) relinquish();
    return view();
  }
  function open() {
    if (opening) return opening;
    if (release) return Promise.resolve(view());
    const id = ++epoch;
    status = 'opening';
    run = saved = raw = pending = null;
    let done;
    const ready = new Promise(resolve => { done = resolve; });
    opening = ready;
    const finish = result => { if (opening === ready) opening = null; done(result); };
    const previous = lockTask;
    lockTask = previous.then(async () => {
      if (id !== epoch) return finish(view());
      if (!locks?.request) return finish(read('unsupported'));
      await locks.request(key + '.writer', {mode: 'exclusive', ifAvailable: true}, async lock => {
        if (id !== epoch) return finish(view());
        if (!lock) return finish(read('busy'));
        const held = new Promise(resolve => { release = resolve; });
        finish(read(null));
        await held;
      });
    }).catch(() => {
      if (id === epoch) halt('lock-error');
      finish(view());
    });
    return ready;
  }
  function commit(candidate, events = [], after = 'playing') {
    if (!release) return view([], 'read-only');
    let next;
    try {
      const encoded=encodeRun(candidate);
      decodeRun(encoded,config,first.field.layout);
      next='{"version":1,"identity":'+JSON.stringify(identity)+',"run":'+encoded+'}';
    } catch { return halt('invalid-candidate'); }
    try { if (storage.getItem(key) !== raw) return halt('conflict'); } catch { return halt('inaccessible'); }
    try { storage.setItem(key, next); } catch {}
    let observed;
    try { observed = storage.getItem(key); } catch { return halt('uncertain'); }
    if (observed === raw && observed !== next) {
      epoch++; pending = candidate; status = 'failed'; run = saved; return view();
    }
    if (observed !== next) return halt('uncertain');
    raw = next; saved = run = candidate; pending = null;
    status = run.result ? 'finished' : after;
    if (run.result) relinquish();
    return view(events);
  }
  function begin(t) { return valid(t) && status === 'missing' ? commit(first) : view([], 'unavailable'); }
  function resume(t) {
    if (!valid(t) || status !== 'paused' || !release) return view([], 'unavailable');
    status = 'playing';
    return view();
  }
  function tick(t, input = {}) {
    if (!valid(t) || status !== 'playing' || !release) return view([], 'unavailable');
    const r = tickRun(run, input);
    if (r.events.length || r.state.result || r.state.seq - saved.seq >= CHECKPOINT_TICKS) return commit(r.state, r.events);
    run = r.state;
    return view();
  }
  function command(t, fn) {
    if (!valid(t) || status !== 'playing' || !release) return view([], 'unavailable');
    const r = fn(run);
    if (r.reason) return view([], r.reason);
    return commit(r.state, r.events);
  }
  function pause() {
    if (status !== 'playing') return view();
    epoch++;
    if (run !== saved) return commit(run, [], 'paused');
    status = 'paused';
    return view();
  }
  function options() { return status === 'paused' && run ? exitOptions(run).map(o => ({...o, epoch})) : []; }
  function leave(choice) {
    if (!valid(choice) || status !== 'paused') return view([], 'unavailable');
    const r = confirmExit(run, choice);
    return r.reason ? view([], r.reason) : commit(r.state, r.events);
  }
  function retry(t) {
    if (!valid(t) || status !== 'failed' || !pending) return view([], 'unavailable');
    return commit(pending, [], 'paused');
  }
  function suspend() {
    pause();
    epoch++;
    opening = null;
    relinquish();
    if (!['failed', 'uncertain', 'conflict', 'invalid-candidate'].includes(status)) status = 'suspended';
    pending = null;
    return view();
  }
  function attach(doc, win, notify) {
    if (detach) return detach;
    let active = true;
    const hide = () => notify(suspend());
    const show = async () => {
      if (doc.hidden) return;
      const snapshot = await open();
      if (active && snapshot.epoch === epoch && !doc.hidden) notify(view());
    };
    const visibility = () => doc.hidden ? hide() : show();
    doc.addEventListener('visibilitychange', visibility);
    win.addEventListener('pagehide', hide);
    win.addEventListener('pageshow', show);
    detach = () => {
      if (!active) return;
      active = false;
      doc.removeEventListener('visibilitychange', visibility);
      win.removeEventListener('pagehide', hide);
      win.removeEventListener('pageshow', show);
      detach = null;
      suspend();
    };
    return detach;
  }
  return {
    key, open, begin, resume, tick, pause, options, leave, retry, suspend, attach,
    stageShot: (t, kind) => command(t, run => {
      const field = run.field;
      const enemy = field.arena?.enemies?.find(e => e.hp > 0) || field.groups.flatMap(g => g.enemies).find(e => e.hp !== 0);
      const home = enemy ? {x: enemy.homeX ?? enemy.x, y: enemy.homeY ?? enemy.y} : null;
      const room = field.layout.rooms.find(r => r.id === (field.active || 'yard')) || field.layout.rooms[0];
      const anchor = kind === 'combat' && home ? home : kind === 'carry' ? field.layout.spawn : kind === 'room' ? room : null;
      const party = field.party.map((a, i) => ({
        ...a,
        hp: a.maxHp,
        x: anchor ? anchor.x - 34 - i * 22 : a.x,
        y: anchor ? anchor.y + 30 + i * 8 : a.y,
        facingX: anchor ? 1 : a.facingX, facingY: anchor ? -0.2 : a.facingY,
      }));
      const enemies = field.arena?.enemies.map(e => ({
        ...e, x: e.homeX ?? e.x, y: e.homeY ?? e.y, telegraph: null, ai: 'idle', aiTicks: 0, attackTicks: 0,
      }));
      const next = {...field, party, arena: field.arena ? {...field.arena, party, enemies} : null};
      return {state: {...run, seq: run.seq + 1, field: next}, events: []};
    }),
    restoreParty: t => command(t, run => {
      const party = run.field.party.map(a => ({...a, hp: a.maxHp}));
      const field = {...run.field, party, arena: run.field.arena ? {...run.field.arena, party} : null};
      return {state: {...run, seq: run.seq + 1, field}, events: []};
    }),
    forceDefeat: t => command(t, run => {
      const party = run.field.party.map(a => ({...a, hp: 0}));
      const field = {...run.field, party, mode: 'defeat', arena: run.field.arena ? {...run.field.arena, party} : null};
      return {state: {...run, seq: run.seq + 1, field, result: {kind: 'defeat', rescued: false, instinctsExpired: true}}, events: [{type: 'run-ended', kind: 'defeat'}]};
    }),
    claim: (t,id) => command(t, run => claimCache(run,id)),
    tactic: (t, value) => command(t, run => changeTactic(run, value)),
    choose: (t, id) => command(t, run => chooseRunInstinct(run, id)),
    carry: (t, id) => command(t, run => carryRun(run, id)),
    getState: () => view(),
    blocks: () => run ? blocksOf(run) : blocksOf(first),
  };
}

