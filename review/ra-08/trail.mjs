import {createMotion} from '../ra-04l/park.mjs';
import {accumulateTicks, TICK_DT} from '../ra-05e/arena.mjs';
import {available, skillName} from '../ra-05g/skills.mjs';
import {W, H, clamp, follow, view} from './world.mjs';
import {paintLandscape, drawPlant, drawBreakable} from './landscape.mjs';
import {createAnim, applyEvents, swingPose, plantWarning, strikeYaw} from './anim.mjs';
import {createControls} from './controls.mjs';
import {createRa08Session} from './session.mjs';
import {dodgeReady} from './run.mjs';
import {PROVISIONAL} from './provisional.mjs';
import {generateLayout, roomAt} from './rooms.mjs';

const $ = id => document.getElementById(id);
const screen = $('world'), g = screen.getContext('2d');
const controls = createControls();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const slot = params.get('slot') || 'first';
const seed = params.get('seed') || PROVISIONAL.seed;
const session = createRa08Session({slot, seed, storage: localStorage, locks: navigator.locks});
const anim = createAnim();
const cam = {x: 0, y: 0};
let frame = null, ready = false, last = 0, time = 0, fraction = 0, lastTick = 0;
let actors = null, base = null, items = [], bannerUntil = 0, attacking = null, lastPlace = 'Trailhead';
const brokenAt = new Map();

