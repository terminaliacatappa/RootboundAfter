import {wet} from './basin.mjs';
import {formation, walkableSpot} from './field.mjs';
import {setCompanionTactic} from '../ra-05e/arena.mjs';
// One RA-08 expedition simulation. No second loop, no camp writes.
import {FREDDIE, KAYA} from '../ra-05e/fixtures.mjs';
import {createArena, stepWithSkills} from '../ra-05e/arena.mjs';
import {advanceSkills,COST} from './skills.mjs';
import {nextFocus} from '../ra-02/focus.mjs';
import {TICK_DT, locomotionSpeed, PROVISIONAL_TUNING as tuning} from '../ra-05a/tuning.mjs';
import {freeStrike, carryStrike, WINDUP} from '../ra-07d/strike.mjs';
import {DODGE, cooldownTicks} from '../ra-07d/dodge.mjs';
import {PROVISIONAL} from '../ra-08/provisional.mjs';
import {generateLayout} from './bounds.mjs';
import {solidBlocks} from '../ra-08/rooms.mjs';
import {move, clearLine, W, H} from './world.mjs';
import {createTerrain} from './terrain.mjs';
import {inArc, inReach, swingKey} from '../ra-08/contact.mjs';
import {blankInstincts, chooseInstinct, effectiveStats, applyStats} from '../ra-08/loadout.mjs';

export const SWIPE_ARC = 110 * Math.PI / 180;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const living = a => a.hp > 0;
const leader = s => s.party.find(a => a.id === s.playerId) || s.party[0];
const point = ({x, y}) => ({x, y});

