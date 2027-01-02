import {trailName} from './route.mjs';
import {atCache,cacheOptions,cleared,drawCache} from './basin.mjs';
import {drawSlash} from './slash.mjs';
import {ground,airborne,chart} from './field.mjs';
import {receive, fallenPlants, plantBody, partyBody} from './reactions.mjs';
import {createMotion} from '../ra-04l/park.mjs';
import {accumulateTicks, TICK_DT} from '../ra-05e/arena.mjs';
import {COST, skillName} from './skills.mjs';
import {W, H, clamp, follow, view} from './world.mjs';
import {paintLandscape, drawBreakable} from './landscape.mjs';
import {createAnim, applyEvents, paintImpact, swingPose, plantWarning, strikeYaw} from './anim.mjs';
import {createControls} from '../ra-08/controls.mjs';
import {createRa08Session} from './session.mjs';
import {dodgeReady} from '../ra-08/run.mjs';
import {PROVISIONAL} from '../ra-08/provisional.mjs';
import {generateLayout} from './bounds.mjs';
import {roomAt} from '../ra-08/rooms.mjs';

const $ = id => document.getElementById(id);
const screen = $('world'), g = screen.getContext('2d');
const controls = createControls();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const slot = params.get('slot') || 'field';
const seed = params.get('seed') || PROVISIONAL.seed;
const session = createRa08Session({slot, seed, storage: localStorage, locks: navigator.locks});
const anim = createAnim();
const pulses=new Map();
let queuedSkill = null;
let hitStop = 0, readyAt = -1, queuedDodge = null;
const cam = {x: 0, y: 0};
let frame = null, ready = false, last = 0, time = 0, fraction = 0, lastTick = 0;
let initialLayout;
let actors = null, base = null, attacking = null, lastPlace = 'Trailhead';
const brokenAt = new Map();