function run() { return frame?.run; }
function state() { return run()?.field; }
function leader() { const s = state(); return s?.party.find(a => a.id === s.playerId) || s?.party[0]; }
function reset() { controls.reset(); attacking = null; $('stick').hidden = true; }
function toast(text, ms = 1500) {
  $('banner').hidden = false; $('banner').textContent = text; bannerUntil = time + ms / 1000;
}
function accept(view) {
  frame = view;
  if (view.status === 'missing') { $('begin').hidden = false; $('resume').hidden = true; }
  else if (view.status === 'paused') { $('resume').hidden = false; $('begin').hidden = true; }
  else { $('begin').hidden = true; $('resume').hidden = true; }
  if (view.run?.result) $('again').hidden = false;
  if (view.events?.length) {
    lastTick++;
    applyEvents(anim, view.events.map(e => ({...e, tick: lastTick})), lastTick);
    for (const e of view.events) {
      if (e.type === 'cleared') toast('Cleared');
      if (e.type === 'break') { brokenAt.set(e.id, lastTick); toast('Broken'); }
      if (e.type === 'instinct-offer') toast('Choose an Instinct');
      if (e.type === 'carry') toast('Carrying');
      if (e.type === 'run-ended') toast(e.kind === 'extract' ? (e.rescued ? 'Extracted with the injured cat' : 'Extracted') : 'The party is down', 4000);
      if (e.type === 'dodge-start') anim.swings.delete(e.actorId);
    }
  }
  paintParty();
  paintChoices();
}
function resize() {
  const {width, height} = view(screen.clientWidth, screen.clientHeight);
  screen.width = width; screen.height = height; g.imageSmoothingEnabled = false;
  if (leader()) follow(cam, leader(), width, height, 1);
}
function paintParty() {
  const s = state(); if (!s) return;
  $('party').replaceChildren(...s.party.map(member => {
    const card = document.createElement('button');
    card.className = 'member';
    card.disabled = !member.hp;
    card.setAttribute('aria-pressed', String(member.id === s.playerId));
    card.innerHTML = '<span></span><small></small><b><i></i></b>';
    card.children[0].textContent = member.name;
    const gearName = PROVISIONAL.gear[member.gear]?.name;
    card.children[1].textContent = (member.hp || 'Out') + ' · ' + (member.focus ?? 0) + (gearName ? ' · ' + gearName : '');
    card.querySelector('i').style.width = Math.max(0, 100 * member.hp / member.maxHp) + '%';
    card.onclick = () => { if (s.mode === 'combat' && member.hp) controls.queueSwitch(member.id); };
    return card;
  }));
  const p = leader();
  const debug = params.has('debug') && !params.has('baseline');
  $('loadout').hidden = !debug;
  if (debug && p) $('loadout').textContent = `${p.name}: ${PROVISIONAL.gear[p.gear]?.name || 'None'} · reach ${p.reach} · recovery ${p.recoveryShown} · dodge ${p.dodgeCooldown}`;
  const ended = !!run()?.result;
  if (ended || s.choice) {
    $('instincts').hidden = true;
    $('instincts').textContent = '';
    return;
  }
  const record = s.instincts?.[p?.id];
  const bits = [];
  const who = p?.name || 'This cat';
  if (record?.evolved) bits.push(`${who}: ${PROVISIONAL.evolution.label} · ${PROVISIONAL.evolution.detail}`);
  else for (const [id, rank] of Object.entries(record?.owned || {})) {
    const spec = PROVISIONAL.instincts[id];
    if (!spec || !rank) continue;
    if (spec.reach) bits.push(`${who}: ${spec.label} rank ${rank} · swipe reach +${spec.reach + (rank - 1) * (spec.rankReach || 0)} px`);
    else if (spec.dodgeReduction) bits.push(`${who}: ${spec.label} rank ${rank} · dodge wait -${Math.round(100 * (spec.dodgeReduction + (rank - 1) * (spec.rankDodge || 0)))}%`);
    else if (spec.skillReach) bits.push(`${who}: ${spec.label} rank ${rank} · skill reach +${spec.skillReach + (rank - 1) * (spec.rankSkill || 0)} px`);
  }
  if (!s.rescue?.extracted && s.rescue?.carriedBy === p?.id) bits.push('Carrying · slower, shorter reach');
  else if (!s.rescue?.extracted && s.rescue?.carriedBy) bits.push('Companion carrying');
  $('instincts').hidden = bits.length === 0;
  $('instincts').textContent = bits.join(' · ');
}
function paintChoices() {
  const box = $('choices');
  const choice = state()?.choice;
  if (!choice || frame.status !== 'playing') { box.hidden = true; box.replaceChildren(); return; }
  $('banner').hidden = true;
  box.hidden = false;
  box.replaceChildren(...choice.options.map(id => {
    const button = document.createElement('button');
    const spec = PROVISIONAL.instincts[id];
    const rank = (state().instincts?.[choice.actorId]?.owned?.[id] || 0) + 1;
    const owned = state().instincts?.[choice.actorId]?.owned || {};
    const evolves = !state().instincts?.[choice.actorId]?.evolved && PROVISIONAL.evolution.from.includes(id) && PROVISIONAL.evolution.from.every(other => other === id || owned[other]);
    const reach = spec.reach ? spec.reach + (rank - 1) * (spec.rankReach || 0) : 0;
    const dodge = spec.dodgeReduction ? Math.round(100 * (spec.dodgeReduction + (rank - 1) * (spec.rankDodge || 0))) : 0;
    const skill = spec.skillReach ? spec.skillReach + (rank - 1) * (spec.rankSkill || 0) : 0;
    const effect = reach ? `Swipe reach +${reach} px` : dodge ? `Dodge wait -${dodge}%` : `Skill reach +${skill} px`;
    button.innerHTML = `<span></span><small></small>`;
    const who = state().party.find(a => a.id === choice.actorId)?.name || 'This cat';
    button.firstChild.textContent = `${who}: ${spec.label} · rank ${rank}`;
    button.lastChild.textContent = evolves
      ? `${effect}. Combines into ${PROVISIONAL.evolution.label}: ${PROVISIONAL.evolution.detail}.`
      : effect;
    button.onclick = () => accept(session.choose(frame.token, id));
    return button;
  }));
}
function nearSite() {
  const p = leader(), sites = state()?.layout.sites || [];
  return sites.find(site => Math.hypot(site.x - p.x, site.y - p.y) < 52) || null;
}
function nearRescue() {
  const s = state(), p = leader();
  return s && !s.rescue.carriedBy && !s.rescue.extracted && Math.hypot(s.rescue.x - p.x, s.rescue.y - p.y) < 42;
}
function show(map) {
  const s = state(); if (!s || frame.status !== 'playing') return;
  accept(session.pause());
  const site = nearSite();
  $('title').textContent = map ? 'Mount Serapong' : site?.name || 'Trail';
  $('chart').hidden = !map;
  const gear = PROVISIONAL.gear[leader().gear];
  $('note').textContent = map
    ? 'Reach the trailhead or the harbour lookout to leave. Instincts end with the expedition.'
    : (site?.note || `${gear?.name || 'No gear'}`);
  if (map) {
    const c = $('chart').getContext('2d');
    c.fillStyle = '#123730'; c.fillRect(0, 0, 264, 280);
    for (const room of s.layout.rooms) {
      c.fillStyle = '#c4a471';
      c.beginPath();
      c.ellipse(room.x / 6, room.y / 6, room.w / 12, room.h / 12, 0, 0, 7);
      c.fill();
    }
    if (s.layout.road) {
      c.strokeStyle = '#8a8770'; c.lineWidth = 3; c.beginPath();
      s.layout.road.forEach((pt, i) => i ? c.lineTo(pt[0] / 6, pt[1] / 6) : c.moveTo(pt[0] / 6, pt[1] / 6));
      c.stroke();
    }
    c.fillStyle = '#f47d36'; c.beginPath(); c.arc(leader().x / 6, leader().y / 6, 4, 0, 7); c.fill();
  }
  $('sheet').showModal();
}
$('close').onclick = () => { $('sheet').close(); if (frame.status === 'paused') accept(session.resume(frame.token)); };
$('map').onclick = () => show(true);
$('interact').onclick = () => {
  if (nearRescue()) {
    accept(session.pause());
    const carrier = leader().id;
    accept(session.resume(frame.token));
    accept(session.carry(frame.token, carrier));
    return;
  }
  show(false);
};
$('begin').onclick = async () => {
  accept(session.begin(frame.token));
  if (state() && !actors) {
    const res = await fetch('../../freddie.glb');
    actors = makeActors(await res.arrayBuffer());
    actors.advance(state(), 0, false);
    if (!base) ({base, items} = paintLandscape(state().layout));
    resize();
    follow(cam, {x: leader().x, y: leader().y + screen.height * 0.16}, screen.width, screen.height, 1);
  }
};
$('resume').onclick = () => accept(session.resume(frame.token));
$('again').onclick = () => location.reload();
$('tactics').onclick = () => {
  if (frame.status !== 'playing') return;
  accept(session.pause());
  const choice = session.options()[0];
  if (!choice) { toast('Stand at an exit to leave'); accept(session.resume(frame.token)); return; }
  accept(session.leave(choice));
};
const actionButton = $('attack');
actionButton.onpointerdown = e => {
  if (e.button !== 0 || attacking !== null) return;
  attacking = e.pointerId; actionButton.setPointerCapture(attacking); controls.pressAttack(); e.preventDefault();
};
actionButton.onpointerup = actionButton.onpointercancel = actionButton.onlostpointercapture = e => {
  if (e.pointerId !== attacking) return;
  attacking = null; controls.releaseAttack();
};
$('dodge').onpointerdown = e => { if (e.button === 0) { e.preventDefault(); controls.pressDodge(); } };
$('skill').onclick = () => controls.pressSkill();
screen.onpointerdown = e => {
  if (controls.pointer || e.button || $('sheet').open) return;
  controls.setPointer(e); screen.setPointerCapture(e.pointerId); $('stick').hidden = false;
  $('stick').style.left = e.clientX + 'px'; $('stick').style.top = e.clientY + 'px';
  controls._origin = {x: e.clientX, y: e.clientY};
};
screen.onpointermove = e => {
  if (controls.pointer?.pointerId !== e.pointerId) return;
  const origin = controls._origin, dx = e.clientX - origin.x, dy = e.clientY - origin.y, d = Math.hypot(dx, dy);
  const s = clamp((d - 3) / 38, 0, 1) / (d || 1);
  controls.setStick(dx * s, dy * s);
  $('stick').firstElementChild.style.transform = 'translate(' + dx * s * 28 + 'px,' + dy * s * 28 + 'px)';
};
screen.onpointerup = screen.onpointercancel = () => { controls.setPointer(null); $('stick').hidden = true; };
window.onkeydown = e => {
  if ($('sheet').open) return;
  if (!e.repeat && e.code === 'KeyM') show(true);
  if (!e.repeat && e.code === 'KeyE') $('interact').click();
  if (!e.repeat && e.code === 'Space') { e.preventDefault(); controls.pressAttack(); }
  if (!e.repeat && e.code === 'KeyG') controls.pressDodge();
  if (e.code.startsWith('Arrow')) e.preventDefault();
  controls.keyDown(e.code);
};
window.onkeyup = e => controls.keyUp(e.code);
window.onblur = reset;
window.onresize = resize;