function hashDrop(seed, id) {
  let h = 2166136261;
  for (const c of seed + '/' + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ['wood', 'fibre', 'seed', 'shell'][(h >>> 0) % 4];
}

function partyFixture() {
  return [
    {...FREDDIE, gear: PROVISIONAL.loadout.hero, durability: 100},
    {...KAYA, gear: PROVISIONAL.loadout.kaya, durability: 100},
  ];
}

function refresh(field) {
  const carrying = field.rescue.carriedBy;
  field.party = field.party.map(member => {
    const next = {...member};
    if (!next.gear) next.gear = PROVISIONAL.loadout[next.id] || null;
    if (next.durability == null) next.durability = 100;
    if (next.baseAttack == null) next.baseAttack = next.id === 'kaya' ? 10 : 10;
    if (next.baseDefense == null) next.baseDefense = 2;
    if (next.baseSpeed == null) next.baseSpeed = next.id === 'kaya' ? 15 : 14;
    if (next.baseMaxHp == null) next.baseMaxHp = next.id === 'kaya' ? 34 : 36;
    const stats = effectiveStats(next, field.instincts[next.id], carrying === next.id);
    applyStats(next, stats);
    return next;
  });
  field.dodgeReductions = field.party.map(a => a.dodgeReduction ?? effectiveStats(a, field.instincts[a.id], carrying === a.id).dodgeReduction);
  if (field.arena) {
    field.arena = {...field.arena, party: field.party, tuning: {...field.arena.tuning, meleeReach: leader(field).reach || tuning.meleeReach}};
  }
  return field;
}

export function departure(slot = 'first', seed = PROVISIONAL.seed) {
  if (typeof slot !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(slot)) throw new RangeError('Invalid playtest slot');
  return {runId: 'ra08-' + slot, seed, slot};
}

export function startRun(config = departure()) {
  const layout = generateLayout(config.seed);
  const party = partyFixture().map((a, i) => ({
    ...a,
    baseAttack: a.attack, baseDefense: a.defense, baseSpeed: a.speed, baseMaxHp: a.maxHp,
    x: layout.spawn.x - i * 28, y: layout.spawn.y + i * 8,
    facingX: 0, facingY: -1, skillCost: COST, focus: COST,
  }));
  const field = refresh({
    seed: config.seed,
    layout,
    mode: 'explore', tactic:'balanced', bonusFound:false,
    party,
    playerId: 'hero',
    groups: layout.encounters.map(g => ({...g, enemies: g.enemies.map(e => ({...e, hp: undefined}))})),
    arena: null,
    active: null,
    trail: party.map(point),
    awareness: [],
    swing: null,
    swingSerial: 0,
    struck: [],
    dodge: null,
    dodgeTimers: null,
    packs: party.map(a => ({id: a.id, limit: PROVISIONAL.capacity[a.id] ?? 0, load: 0, cargo: []})),
    nodes: layout.nodes.map(n => ({...n})),
    breakables: layout.breakables.map(b => ({...b, drop: hashDrop(config.seed, b.id)})),
    rescue: {...layout.rescue},
    instincts: blankInstincts(party),
    choice: null,
    choiceQueue: [],
    expeditionXp: 0,
    hazardSlow: 1,
  });
  // Enemy hp is filled when the arena is created. Exploration copies stay unset until then.
  field.groups = layout.encounters.map(g => ({
    id: g.id, cleared: false, variant: g.variant,
    enemies: g.enemies.map(e => ({id: e.id, kind: e.kind, variant: e.variant, x: e.x, y: e.y, hp: e.kind === 'pandan' ? 27 : e.kind === 'pitcher' ? 25 : e.kind === 'fern' ? 21 : 16})),
  }));
  return {version: 1, runId: config.runId, seq: 0, seed: config.seed, field, result: null};
}

export function blocksOf(run) {
  const broken = run.field.breakables.filter(b => b.broken).map(b => b.id);
  return solidBlocks(run.field.layout, broken);
}

function sense(field, blocks) {
  const p = leader(field);
  const cues = [];
  for (const group of field.groups) {
    if (group.cleared) continue;
    for (const e of group.enemies) {
      if (e.hp === 0) continue;
      const d = distance(p, e);
      const line = d <= 110 && clearLine(p, e, blocks);
      const inReach = line && d <= (p.radius || 12) + 16 + (p.reach || tuning.meleeReach);
      if (line || inReach) cues.push({id: e.id, group: group.id, distance: d, alert: line ? Math.min(1, (110 - d) / 70) : 0, inReach});
    }
  }
  return cues.sort((a, b) => a.distance - b.distance);
}

function travel(field, input, blocks) {
  const party = field.party.map(a => ({...a}));
  const p = party.find(a => a.id === field.playerId);
  let moveX = input.moveX || 0, moveY = input.moveY || 0;
  const mag = Math.hypot(moveX, moveY);
  const slow = field.layout.hazards.some(h => distance(p, h) <= h.r) ? PROVISIONAL.hazardSlow : 1;
  const carry = field.rescue.carriedBy === p.id ? PROVISIONAL.carrier.speedFactor : 1;
  if (mag) {
    const speed = locomotionSpeed(Math.min(1, mag), 120, 216) * slow * carry;

    move(p, moveX / mag * speed * TICK_DT * Math.min(1, mag), moveY / mag * speed * TICK_DT * Math.min(1, mag), blocks);
    p.facingX = moveX / mag; p.facingY = moveY / mag;
  }
  const trail = field.trail.slice();
  if (!trail.length || distance(p, trail[0]) >= 4) trail.unshift(point(p));
  const crumbs = trail.slice(0, 96);
  let index = 0;
  let preceding = p;
  for (const a of party) {
    if (!living(a) || a.id === p.id) continue;
    let gap = 0;
    while (index + 1 < crumbs.length && gap < 32) {
      gap += distance(crumbs[index], crumbs[index + 1]);
      index++;
    }
    const lag = distance(a, p);
    const breadcrumb = crumbs[Math.min(index, crumbs.length - 1)] || p;
    // Stay on the leader's trail when catching up or walking a tight bend.
    const target = lag > 58 ? breadcrumb : formation(p, breadcrumb, a, blocks, field.tactic);
    const separation = distance(a, preceding);
    preceding = a;
    const pace = 240 * TICK_DT * (wet(field,a)?PROVISIONAL.hazardSlow:1);
    const hold = lag > 58 ? 18 : 30;
    const step = Math.min(1, Math.min(pace, Math.max(0, separation - hold)) / (distance(a, target) || 1));
    const x=a.x, y=a.y;
    if (!clearLine(a, target, blocks) || !walkableSpot(a, blocks)) {
      const terrain = createTerrain(blocks);
      terrain.pursue(a, target, 240 * (wet(field,a)?PROVISIONAL.hazardSlow:1));
    } else {
      move(a, (target.x - a.x) * step, (target.y - a.y) * step, blocks);
    }
    recoverCompanion(a, crumbs, p, blocks);
    const stride=Math.hypot(a.x-x,a.y-y);
    if(stride>.01){a.facingX=(a.x-x)/stride;a.facingY=(a.y-y)/stride;}
  }
  let rescue = field.rescue;
  if (rescue.carriedBy) {
    const carrier = party.find(a => a.id === rescue.carriedBy);
    if (carrier) rescue = {...rescue, x: carrier.x - carrier.facingX * 18, y: carrier.y - carrier.facingY * 18};
  }
  return {...field, party, trail: crumbs, rescue, hazardSlow: slow};
}

function recoverCompanion(actor, trail, leader, blocks) {
  if (walkableSpot(actor, blocks) && distance(actor, leader) < 120) return;
  let nearest = 0, best = Infinity;
  for (let i = 0; i < trail.length; i++) {
    const d = distance(actor, trail[i]);
    if (d < best) { best = d; nearest = i; }
  }
  const goal = best > 10 ? trail[nearest] : (trail[Math.max(0, nearest - 1)] || leader);
  if (!goal) return;
  const terrain = createTerrain(blocks);
  if (!terrain.pursue(actor, goal, 240)) {
    const d = distance(actor, goal) || 1;
    const step = Math.min(240 * TICK_DT, d);
    move(actor, (goal.x - actor.x) / d * step, (goal.y - actor.y) / d * step, blocks);
  }
  if (walkableSpot(actor, blocks)) return;
  for (let r = 4; r <= 36; r += 4) {
    for (let i = 0; i < 12; i++) {
      const spot = {x: actor.x + Math.cos(i * Math.PI / 6) * r, y: actor.y + Math.sin(i * Math.PI / 6) * r};
      if (!walkableSpot(spot, blocks)) continue;
      actor.x = spot.x; actor.y = spot.y;
      return;
    }
  }
}

// Test the visible body too. A glancing swipe can clip an edge, but a
// prop behind or directly beside the cat cannot redirect the strike.
function withinSwipe(a,b,reach){
  const x=b.x-a.x, y=b.y-a.y;
  if(x*a.facingX+y*a.facingY<=0 || !inReach(a,b,reach))return false;
  if(inArc(a,b,SWIPE_ARC))return true;
  const side=Math.sign(a.facingX*y-a.facingY*x);
  const edge=Math.atan2(a.facingY,a.facingX)+side*SWIPE_ARC/2;
  const along=Math.max(0,Math.min((a.radius||12)+reach,x*Math.cos(edge)+y*Math.sin(edge)));
  return Math.hypot(x-along*Math.cos(edge),y-along*Math.sin(edge))<=b.radius;
}

function hitBreakables(field, actor, blocks, events, swingId, skillReach=0) {
  const reach = actor.reach || tuning.meleeReach;
  const struck = new Set(field.struck);
  const breakables = field.breakables.map(obj => {
    if (obj.broken || obj.hp <= 0) return obj;
    const key = swingKey(actor.id, swingId) + ':' + obj.id;
    if (struck.has(key)) return obj;
    const cover = blocks.filter(box => box[0] !== obj.x || box[1] !== obj.y);
    const inside=skillReach ? distance(actor,obj)<=skillReach && inArc(actor,obj,2*Math.acos(.42)) : withinSwipe(actor,obj,reach);
    if (!inside || !clearLine(actor,obj,cover)) return obj;
    struck.add(key);
    const hp = obj.hp - 1;
    const broken = hp <= 0;
    events.push({type: broken ? 'break' : 'break-damage', actorId: actor.id, id: obj.id, kind: obj.kind, x: obj.x, y: obj.y, hp, drop: broken ? obj.drop : null});
    return {...obj, hp, broken};
  });
  return {...field, breakables, struck: [...struck].slice(-48)};
}

function collect(field, events) {
  const p = leader(field);
  const pack = field.packs.find(k => k.id === p.id);
  if (!pack) return field;
  let nodes = field.nodes;
  let breakables = field.breakables;
  let cargo = pack.cargo.slice();
  let load = pack.load;
  const take = (item, source) => {
    if (load + item.weight > pack.limit) return false;
    cargo.push(item);
    load += item.weight;
    events.push({type: 'gathered', id: item.id, material: item.material, actorId: p.id, source});
    return true;
  };
  nodes = nodes.filter(n => {
    if (distance(p, n) > 22) return true;
    return !take({id: n.id, material: n.material, quantity: n.quantity, weight: n.weight}, 'node');
  });
  breakables = breakables.map(b => {
    if (!b.broken || b.collected || distance(p, b) > 24) return b;
    const item = {id: b.id + '-drop', material: b.drop, quantity: 1, weight: 1};
    if (!take(item, 'breakable')) return b;
    return {...b, collected: true};
  });
  return {...field, nodes, breakables, packs: field.packs.map(k => k.id === pack.id ? {...k, cargo, load} : k)};
}

function engage(field, group, blocks) {
  const party = field.party.map(a => ({...a}));
  const deep = ['pump','bunker','basin'].includes(group.id);
  const arena = createArena({
    party, playerId: field.playerId, tactics: {hero: field.tactic, kaya: field.tactic},
    startingFocus: party.map(a => a.focus ?? PROVISIONAL.startingFocus),
    seed: field.seed + '/' + group.id,
    enemies: group.enemies.map(e => ({kind: e.kind, x: e.x, y: e.y, id: e.id})),
    tuning: {attackArcRadians:SWIPE_ARC,enemyApproachSpeed:deep?92:76,arenaWidth:W,arenaHeight:H, walkSpeed: 120, runSpeed: 216, meleeReach: leader(field).reach || tuning.meleeReach},
    enemyTuning: {...PROVISIONAL.enemyTuning, pandanMoveSpeed:78,
      ...(deep ? {attackStaggerTicks:24,fernMoveSpeed:86,pitcherMoveSpeed:78,
        pitcherRecoveryTicks:42,fernRecoveryTicks:44} : {})},
  });
  for(const member of arena.party){
    const source=party.find(a=>a.id===member.id);
    member.recoveryTicks=source.recoveryTicks||0;
    if(source.cast)member.cast=structuredClone(source.cast);
    member.facingX=source.facingX; member.facingY=source.facingY;
  }
  if (field.swing) carryStrike(leader({party: arena.party, playerId: field.playerId}), field.swing);
  for (const enemy of arena.enemies) {
    const src = group.enemies.find(e => e.id === enemy.id);
    enemy.variant = src?.variant || group.variant;
    enemy.hp = src?.hp ?? enemy.hp;
    enemy.homeX = src?.x ?? enemy.x;
    enemy.homeY = src?.y ?? enemy.y;
  }
  return {...field, swing: null, mode: 'combat', active: group.id, party: arena.party, arena, awareness: []};
}

function variantStep(arena, previous, events) {
  for (const enemy of arena.enemies) {
    if (enemy.hp <= 0) continue;
    const before = previous.enemies.find(e => e.id === enemy.id);
    if (enemy.variant === 'charge' && enemy.telegraph && !before?.telegraph) {
      const target = arena.party.find(a => a.id === enemy.telegraph.targetId) || arena.party.find(living);
      enemy.commitX = target?.x ?? enemy.x;
      enemy.commitY = target?.y ?? enemy.y;
      events.push({type: 'variant-warn', id: enemy.id, variant: 'charge', x: enemy.commitX, y: enemy.commitY});
    }
    if (enemy.variant === 'charge' && before?.telegraph && !enemy.telegraph && enemy.commitX != null) {
      const dx = enemy.commitX - enemy.x, dy = enemy.commitY - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.x += dx / d * Math.min(46, d);
      enemy.y += dy / d * Math.min(46, d);
      events.push({type: 'variant-act', id: enemy.id, variant: 'charge'});
    }
    if (enemy.variant === 'burrow' && enemy.telegraph && !before?.telegraph) {
      const target = arena.party.find(living);
      enemy.burrowX = (target?.x ?? enemy.x) + 54;
      enemy.burrowY = target?.y ?? enemy.y;
      enemy.burrowAltX = (target?.x ?? enemy.x) - 54;
      enemy.burrowAltY = target?.y ?? enemy.y;
      events.push({type: 'variant-warn', id: enemy.id, variant: 'burrow', x: enemy.burrowX, y: enemy.burrowY, altX: enemy.burrowAltX, altY: enemy.burrowAltY});
    }
    if (enemy.variant === 'burrow' && before?.telegraph && !enemy.telegraph && enemy.burrowX != null) {
      const occupied = arena.party.some(a => living(a) && Math.hypot(a.x - enemy.burrowX, a.y - enemy.burrowY) < 36);
      enemy.x = occupied ? enemy.burrowAltX : enemy.burrowX;
      enemy.y = occupied ? enemy.burrowAltY : enemy.burrowY;
      events.push({type: 'variant-act', id: enemy.id, variant: 'burrow', x: enemy.x, y: enemy.y});
    }
  }
}

function constrain(actors, previous, blocks, field) {
  for (const [i, a] of actors.entries()) {
    const pos = point(previous[i] || a);
    const dx=a.x-pos.x,dy=a.y-pos.y;
    // Affect ordinary footwork only. Preserve knockback, charges and dodges.
    const factor=Math.hypot(dx,dy)<=4 && wet(field,pos) ? PROVISIONAL.hazardSlow : 1;
    move(pos,dx*factor,dy*factor,blocks);
    Object.assign(a, pos);
  }
}

function stepCombat(field, input, blocks, events) {
  const terrain = createTerrain(blocks);
  terrain.windupTicks = WINDUP;
  const before = field.arena;
  const reach = leader(field).reach || tuning.meleeReach;
  // Drive into the final three ticks of the swing, stopping at body contact.
  // The position is authoritative, including on checkpoint restore.
  const actorBefore = leader(field);
  const remaining = actorBefore.attackTicks - tuning.attackActiveTicks;
  let party = before.party;
  if (!field.dodge && !input.switchToId && remaining >= 0 && remaining <= 2 &&
      actorBefore.hp > 0 && !actorBefore.cast && actorBefore.attackTicks > 0) {
    const a = actorBefore;
    const x = a.facingX, y = a.facingY;
    // Step straight ahead only. No enemy selection or steering.
    const braced=field.breakables.some(b=>!b.broken && withinSwipe(a,b,reach));
    if(!braced && x*(input.moveX||0)+y*(input.moveY||0)>.15){
      const step=[4,7,4][remaining];
      const driven={...a};
      move(driven,x*step,y*step,blocks);
      if(!before.enemies.some(e=>living(e) && distance(driven,e)<a.radius+e.radius))
        party=party.map(m=>m.id===a.id?driven:m);
    }
  }
  // Explicit aim bypasses the legacy nearest-enemy assist. Movement into a
  // blocked prop still turns the cat. Keep the swing heading through contact.
  if(input.attackPressed || input.attackHeld){
    const moving=Math.hypot(input.moveX||0,input.moveY||0)>.001;
    const dx=moving?(input.moveX||0):actorBefore.facingX;
    const dy=moving?(input.moveY||0):actorBefore.facingY;
    input={...input,aimX:dx||0,aimY:dy||(!dx?-1:0)};
    if(!actorBefore.attackTicks && moving) {
      const n=Math.hypot(dx,dy);
      party=party.map(m=>m.id===actorBefore.id?{...m,facingX:dx/n,facingY:dy/n}:m);
    }
  }
  const arenaIn = {...before, party, tuning: {...before.tuning, meleeReach: reach}, terrain: undefined};
  const result = stepWithSkills(arenaIn, input, advanceSkills, terrain);
  const arena = result.state;
  events.push(...result.events);
  variantStep(arena, before, events);
  constrain(arena.party, before.party, blocks,field);
  constrain(arena.enemies, before.enemies, blocks,field);
  let next = {...field, arena, party: arena.party, playerId: arena.playerId};
  const actor = leader(next);
  if(result.events.some(e=>e.type==='attack-start' && e.actorId===actor.id))
    next.swingSerial++;
  if(actor.id===actorBefore.id && remaining>=-3 && remaining<=0 && actorBefore.attackTicks>0 && living(actor)){
    next=hitBreakables(next,{...actor,facingX:actorBefore.facingX,facingY:actorBefore.facingY},blocks,events,next.swingSerial);
  }
  if (arena.outcome && arena.outcome !== 'victory') return {...next, mode: 'defeat'};
  const home = field.groups.find(g => g.id === field.active);
  const p = leader(next);
  const cleared = arena.outcome === 'victory';
  const escaped = home && distance(p, {x: home.enemies[0].x, y: home.enemies[0].y}) > 240
    && arena.projectiles.length === 0
    && arena.enemies.filter(living).every(e => !e.telegraph && distance(p, e) > 130);
  if (!cleared && !escaped) return next;
  const groups = field.groups.map(g => g.id !== home.id ? g : {
    ...g, cleared,
    enemies: g.enemies.map((e, i) => ({...e, hp: arena.enemies[i].hp, x: arena.enemies[i].x, y: arena.enemies[i].y})),
  });
  // Keep a short follow trail so companions do not collapse onto the leader.
  const trail = next.party.filter(living).map(point);
  next = {...next, groups, mode: 'explore', active: null, arena: null, trail, swing: null};
  events.push({type: cleared ? 'cleared' : 'escaped', group: home.id});
  if (cleared) {
    const livingIds = next.party.filter(living).map(a => a.id);
    next.expeditionXp = (next.expeditionXp || 0) + 1;
    next.choiceQueue = livingIds.slice(1);
    next.choice = livingIds.length ? {
      actorId: livingIds[0],
      options: Object.keys(PROVISIONAL.instincts),
    } : null;
    if (next.choice) events.push({type: 'instinct-offer', actorId: next.choice.actorId, options: next.choice.options, expeditionXp: next.expeditionXp});
  }
  return next;
}

function dodgeDirection(actor, input) {
  const x = input.moveX || 0, y = input.moveY || 0;
  const mag = Math.hypot(x, y);
  if (mag > 0.05) return {dx: x / mag, dy: y / mag};
  const len = Math.hypot(actor.facingX, actor.facingY);
  return len ? {dx: actor.facingX / len, dy: actor.facingY / len} : {dx: 0, dy: -1};
}

export function dodgeReady(field) {
  const i = field.party.findIndex(a => a.id === field.playerId);
  const remaining = field.dodgeTimers?.[i]?.remaining ?? 0;
  const actor = field.party[i];
  return {ready: !!actor?.hp && field.mode !== 'defeat' && remaining <= 1, remaining, total: field.dodgeTimers?.[i]?.total ?? DODGE.cooldown};
}

function advance(field, input, blocks, events) {
  if (field.choice) return field;
  if (field.mode === 'explore') {
    let next = travel(field, input, blocks);
    // Run the same skill timeline on the trail. Work only on cloned actor state.
    for(const a of next.party){
      a.attackTicks=0;
      a.recoveryTicks=Math.max(0,(a.recoveryTicks||0)-1);
      a.guarding=false;
      if(a.cast)a.cast={...a.cast,hit:[...a.cast.hit]};
    }
    const actor=leader(next);
    const active=field.swing && field.swing.age+1<field.swing.duration;
    const skillState={party:next.party,enemies:[],tick:next.fieldTick||0,
      tuning:{...tuning,arenaWidth:W,arenaHeight:H},terrain:createTerrain(blocks)};
    advanceSkills(skillState,actor,input,input.skillPressed && !active,events);
    next.awareness = sense(next, blocks);
    const pressed = input.attackPressed === true;
    const held = input.attackHeld === true;
    const {swing, events: freeEvents} = freeStrike(field.swing, actor, (pressed || held) && !actor.recoveryTicks && !actor.cast);
    if(swing?.age===0){
      const previous=actor.focus;
      actor.focus=nextFocus(previous,'strike');
      if(actor.focus!==previous)events.push({type:'focus-change',actorId:actor.id,previous,focus:actor.focus,reason:'strike'});
    }
    events.push(...freeEvents);
    next.swing = swing;
    if (swing?.age === 0) next.swingSerial = (field.swingSerial || 0) + 1;
    if (swing && swing.age >= WINDUP && swing.age < WINDUP+tuning.attackActiveTicks)
      next=hitBreakables(next,{...leader(next),facingX:swing.facingX,facingY:swing.facingY},blocks,events,next.swingSerial);
    const target = next.awareness.find(c => c.inReach && (pressed || swing));
    const close = next.awareness.find(c => c.distance <= PROVISIONAL.engageDistance && c.alert > 0);
    const groupId = target?.group || close?.group;
    if (groupId) {
      const group = next.groups.find(g => g.id === groupId);
      next = engage(next, group, blocks);
      events.push({type: 'engaged', group: group.id});
      // carryStrike already advanced this frame. Step combat on the next tick.
    }
    next = collect(next, events);
    return next;
  }
  if (field.mode === 'combat') return collect(stepCombat(field, input, blocks, events), events);
  return field;
}

export function tickRun(run, input = {}) {
  if (run.result) return {state: run, events: []};
  const blocks = blocksOf(run);
  const events = [];
  let field = {...run.field, fieldTick:run.seq+1, party: run.field.party.map(a => ({...a}))};
  if (field.dodge || field.swing || leader(field).attackTicks>0) input = {...input,switchToId:null};
  if (input.switchToId && field.party.some(a => a.id === input.switchToId && a.hp > 0)) {
    field.playerId = input.switchToId;
    if (field.arena) field.arena = {...field.arena, playerId: field.playerId};
  }
  const i = field.party.findIndex(a => a.id === field.playerId);
  const ready = dodgeReady(field).ready;
  const start = input.dodgePressed === true && ready && !field.choice;
  const timers = field.party.map((_, j) => {
    const old = field.dodgeTimers?.[j];
    return old?.remaining > 1 ? {...old, remaining: old.remaining - 1} : null;
  });
  let dash = field.dodge;
  if (start) {
    const total = field.party[i].dodgeCooldown || cooldownTicks(field.dodgeReductions?.[i] || 0);
    timers[i] = {remaining: total, total};
    dash = {id: field.party[i].id, age: 0, ...dodgeDirection(field.party[i], input)};
    events.push({type: 'dodge-start', actorId: field.party[i].id, cooldown: total});
  } else if (dash) {
    dash = dash.age + 1 < DODGE.ticks ? {...dash, age: dash.age + 1} : null;
  }
  field.dodge = dash;
  field.dodgeTimers = timers.some(Boolean) ? timers : null;
  if (dash && dash.id !== field.playerId) field.dodge = dash = null;
  if (dash) {
    const actor = {...field.party[i]};
    const step = DODGE.distance * (1.6 - 1.2 * dash.age / (DODGE.ticks - 1)) / DODGE.ticks;
    actor.facingX = dash.dx; actor.facingY = dash.dy;
    actor.invulnTicks = Math.max(2, actor.invulnTicks || 0);
    move(actor, dash.dx * step, dash.dy * step, blocks);
    field.party = field.party.map((a, j) => j === i ? actor : a);
    if (field.arena) field.arena = {...field.arena, party: field.party};
    field = advance(field, {}, blocks, events);
  } else {
    field = advance(field, input, blocks, events);
  }
  for(const e of events.filter(e=>e.type==='skill-start'))
    field.skillSerial={...field.skillSerial,[e.actorId]:run.seq};
  // Apply each Flurry to a prop at most once, even where two sweeps overlap.
  for(const e of events.filter(e=>e.type==='skill-pulse' && e.name==='Flurry')){
    const caster=field.party.find(a=>a.id===e.actorId);
    const serial=field.skillSerial?.[caster.id] ?? run.seq;
    const reach=caster.skillReach||72;
    const face={...caster,x:e.x,y:e.y,facingX:Math.cos(e.angle),facingY:Math.sin(e.angle)};
    field=hitBreakables(field,face,blocks,events,'skill-'+serial,reach);
  }
  if(!field.bonusFound && !field.choice && field.mode==='explore' &&
      field.breakables.some(b=>b.id==='growth-secret' && b.broken && distance(leader(field),b)<=30)){
    const actorId=leader(field).id;
    field={...field,bonusFound:true,choiceQueue:[],choice:{actorId,options:Object.keys(PROVISIONAL.instincts)}};
    events.push({type:'instinct-offer',actorId});
  }
  field = refresh(field);
  let result = run.result;
  if (field.mode === 'defeat') {
    result = {kind: 'defeat', rescued: false, instinctsExpired: true};
    events.push({type: 'run-ended', ...result});
  }
  return {state: {...run, seq: run.seq + 1, field, result}, events};
}

export function chooseRunInstinct(run, instinctId) {
  if (run.result || !run.field.choice) return {state: run, events: [], reason: 'unavailable'};
  if (!run.field.choice.options.includes(instinctId)) return {state: run, events: [], reason: 'unavailable'};
  const actorId = run.field.choice.actorId;
  const instincts = {...run.field.instincts, [actorId]: chooseInstinct(run.field.instincts[actorId], instinctId)};
  const queue = [...(run.field.choiceQueue || [])];
  const nextId = queue.shift() || null;
  const choice = nextId ? {actorId: nextId, options: Object.keys(PROVISIONAL.instincts)} : null;
  const field = refresh({...run.field, instincts, choice, choiceQueue: queue});
  const events = [{type: 'instinct-chosen', actorId, instinctId, record: instincts[actorId]}];
  if (choice) events.push({type: 'instinct-offer', actorId: choice.actorId, options: choice.options, expeditionXp: field.expeditionXp});
  return {state: {...run, seq: run.seq + 1, field}, events};
}

export function carryRun(run, carrierId) {
  if (run.result || run.field.mode !== 'explore' || run.field.rescue.carriedBy || run.field.rescue.extracted) {
    return {state: run, events: [], reason: 'unavailable'};
  }
  const carrier = run.field.party.find(a => a.id === carrierId && a.hp > 0);
  if (!carrier || distance(carrier, run.field.rescue) > 42) return {state: run, events: [], reason: 'unavailable'};
  const field = refresh({...run.field, rescue: {...run.field.rescue, carriedBy: carrierId}});
  return {state: {...run, seq: run.seq + 1, field}, events: [{type: 'carry', actorId: carrierId, rescueId: field.rescue.id}]};
}

export function exitOptions(run) {
  if (run.result || run.field.mode !== 'explore') return [];
  const p = leader(run.field);
  const blocks = blocksOf(run);
  return run.field.layout.exits.filter(e => distance(p, e) <= PROVISIONAL.exitRadius && clearLine(p, e, blocks))
    .map(e => ({kind: 'extract', id: e.id, runId: run.runId, seq: run.seq}));
}

export function confirmExit(run, choice) {
  const match = exitOptions(run).find(o => o.id === choice?.id && o.seq === choice.seq && o.runId === choice.runId);
  if (!match) return {state: run, events: [], reason: 'unavailable'};
  const rescued = !!run.field.rescue.carriedBy;
  const field = {
    ...run.field,
    instincts: blankInstincts(run.field.party),
    rescue: {...run.field.rescue, extracted: rescued, carriedBy: rescued ? run.field.rescue.carriedBy : null},
    party: run.field.party.map(a => ({...a, durability: a.durability})),
  };
  const result = {
    kind: 'extract', exitId: match.id, rescued,
    carrierId: rescued ? run.field.rescue.carriedBy : null,
    instinctsExpired: true,
    durabilityLoss: 0,
  };
  return {state: {...run, seq: run.seq + 1, field, result}, events: [{type: 'run-ended', ...result}]};
}

export function runReport(run) {
  if (!run.result) return null;
  return {
    ...run.result,
    runId: run.runId,
    seed: run.seed,
    cleared: run.field.groups.filter(g => g.cleared).map(g => g.id),
    travellers: run.field.party.map((a, i) => ({
      id: a.id, hp: a.hp, focus: a.focus, gear: a.gear, durability: a.durability,
      carried: run.field.packs[i].cargo,
    })),
  };
}


export function changeTactic(run,tactic){
  if(run.result || run.field.choice || !['balanced','aggressive','defensive'].includes(tactic))
    return {state:run,reason:'unavailable'};
  const field={...run.field,tactic};
  if(field.arena) for(const a of field.party) field.arena=setCompanionTactic(field.arena,a.id,tactic);
  return {state:{...run,field,seq:run.seq+1},events:[{type:'formation',tactic}]};
}