function run() { return frame?.run; }
function state() { return run()?.field; }
function leader() { const s = state(); return s?.party.find(a => a.id === s.playerId) || s?.party[0]; }
function reset() { queuedSkill=null; queuedDodge=null; controls.reset(); attacking = null; $('stick').hidden = true; }
const notices=[];
function toast(text,kind=''){
  if(run()?.result)return;
  if(state()?.choice){
    notices.push([text,kind]);
    return;
  }
  const feed=$('feed');
  const row=document.createElement('div');
  row.className=kind;
  row.textContent=text;
  if(feed.childElementCount>=3)feed.firstElementChild.remove();
  feed.append(row);
  setTimeout(()=>row.remove(),3400);
}
function accept(view) {
  const previous = state();
  frame = view;
  if(view.status!=='playing' || view.run?.field.choice)queuedSkill=null;
  if (view.status === 'missing') { $('begin').hidden = false; $('resume').hidden = true; }
  else if (view.status === 'paused') { $('resume').hidden = false; $('begin').hidden = true; }
  else { $('begin').hidden = true; $('resume').hidden = true; }
  if (view.run?.result) {
    $('again').hidden = false;
    $('summary').hidden = false;
    $('feed').replaceChildren(); notices.length=0;
    const f=view.run.field, result=view.run.result;
    $('summary').textContent = [
      result.kind==='extract' ? (result.rescued?'Returned with the injured cat':'Returned safely') : 'Party defeated',
      f.groups.filter(a=>a.cleared).length+' / '+f.groups.length+' encounters cleared',
      f.packs.reduce((n,k)=>n+k.load,0)+' supplies gathered',
      f.cacheTaken?'Spillway cache opened':cleared(f)?'Spillway cleared':'Spillway unclaimed'
    ].join('\n');
  }
  if (!state()?.choice && notices.length) {
    for(const entry of notices.splice(0))toast(...entry);
  }
  if (view.events?.length) {
    receive(view.events,previous,state(),time);
    const stop = applyEvents(anim, view.events.map(e => ({...e, tick: lastTick})), lastTick, state()?.playerId);
    if (!reduced() && stop) hitStop = stop;
    for (const e of view.events) {
      if(e.type==='cache')toast(e.id==='rest'?'Party rested':e.id==='focus'?'Focus restored':'+2 shells','loot');
      if(e.type==='gathered') toast('+1 '+e.material,'loot');
      if(e.type==='formation') toast('Companion · '+e.tactic);
      if (e.type === 'cleared') toast('Cleared');
      if (e.type === 'break') { brokenAt.set(e.id, lastTick); toast('Broken'); }
      if(e.type==='instinct-chosen'){
        const who=state().party.find(a=>a.id===e.actorId)?.name || '';
        const evolved=e.record.evolved && !previous?.instincts?.[e.actorId]?.evolved;
        const skill=PROVISIONAL.instincts[e.instinctId]?.label;
        toast(who+' · '+(evolved?'Evolved':skill+' '+e.record.owned[e.instinctId]),'upgrade');
      }
      if (e.type === 'carry') toast('Carrying');
      if(e.type==='skill-pulse' && e.name==='Flurry')
        pulses.set(e.actorId,{start:lastTick,angle:e.angle});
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
  const stamp = JSON.stringify([s.playerId,s.mode,s.party.map(a=>[a.id,a.hp,a.focus,a.gear])]);
  if ($('party').dataset.stamp !== stamp) {
  $('party').dataset.stamp=stamp;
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
    card.onclick = () => { if (frame.status==='playing' && !state().choice && member.hp) controls.queueSwitch(member.id); };
    return card;
  }));
  }
  const p = leader();
  const debug = params.has('debug') && !params.has('baseline');
  $('loadout').hidden = !debug;
  if (debug && p) $('loadout').textContent = `${p.name}: ${PROVISIONAL.gear[p.gear]?.name || 'None'} · reach ${p.reach} · recovery ${p.recoveryShown} · dodge ${p.dodgeCooldown}`;
}
function showInstincts(s,p){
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
  $('decisions').hidden=true;
  const site = nearSite();
  $('title').textContent = map ? 'Mount Serapong' : site?.name || 'Trail';
  $('chart').hidden = !map;
  const gear = PROVISIONAL.gear[leader().gear];
  $('note').textContent = map
    ? 'Reach the trailhead or the harbour lookout to leave. Instincts end with the expedition.'
    : (site?.note || `${gear?.name || 'No gear'}`);
  $('orders').hidden=!map;
  $('instincts').hidden=true;
  if(map) {
    showInstincts(s,leader());
    chart($('chart').getContext('2d'),s,leader());
    $('plan').value=s.tactic;
    $('plan').disabled=!!s.choice;
    describePlan();
    $('note').textContent = 'Dotted line · Old Footpath. '+(s.cacheTaken?'Spillway cache opened. ':'◆ Spillway · three guards, one cache. Pools slow both sides. ')+s.groups.filter(a=>a.cleared).length+' / '+s.groups.length+' cleared · '+s.packs.map((k,i)=>s.party[i].name+' '+k.load+'/'+k.limit).join(' · ')+
      (s.bonusFound?' · Side court found':' · Break the overgrowth near ? and step inside for an extra Instinct.');
  }
  reset();
  $('sheet').showModal();
}
function describePlan(){
  $('description').textContent = {balanced:'Pick targets and avoid danger.',aggressive:'Press the attack and take more risks.',defensive:'Stay close and prioritise safety.'}[$('plan').value];
}
$('plan').onchange=describePlan;
$('close').onclick=()=>$('sheet').close();
$('sheet').onclose=()=>{
  if(frame.status!=='paused')return;
  accept(session.resume(frame.token));
  if(!$('orders').hidden && state().tactic!==$('plan').value) accept(session.tactic(frame.token,$('plan').value));
};
$('map').onclick = () => show(true);
$('interact').onclick = () => {
  if(atCache(state())){
    if(!cleared(state())){toast('Clear the Spillway first');return;}
    const s=state(), options=cacheOptions(s);
    const space=options.some(o=>s.packs.some(k=>k.id===o.id));
    decision('Spillway cache',space?'Choose one reward. The cache opens once.':'Neither cat has two free slots. Choose a party boost or come back later.',
      options.map(o=>[o.label,()=>accept(session.claim(frame.token,o.id))]));
    return;
  }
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
    actors = makeActors(modelBuffer);
    actors.advance(state(), 0, false);
    if (!base) base=paintLandscape(state().layout);
    resize();
    follow(cam, {x: leader().x, y: leader().y + screen.height * 0.16}, screen.width, screen.height, 1);
  }
};
$('resume').onclick = () => accept(session.resume(frame.token));
$('again').onclick = () => {
  if (!run()?.result) return;
  params.set('slot', Date.now().toString(36));
  location.search = params.toString();
};
function decision(title,note,actions,stayPaused=false){
  if(frame.status==='playing')accept(session.pause());
  if(frame.status!=='paused')return;
  reset();
  for(const id of ['orders','chart','instincts'])$(id).hidden=true;
  $('title').textContent=title;
  $('note').textContent=note;
  const token=frame.token;
  const box=$('decisions');
  box.hidden=false;
  box.replaceChildren(...actions.map(([label,apply])=>{
    const b=document.createElement('button');
    b.textContent=label;
    b.onclick=()=>{
      if(frame.status!=='paused'||frame.token!==token)return;
      $('sheet').close();
      if(apply){
        if(stayPaused)apply();
        else {accept(session.resume(token));if(frame.status==='playing')apply();}
      }
    };
    return b;
  }));
  $('sheet').showModal();
}
$('tactics').onclick = () => {
  if(frame.status!=='playing')return;
  accept(session.pause());
  const choice=session.options()[0];
  if(!choice){
    toast('Find a gold exit ring');
    if(frame.status==='paused')accept(session.resume(frame.token));
    return;
  }
  const s=state();
  const cargo=s.packs.flatMap(k=>k.cargo).reduce((n,a)=>n+a.quantity,0);
  const cache=s.cacheTaken?'Spillway cache opened.':cleared(s)?'The Spillway cache is still unopened.':'The Spillway cache is still guarded.';
  const rescue=s.rescue.carriedBy?'The injured cat will return with you.':'The injured cat is still on the trail.';
  decision('Return to camp?',cargo+' supplies gathered. '+rescue+' '+cache+' Instincts expire on return.',[
    ['Keep exploring',null],
    ['Leave the trail',()=>accept(session.leave(choice))]
  ],true);
};
const actionButton = $('attack');
// Suppress Safari double-tap zoom while preserving one activation per tap.
// Cancel its synthesized click on the play surface. Attack already runs on
// pointerdown/up, so only forward taps for the other click-based controls.
const gameSurface=e=>e.target===screen||e.target.closest?.('button:not(dialog button)');
const cancelGesture=e=>{
 if(gameSurface(e)&&e.cancelable)e.preventDefault();
};
for(const type of ['gesturestart','gesturechange','dblclick']){
 document.addEventListener(type,cancelGesture,{capture:true,passive:false});
}
document.addEventListener('touchend',e=>{
 const target=gameSurface(e);
 if(!target||!e.cancelable)return;
 e.preventDefault();
 if(target===true||target.disabled||!target.isConnected)return;
 if(target===actionButton||target===$('dodge'))return;
 const finger=e.changedTouches[0];
 if(finger&&target.contains(document.elementFromPoint(finger.clientX,finger.clientY)))target.click();
},{capture:true,passive:false});
actionButton.onpointerdown = e => {
  if (e.button !== 0 || attacking !== null) return;
  attacking = e.pointerId; actionButton.setPointerCapture(attacking); controls.pressAttack(); e.preventDefault();
};
actionButton.onpointerup = actionButton.onpointercancel = actionButton.onlostpointercapture = e => {
  if (e.pointerId !== attacking) return;
  attacking = null; controls.releaseAttack();
};
$('dodge').onpointerdown = e => { if (e.button === 0) { e.preventDefault(); controls.pressDodge(); } };
$('skill').onclick = () => {
  if(leader().focus<COST){toast('Attack to build Focus');return;}
  controls.pressSkill();
};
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
screen.onpointerup = screen.onpointercancel = e => { if (e.pointerId !== controls.pointer?.pointerId) return; controls.setPointer(null); $('stick').hidden = true; };
window.onkeydown = e => {
  if ($('sheet').open) return;
  if (!e.repeat && e.code === 'KeyM') show(true);
  if (!e.repeat && e.code === 'KeyE') $('interact').click();
  if (!e.repeat && e.code === 'Space') { e.preventDefault(); controls.pressAttack(); }
  if (!e.repeat && e.code === 'KeyF') $('skill').click();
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
        // Trail points arrive in bursts. Keep one gait across the gaps.
        let mag = speed;
        if (controlled) {
          r.strides = null;
          r.heading = null;
        } else {
          const dx = a.x - (r.prev?.x ?? a.x), dy = a.y - (r.prev?.y ?? a.y);
          const dist = Math.hypot(dx, dy);
          const strides = r.strides ??= [];
          strides.push(dist < 8 ? dist : 0);
          if (strides.length > 6) strides.shift();
          const pace = strides.reduce((sum, d) => sum + d, 0) / (strides.length * TICK_DT);
          mag = pace < 2 ? 0 : pace <= 120 ? pace * .68 / 120 : Math.min(1, .68 + (pace - 120) * .32 / 96);
          if (s.mode === 'combat') r.heading = null;
          else if (dist > .02 && dist < 8) r.heading = {x: dx / dist, y: dy / dist};
        }
        r.prev = {x: a.x, y: a.y};
        const step = r.motion(TICK_DT, mag, !controlled || touch);
        r.pose = step.pose;
        if (reduced()) { r.pose.lift *= 0.35; r.pose.hopWeight *= 0.4; }
        const swing = swingPose(anim.swings.get(a.id), lastTick, r.cat.clips.Swat?.dur || 0.4, reduced());
        if (!swing && r.swing) r.release = {pose:r.cat.pose, start:lastTick};
        if (swing || s.dodge?.id === a.id) r.release = null;
        if (r.release && lastTick-r.release.start < 5)
          r.pose = {...r.pose, fromPose:r.release.pose, blend:(lastTick-r.release.start+1)/5};
        if (swing) r.pose = {...r.pose, clip: swing.clip, time: swing.time, fromPose: r.cat.pose, blend: swing.blend, runWeight: 0, hopWeight: swing.coil, hopTime: .28, lift: swing.lift};
        if (s.rescue?.carriedBy === a.id) {
          r.pose = {
            ...r.pose,
            runWeight: (r.pose.runWeight || 0) * 0.5,
            hopWeight: (r.pose.hopWeight || 0) * 0.35,
            lift: (r.pose.lift || 0) * 0.28,
          };
          r.carry = true;
        } else r.carry = false;
        const cast = a.cast;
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
        const face = swing ? (anim.swings.get(a.id).facingX ?? a.facingX) : (r.heading?.x ?? a.facingX);
        const fy = swing ? (anim.swings.get(a.id).facingY ?? a.facingY) : (r.heading?.y ?? a.facingY);
        const target = swing ? strikeYaw(face, fy, r.yaw) : Math.hypot(face, fy) > .001 ? -Math.atan2(face, fy) * 180 / Math.PI : r.yaw;
        r.yaw = (r.yaw + clamp(((target - r.yaw) % 360 + 540) % 360 - 180, -11, 11)) % 360;
        if (window.__ra08) (window.__ra08.poses ??= {})[a.id] = {clip:r.pose.clip, time:r.pose.time, run:r.pose.runWeight, hop:r.pose.hopWeight, yaw:r.yaw};
        r.cat.draw({...r.pose, yaw: r.yaw + (swing?.twist || 0), pitch: 31, scale: 128, cx: 0, cy: 0.65, headScale: 1.34, headLift: 16});
        r.swing = swing; r.lift = swing ? 0 : r.pose.lift || 0;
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
        partyBody(ctx,a,r.sprite,time,reduced());
        ctx.restore();
        if (r.skill && !reduced()) {
          ctx.fillStyle = '#f0c45a';
          ctx.fillRect(px + Math.round(a.facingX * 18) - 1, py - 26 + Math.round(a.facingY * 8), 3, 3);
          ctx.fillRect(px + Math.round(a.facingX * 24), py - 20 + Math.round(a.facingY * 8), 2, 2);
          ctx.fillStyle = '#fff1b0';
          ctx.fillRect(px + Math.round(a.facingX * 14), py - 30 + Math.round(a.facingY * 6), 2, 2);
        }
        if (r.swing?.whiff && !reduced()) {
          ctx.fillStyle = '#d8c48a';
          ctx.fillRect(px - 6, py + 8, 12, 2);
        }
        if (a.id === s.playerId && !r.swing) {
          const h = s.swing || a;
          ctx.save();
          ctx.translate(px,py-9);
          ctx.rotate(Math.atan2(h.facingY,h.facingX));
          ctx.fillStyle='#ffdf68'; ctx.strokeStyle='#49371e'; ctx.lineWidth=1.5;
          ctx.beginPath();ctx.moveTo(24,-6);ctx.lineTo(33,0);ctx.lineTo(24,6);ctx.closePath();
          ctx.stroke();ctx.fill();ctx.restore();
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
      const spawn = initialLayout.spawn;
      follow(cam, {x: spawn.x, y: spawn.y + screen.height * 0.16}, screen.width, screen.height, 1);
      const x = Math.round(cam.x), y = Math.round(cam.y);
      const items=base.draw(g,x,y,screen.width,screen.height);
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
  const items=base.draw(g,x,y,w,h);
  ground(g,s,x,y);
  const foes = s.mode === 'combat' ? s.arena.enemies : s.groups.filter(gp => !gp.cleared).flatMap(gp => gp.enemies);
  const drawables = [
    {y:s.layout.cache.y,cache:true},
    ...items.map(item => ({y: item.y, item})),
    ...s.breakables.map(obj => ({y: obj.y, obj})),
    ...s.nodes.map(node => ({y: node.y, node})),
    ...fallenPlants(time).map(foe => ({y:foe.y, foe})),
    ...foes.filter(e => e.hp !== 0).map(foe => ({y: foe.y, foe})),
    ...s.party.filter(a => a.hp).map(hero => ({y: hero.y, hero})),
  ].sort((a, b) => a.y - b.y);
  for (const row of drawables) {
    if(row.cache){drawCache(g,s,x,y);continue;}
    if (row.hero) {
      const pulse=pulses.get(row.hero.id);
      if(pulse && lastTick-pulse.start<5)drawSlash(g,s,row.hero,pulse,lastTick,x,y,reduced(),true);
      else if(row.hero.id===p.id) drawSlash(g,s,p,anim.swings.get(p.id),lastTick,x,y,reduced());
      actors.draw(g, {...s, party: [row.hero]}, x, y);
      continue;
    }
    if (row.foe) {
      const px = Math.round(row.foe.x) - x, py = Math.round(row.foe.y) - y;
      const warn = plantWarning(row.foe.kind, row.foe.telegraph, reduced()).warn;
      plantBody(g,row.foe,px,py,warn,time,reduced());
      continue;
    }
    if (row.obj) {
      const age = brokenAt.has(row.obj.id) ? Math.max(0, lastTick - brokenAt.get(row.obj.id)) : 0;
      drawBreakable(g, row.obj, Math.round(row.obj.x) - x, Math.round(row.obj.y) - y, age);
      if(!row.obj.broken){
        const left=Math.round(row.obj.x)-x-4*row.obj.maxHp;
        for(let i=0;i<row.obj.maxHp;i++){
          g.fillStyle='#192f25';g.fillRect(left+8*i,Math.round(row.obj.y)-y-26,7,6);
          g.fillStyle=i<row.obj.hp?'#ffdb86':'#586654';g.fillRect(left+8*i+1,Math.round(row.obj.y)-y-25,5,4);
        }
      }
      continue;
    }
    if (row.node) {
      g.fillStyle = '#e7d7a2'; g.fillRect(Math.round(row.node.x) - x - 3, Math.round(row.node.y) - y - 3, 6, 6);
      continue;
    }
    const item = row.item;
    const left = item.x - x - item.tile.width / 2, top = item.y - y - item.foot;
    const cover = s.party.some(a => a.hp && a.y < item.y + 8 && a.y > item.y - item.foot - 18
      && Math.abs(a.x - item.x) < item.tile.width * 0.5);
    if (cover) g.globalAlpha = 0.16;
    g.drawImage(item.tile, left, top);
    g.globalAlpha = 1;
  }
  airborne(g,s,x,y);
  if(s.dodge && !reduced()){
    g.save();g.strokeStyle='#a6fff4';g.lineWidth=2;
    g.beginPath();g.ellipse(p.x-x,p.y-y,21,10,0,0,7);g.stroke();g.restore();
  }
  if (!reduced()) for (const i of anim.impacts) paintImpact(g,i,lastTick-i.tick,x,y);
  actors.draw(g, {party: [], carriers: s.party, rescue: s.rescue, playerId: s.playerId}, x, y);
  const ended = !!run().result;
  const playing = frame.status === 'playing' && !ended && !s.choice;
  $('combat').hidden = ended;
  actionButton.hidden = ended;
  actionButton.disabled = !playing;
  const dodge = dodgeReady(s);
  if (dodge.ready && $('dodge').classList.contains('cooling')) readyAt=time;
  $('dodge').classList.toggle('cooling',!dodge.ready);
  $('dodge').classList.toggle('charged',dodge.ready && time-readyAt<.26);
  $('dodge').disabled = !playing || dodge.remaining>6;
  $('dodge').setAttribute('aria-label', dodge.ready?'Dodge':'Dodge cooling down');
  $('dodge').style.setProperty('--wait', dodge.ready ? '0%' : (100 * dodge.remaining / dodge.total) + '%');
  const dodgeCaption = dodge.remaining > 1 ? (Math.ceil(dodge.remaining / 6) / 10).toFixed(1) + 's' : 'Dodge';
  if ($('dodge').lastElementChild.textContent !== dodgeCaption) $('dodge').lastElementChild.textContent = dodgeCaption;
  $('skill').disabled = !playing || !skillName(p);
  const ready = p.focus>=COST && !p.cast && !p.attackTicks && !p.recoveryTicks && !s.swing && !s.dodge;
  $('skill').classList.toggle('charging',!ready);
  $('tactics').disabled = !playing || s.mode !== 'explore';
  $('skillLabel').textContent = skillName(p) || 'Skill';
  $('skill').dataset.focus=Math.min(COST,p.focus);
  $('skill').setAttribute('aria-label',skillName(p)+' · '+p.focus+' Focus, costs '+COST);
  $('interact').hidden = !(playing && s.mode === 'explore' && (atCache(s) || nearSite() || nearRescue()));
  const interactLabel = atCache(s)?'Cache':nearRescue() ? 'Carry' : 'Interact';
  if ($('interact').lastChild?.textContent !== interactLabel) $('interact').lastChild.textContent = interactLabel;
  $('hint').hidden = ended || time > 5;
  const secret=s.breakables.find(b=>b.id==='growth-secret');
  if(secret && !s.bonusFound && Math.hypot(p.x-secret.x,p.y-secret.y)<94 && !s.choice && !ended){
    $('hint').hidden=false;
    $('hint').textContent=secret.broken?'Step into the clearing':'Strike the overgrowth';
  } else if(time<=5) $('hint').textContent='Face your target · Tap or hold Attack';
  const here = roomAt(s.layout, p.x, p.y);
  const place = nearSite()?.name || here?.name || trailName(s.layout,p);
  if (place) lastPlace = place;
  $('place').textContent = place || lastPlace || 'The path';
  if (window.__ra08) {
    window.__ra08.state = s; window.__ra08.frame = frame; window.__ra08.mode = s.mode; window.__ra08.cam = cam;
    window.__ra08.p = p; window.__ra08.seed = seed;
  }
}
function tick(renderSpeed, touch) {
  const sample = controls.consume();
  const {dx, dy, speed} = readMove(sample);
  const status=dodgeReady(state());
  if(sample.dodgePressed && status.remaining<=6) queuedDodge={id:state().playerId,dx,dy};
  const dodge = status.ready && queuedDodge?.id===state().playerId ? queuedDodge : null;
  if(status.ready || queuedDodge?.id!==state().playerId) queuedDodge=null;
  // One tap may wait for the current swipe to finish, never cross actors.
  const a=leader(), swing=state().swing;
  if(sample.skillPressed && a.focus>=COST) queuedSkill={id:a.id,until:lastTick+24};
  if(queuedSkill && (queuedSkill.id!==a.id || lastTick>queuedSkill.until || sample.switchToId || dodge || a.focus<COST))queuedSkill=null;
  const castNow=queuedSkill && !state().dodge && !a.cast && !a.attackTicks && !(a.recoveryTicks>1)
    && (!swing || swing.age+1>=swing.duration);
  if(castNow)queuedSkill=null;
  const input = {
    moveX: dodge?.dx ?? dx, moveY: dodge?.dy ?? dy,
    attackPressed: sample.attackPressed,
    attackHeld: sample.attackHeld || sample.keys.has('Space'),
    dodgePressed: !!dodge,
    skillPressed: !!castNow,
    switchToId: sample.switchToId,
  };
  const next = session.tick(frame.token, input);
  if (next.run?.seq > frame.run?.seq) lastTick++;
  accept(next);
  if (actors && state()) actors.advance(state(), speed, touch);
  return renderSpeed;
}
let modelBuffer;
async function boot() {
  const res = await fetch('../../freddie.glb');
  if (!res.ok) throw Error('model unavailable');
  modelBuffer = await res.arrayBuffer();
  session.attach(document, window, accept);
  accept(await session.open());
  if (!frame) throw Error('session unavailable');
  initialLayout=state()?.layout || generateLayout(seed);
  base=paintLandscape(initialLayout);
  if (state()) { actors = makeActors(modelBuffer); actors.advance(state(), 0, false); }
  ready = true; resize(); reset(); paintParty();
  $('hint').textContent = 'Face your target · Tap or hold Attack';
  if (params.has('debug') || params.has('baseline')) window.__ra08 = {scenery:base.stats,session, state: state(), seed, forceDefeat: () => accept(session.forceDefeat(frame.token)), restoreParty: () => accept(session.restoreParty(frame.token)), stageShot: kind => accept(session.stageShot(frame.token, kind))};
  function loop(now) {
    requestAnimationFrame(loop);
    if (!ready || document.hidden || $('sheet').open) { last = now; return; }
    let elapsed = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    // Consume wall time without catch-up. Pointer handlers stay live.
    const held = Math.min(hitStop, elapsed);
    hitStop -= held;
    elapsed -= held;
    if (!params.has('freeze') && !window.__ra08?.freeze) time += elapsed;
    const cpu0 = performance.now();
    let ticks = 0;
    if (frame?.status === 'playing' && !run()?.result && !state()?.choice && !params.has('freeze') && !window.__ra08?.freeze) {
      const stepped = accumulateTicks(fraction, elapsed);
      fraction = stepped.accumulator; ticks = stepped.ticks;
      const sampleSpeed = Math.hypot(controls.move.u, controls.move.v);
      for (let n = 0; n < stepped.ticks && !hitStop; n++) tick(sampleSpeed, !!controls.pointer);
    }
    const sim = performance.now() - cpu0;
    paint();
    const cpu = performance.now() - cpu0;
    if (window.__ra08) window.__ra08.lastCost = {hitStop, lastTick, cpu, sim, paint: cpu - sim, ticks};
  }
  requestAnimationFrame(loop);
}
boot().catch(err => { console.error(err); $('hint').textContent = 'Trail unavailable'; });