function readMove(sample) {
  const down = (a, b) => Number(sample.keys.has(a) || sample.keys.has(b));
  let dx = sample.pointer ? sample.u : down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
  let dy = sample.pointer ? sample.v : down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
  const len = Math.hypot(dx, dy);
  if (!sample.pointer && len) {
    const mag = down('ShiftLeft', 'ShiftRight') ? 1 : 0.68;
    dx = dx / len * mag; dy = dy / len * mag;
  }
  return {dx, dy, speed: Math.hypot(dx, dy)};
}
function makeActors(buffer) {
  const map = new Map();
  const rescueSprite = document.createElement('canvas'); rescueSprite.width = rescueSprite.height = 120;
  const rescueCat = Freddie(rescueSprite, buffer); rescueCat.update({...catDefault});
  rescueCat.draw({clip: 'Rest', time: 0.72, yaw: -78, pitch: 68, scale: 148, cx: 0, cy: 0.82, headScale: 1.12, headLift: 2});
  for (const member of state().party) {
    const sprite = document.createElement('canvas'); sprite.width = sprite.height = 120;
    const cat = Freddie(sprite, buffer); cat.update({...catDefault, ...(member.design || {})});
    const motion = createMotion(cat);
    map.set(member.id, {cat, sprite, motion, yaw: -30, pose: motion(0, 0, false).pose, prev: null});
  }
  return {
    advance(s, speed, touch) {
      for (const a of s.party) {
        if (!a.hp) continue;
        const r = map.get(a.id); if (!r) continue;
        const controlled = a.id === s.playerId;
        let mag = controlled ? speed : 0;
        if (!controlled && r.prev) mag = Math.min(1, Math.hypot(a.x - r.prev.x, a.y - r.prev.y) / 3.6);
        r.prev = {x: a.x, y: a.y};
        const step = r.motion(TICK_DT, mag, controlled && touch);
        r.pose = step.pose;
        if (reduced()) { r.pose.lift *= 0.35; r.pose.hopWeight *= 0.4; }
        const swing = swingPose(anim.swings.get(a.id), lastTick, r.cat.clips.Swat?.dur || 0.4, reduced());
        if (swing) r.pose = {...r.pose, clip: swing.clip, time: swing.time, fromPose: r.cat.pose, blend: 0.7, runWeight: 0, hopWeight: 0, lift: 0};
        if (s.rescue?.carriedBy === a.id) {
          r.pose = {
            ...r.pose,
            runWeight: (r.pose.runWeight || 0) * 0.5,
            hopWeight: (r.pose.hopWeight || 0) * 0.35,
            lift: (r.pose.lift || 0) * 0.28,
          };
          r.carry = true;
        } else r.carry = false;
        const cast = s.arena?.party.find(p => p.id === a.id)?.cast;
        if (cast) {
          const swat = r.cat.clips.Swat?.dur || 0.4;
          const beat = ((cast.age || 0) % 4) / 4;
          r.pose = {...r.pose, clip: 'Swat', time: swat * (0.18 + 0.7 * beat), lift: 0, runWeight: 0, hopWeight: 0};
          r.skill = cast;
        } else r.skill = null;
        if (s.dodge?.id === a.id) {
          const t = (s.dodge.age + 1) / 10;
          r.pose = {...r.pose, clip: 'Pounce', time: 0.3 + 0.4 * t, lift: reduced() ? 0 : 0.1 * Math.sin(Math.PI * t), runWeight: 0, hopWeight: 0};
          r.after = r.after || [];
          r.after.push({x: a.x, y: a.y});
          if (r.after.length > 4) r.after.shift();
        } else if (r.after?.length) r.after.shift();
        const face = swing ? (anim.swings.get(a.id).facingX ?? a.facingX) : a.facingX;
        const fy = swing ? (anim.swings.get(a.id).facingY ?? a.facingY) : a.facingY;
        const target = swing ? strikeYaw(face, fy, r.yaw) : -Math.atan2(face, fy || -1) * 180 / Math.PI;
        r.yaw = (r.yaw + clamp(((target - r.yaw) % 360 + 540) % 360 - 180, -16, 16)) % 360;
        r.cat.draw({...r.pose, yaw: r.yaw, pitch: 31, scale: 128, cx: 0, cy: 0.65, headScale: 1.34, headLift: 16});
        r.swing = swing; r.lift = r.pose.lift || 0;
      }
    },
    draw(ctx, s, x, y) {
      for (const a of [...s.party].sort((p, q) => p.y - q.y)) {
        if (!a.hp) continue;
        const r = map.get(a.id); if (!r) continue;
        const px = Math.round(a.x) - x, py = Math.round(a.y) - y - (reduced() ? 0 : Math.round((r.lift || 0) * 18));
        ctx.fillStyle = '#11251d99';
        ctx.beginPath(); ctx.ellipse(Math.round(a.x) - x, Math.round(a.y) - y, 17, 6, 0, 0, 7); ctx.fill();
        if (r.after?.length && !reduced()) {
          for (let i = 0; i < r.after.length; i++) {
            const ghost = r.after[i];
            ctx.globalAlpha = 0.14 + 0.1 * i;
            ctx.drawImage(r.sprite, Math.round(ghost.x) - x - 49, Math.round(ghost.y) - y - 63, 98, 98);
          }
          ctx.globalAlpha = 1;
        }
        const squash = (r.swing?.squash || 1) * (r.carry ? 0.94 : 1);
        ctx.save();
        ctx.translate(px, py + (r.carry ? 3 : 0));
        ctx.rotate((a.facingX < 0 ? -1 : 1) * ((r.swing?.lean || 0) + (r.carry ? 0.06 : 0)));
        ctx.scale(1 / Math.sqrt(squash), squash);
        ctx.drawImage(r.sprite, -49, -63, 98, 98);
        ctx.restore();
        if (r.skill && !reduced()) {
          ctx.fillStyle = '#f0c45a';
          ctx.fillRect(px + Math.round(a.facingX * 18) - 1, py - 26 + Math.round(a.facingY * 8), 3, 3);
          ctx.fillRect(px + Math.round(a.facingX * 24), py - 20 + Math.round(a.facingY * 8), 2, 2);
          ctx.fillStyle = '#fff1b0';
          ctx.fillRect(px + Math.round(a.facingX * 14), py - 30 + Math.round(a.facingY * 6), 2, 2);
        }
        if (r.swing?.spark && !reduced()) {
          ctx.fillStyle = '#fff4c4';
          ctx.fillRect(px + Math.round(a.facingX * 16), py - 24 + Math.round(a.facingY * 8), 3, 3);
        }
        if (r.swing?.whiff && !reduced()) {
          ctx.fillStyle = '#d8c48a';
          ctx.fillRect(px - 6, py + 8, 12, 2);
        }
        if (a.id === s.playerId) {
          ctx.fillStyle = '#ffdf68'; ctx.beginPath(); ctx.moveTo(px - 7, py + 14); ctx.lineTo(px + 7, py + 14); ctx.lineTo(px, py + 22); ctx.fill();
        }
      }
      if (s.carriers && s.rescue && !s.rescue.extracted && s.rescue.carriedBy) {
        const carrier = s.carriers.find(a => a.id === s.rescue.carriedBy);
        const drawn = carrier && map.get(carrier.id);
        if (carrier?.hp && drawn) {
          const px = Math.round(carrier.x) - x, py = Math.round(carrier.y) - y - (reduced() ? 0 : Math.round((drawn.lift || 0) * 18));
          const bob = reduced() ? 0 : Math.round((drawn.lift || 0) * 8);
          const ox = carrier.facingX < 0 ? 10 : -10;
          ctx.drawImage(rescueSprite, px - 58 + ox, py - 98 - bob, 116, 116);
          ctx.fillStyle = '#c45a4a'; ctx.fillRect(px - 2 + ox, py - 44 - bob, 11, 4);
          ctx.fillStyle = '#f0d2c4'; ctx.fillRect(px - 6 + ox, py - 47 - bob, 16, 3);
        }
      }
      if (s.carriers && s.rescue && !s.rescue.extracted && !s.rescue.carriedBy) {
        const px = Math.round(s.rescue.x) - x, py = Math.round(s.rescue.y) - y;
        ctx.fillStyle = '#11251d99'; ctx.beginPath(); ctx.ellipse(px, py + 2, 22, 7, 0, 0, 7); ctx.fill();
        ctx.drawImage(rescueSprite, px - 58, py - 70, 116, 116);
        ctx.fillStyle = '#c45a4a'; ctx.fillRect(px + 12, py - 10, 9, 4);
        ctx.fillStyle = '#f0d2c4'; ctx.fillRect(px + 10, py - 13, 13, 3);
        ctx.fillStyle = '#8a2e28'; ctx.fillRect(px + 18, py - 6, 4, 2);
      }
    },
  };
}
function paint() {
  const s = state(); if (!s) {
    if (base) {
      const spawn = generateLayout(seed).spawn;
      follow(cam, {x: spawn.x, y: spawn.y + screen.height * 0.16}, screen.width, screen.height, 1);
      const x = Math.round(cam.x), y = Math.round(cam.y);
      g.drawImage(base, x, y, screen.width, screen.height, 0, 0, screen.width, screen.height);
      for (const item of items) {
        g.drawImage(item.tile, item.x - x - item.tile.width / 2, item.y - y - item.foot);
      }
    }
    return;
  }
  if (!actors) return;
  const p = leader();
  const w = screen.width, h = screen.height;
  const frozen = params.has('freeze') || window.__ra08?.freeze;
  if (frozen) {
    cam.x = clamp(p.x - w * 0.5, 0, Math.max(0, W - w));
    cam.y = clamp(p.y + h * 0.16 - h * 0.54, 0, Math.max(0, H - h));
  } else follow(cam, {x: p.x, y: p.y + h * 0.16}, w, h, TICK_DT);
  const x = Math.round(cam.x), y = Math.round(cam.y);
  g.drawImage(base, x, y, w, h, 0, 0, w, h);
  const foes = s.mode === 'combat' ? s.arena.enemies : s.groups.filter(gp => !gp.cleared).flatMap(gp => gp.enemies);
  const drawables = [
    ...items.map(item => ({y: item.y, item})),
    ...s.breakables.map(obj => ({y: obj.y, obj})),
    ...s.nodes.map(node => ({y: node.y, node})),
    ...foes.filter(e => e.hp !== 0).map(foe => ({y: foe.y, foe})),
    ...s.party.filter(a => a.hp).map(hero => ({y: hero.y, hero})),
  ].sort((a, b) => a.y - b.y);
  for (const row of drawables) {
    if (row.hero) { actors.draw(g, {...s, party: [row.hero]}, x, y); continue; }
    if (row.foe) {
      const px = Math.round(row.foe.x) - x, py = Math.round(row.foe.y) - y;
      const warn = plantWarning(row.foe.kind, row.foe.telegraph, reduced()).warn;
      drawPlant(g, row.foe, px, py, warn, frozen ? 0 : time, reduced());
      continue;
    }
    if (row.obj) {
      const age = brokenAt.has(row.obj.id) ? Math.max(0, lastTick - brokenAt.get(row.obj.id)) : 0;
      drawBreakable(g, row.obj, Math.round(row.obj.x) - x, Math.round(row.obj.y) - y, age);
      continue;
    }
    if (row.node) {
      g.fillStyle = '#e7d7a2'; g.fillRect(Math.round(row.node.x) - x - 3, Math.round(row.node.y) - y - 3, 6, 6);
      continue;
    }
    const item = row.item;
    const left = item.x - x - item.tile.width / 2, top = item.y - y - item.foot;
    const cover = s.party.some(a => a.hp && a.y < item.y && a.y > item.y - item.foot - 10
      && Math.abs(a.x - item.x) < item.tile.width * 0.42);
    if (cover) g.globalAlpha = 0.28;
    g.drawImage(item.tile, left, top);
    g.globalAlpha = 1;
  }
  actors.draw(g, {party: [], carriers: s.party, rescue: s.rescue, playerId: s.playerId}, x, y);
  const ended = !!run().result;
  const playing = frame.status === 'playing' && !ended && !s.choice;
  $('combat').hidden = ended;
  actionButton.hidden = ended;
  actionButton.disabled = !playing;
  const dodge = dodgeReady(s);
  $('dodge').disabled = !playing || !dodge.ready;
  $('dodge').style.setProperty('--wait', dodge.ready ? '0%' : (100 * dodge.remaining / dodge.total) + '%');
  const dodgeCaption = dodge.remaining > 1 ? (Math.ceil(dodge.remaining / 6) / 10).toFixed(1) + 's' : 'Dodge';
  if ($('dodge').lastElementChild.textContent !== dodgeCaption) $('dodge').lastElementChild.textContent = dodgeCaption;
  $('skill').disabled = !playing || s.mode !== 'combat' || !available(s.arena, {...p, attackTicks: 0, recoveryTicks: 0});
  $('tactics').disabled = !playing || s.mode !== 'explore';
  $('skillLabel').textContent = skillName(p) || 'Skill';
  $('interact').hidden = !(playing && s.mode === 'explore' && (nearSite() || nearRescue()));
  const interactLabel = nearRescue() ? 'Carry' : 'Interact';
  if ($('interact').lastChild?.textContent !== interactLabel) $('interact').lastChild.textContent = interactLabel;
  $('hint').hidden = ended || time > 5;
  const here = roomAt(s.layout, p.x, p.y);
  const nearest = s.layout.rooms.map(room => ({room, d: Math.hypot(room.x - p.x, room.y - p.y)})).sort((a, b) => a.d - b.d)[0];
  const place = nearSite()?.name || here?.name || (nearest && nearest.d < 210 ? nearest.room.name : null);
  if (place) lastPlace = place;
  $('place').textContent = place || lastPlace || 'The path';
  if (s.choice || time > bannerUntil) $('banner').hidden = true;
  if (window.__ra08) {
    window.__ra08.state = s; window.__ra08.frame = frame; window.__ra08.mode = s.mode; window.__ra08.cam = cam;
    window.__ra08.p = p; window.__ra08.seed = seed;
  }
}
function tick(renderSpeed, touch) {
  const sample = controls.consume();
  const {dx, dy, speed} = readMove(sample);
  const input = {
    moveX: dx, moveY: dy,
    attackPressed: sample.attackPressed,
    attackHeld: sample.attackHeld || sample.keys.has('Space'),
    dodgePressed: sample.dodgePressed,
    skillPressed: sample.skillPressed,
    switchToId: sample.switchToId,
  };
  accept(session.tick(frame.token, input));
  if (actors && state()) actors.advance(state(), speed, touch);
  return renderSpeed;
}
async function boot() {
  const res = await fetch('../../freddie.glb');
  if (!res.ok) throw Error('model unavailable');
  const buffer = await res.arrayBuffer();
  session.attach(document, window, accept);
  accept(await session.open());
  if (!frame) throw Error('session unavailable');
  ({base, items} = paintLandscape(state()?.layout || generateLayout(seed)));
  if (state()) { actors = makeActors(buffer); actors.advance(state(), 0, false); }
  ready = true; resize(); reset(); paintParty();
  $('hint').textContent = 'Drag to walk · Pull farther to run';
  if (params.has('debug') || params.has('baseline')) window.__ra08 = {session, state: state(), seed, forceDefeat: () => accept(session.forceDefeat(frame.token)), restoreParty: () => accept(session.restoreParty(frame.token)), stageShot: kind => accept(session.stageShot(frame.token, kind))};
  function loop(now) {
    requestAnimationFrame(loop);
    if (!ready || document.hidden || $('sheet').open) { last = now; return; }
    const elapsed = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    if (!params.has('freeze') && !window.__ra08?.freeze) time += elapsed;
    const cpu0 = performance.now();
    let ticks = 0;
    if (frame?.status === 'playing' && !run()?.result && !state()?.choice && !params.has('freeze') && !window.__ra08?.freeze) {
      const stepped = accumulateTicks(fraction, elapsed);
      fraction = stepped.accumulator; ticks = stepped.ticks;
      const sampleSpeed = Math.hypot(controls.move.u, controls.move.v);
      for (let n = 0; n < stepped.ticks; n++) tick(sampleSpeed, !!controls.pointer);
    }
    const sim = performance.now() - cpu0;
    paint();
    const cpu = performance.now() - cpu0;
    if (window.__ra08) window.__ra08.lastCost = {cpu, sim, paint: cpu - sim, ticks};
  }
  requestAnimationFrame(loop);
}
boot().catch(err => { console.error(err); $('hint').textContent = 'Trail unavailable'; });
