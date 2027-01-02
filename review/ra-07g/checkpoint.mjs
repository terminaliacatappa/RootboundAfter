import {DODGE,cooldownTicks} from '../ra-07d/dodge.mjs';
import {ENEMIES} from '../ra-03d/enemies.mjs';
import {savesEqual as same} from '../ra-03f/storage.mjs';
import {restoreArena,TACTIC_IDS} from '../ra-05e/arena.mjs';
import {W,H,sites} from '../ra-07a/world.mjs';
import {STANCES} from '../ra-07e/companions.mjs';
import {startRun,exitOptions} from './expedition.mjs';

export const encodeRun=s=>JSON.stringify(s);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const point=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=W&&p.y>=0&&p.y<=H;
function check(ok){if(!ok)throw new RangeError('Invalid field checkpoint')}

function inventory(f,initial){
  const remaining=new Map(initial.nodes.map(n=>[n.id,n]));
  function take(node){
    check(remaining.has(node.id)&&same(node,remaining.get(node.id)));
    remaining.delete(node.id);
  }
  check(Array.isArray(f.nodes)&&f.packs.length===initial.packs.length);
  f.nodes.forEach(take);
  f.packs.forEach((pack,i)=>{
    const base=initial.packs[i];
    check(pack.id===base.id&&pack.limit===base.limit&&STANCES.includes(pack.stance));
    check(count(pack.load)&&pack.load<=pack.limit&&Array.isArray(pack.cargo));
    let load=0;
    for(const node of pack.cargo){take(node);load+=node.weight*node.quantity}
    check(load===pack.load);
    const t=pack.task;
    if(t!==null)check(f.mode==='explore'&&point(t)&&count(t.ticks)&&t.ticks<18&&
      (t.kind==='gather'?f.nodes.some(n=>n.id===t.id):
        t.kind==='inspect'&&sites.some(site=>'site/'+site[4]===t.id)));
  });
  check(!remaining.size);
}

function field(f,initial){
  check(f.seed===initial.seed&&['explore','combat','defeat'].includes(f.mode));
  check(f.trail.length>0&&f.trail.length<=32&&f.trail.every(point));
  check(f.investigated.every(id=>sites.some(s=>'site/'+s[4]===id))&&
    new Set(f.investigated).size===f.investigated.length);
  check(f.party.length===initial.party.length&&f.party.some(a=>a.id===f.playerId&&(a.hp||f.mode==='defeat')));
  f.party.forEach((a,i)=>{
    for(const key of ['id','species','maxHp','attack','defense','speed','radius','skillCost'])
      check(a[key]===initial.party[i][key]);
    check(point(a)&&count(a.hp)&&a.hp<=a.maxHp&&count(a.focus)&&a.focus<=5&&
      Number.isFinite(a.ultimate)&&a.ultimate>=0);
    if(f.tactics&&Object.hasOwn(f.tactics,a.id))check(TACTIC_IDS.includes(f.tactics[a.id]));
  });
  check(same(f.dodgeReductions,initial.dodgeReductions));
  check(f.party.every(a=>!a.evading));
  if(f.dodgeTimers!=null){
    check(Array.isArray(f.dodgeTimers)&&f.dodgeTimers.length===f.party.length);
    f.dodgeTimers.forEach((timer,i)=>{
      if(timer!==null)check(timer.total===cooldownTicks(initial.dodgeReductions?.[i])&&
        count(timer.remaining)&&timer.remaining>0&&timer.remaining<=timer.total);
    });
  }
  if(f.dodge!=null){
    const {id,dx,dy,age}=f.dodge;
    const timer=f.dodgeTimers?.[f.party.findIndex(a=>a.id===id)];
    check(id===f.playerId&&count(age)&&age<DODGE.ticks&&timer&&timer.total-timer.remaining===age&&
      Number.isFinite(dx)&&Number.isFinite(dy)&&Math.abs(Math.hypot(dx,dy)-1)<.001);
  }
  if(f.swing!=null){
    const {age,duration,facingX,facingY}=f.swing;
    check(f.mode==='explore'&&count(age)&&count(duration)&&age<duration&&duration<=512&&
      Number.isFinite(facingX)&&Number.isFinite(facingY)&&Math.abs(Math.hypot(facingX,facingY)-1)<.001);
  }
  inventory(f,initial);
  check(f.groups.length===initial.groups.length);
  f.groups.forEach((g,i)=>{
    const base=initial.groups[i];
    check(g.id===base.id&&g.enemies.length===base.enemies.length);
    g.enemies.forEach(({hp,...identity},j)=>{
      check(same(identity,base.enemies[j])&&(hp===undefined||(count(hp)&&hp<=ENEMIES[identity.kind].maxHp)));
    });
    check(g.cleared===g.enemies.every(e=>e.hp===0));
  });
  check(f.awareness.every(c=>count(c.ticks)&&positiveDelay(c)&&
    f.groups.some(g=>g.id===c.group&&g.enemies.some(e=>e.id===c.id))));
  if(f.mode==='explore'){
    check(f.arena===null&&f.active===null);
    return;
  }
  const g=f.groups.find(g=>g.id===f.active);
  check(g&&!g.cleared&&f.arena.version===3&&!f.arena.terrain&&!f.arena.paused);
  const a=restoreArena(f.arena);
  check(a.seed===f.seed+'/'+g.id&&a.playerId===f.playerId&&same(a.party,f.party));
  check(a.tuning.arenaWidth===W&&a.tuning.arenaHeight===H);
  check(a.enemies.length===g.enemies.length&&a.enemies.every((e,i)=>
    e.id===g.enemies[i].id&&e.kind===g.enemies[i].kind));
  check(f.mode==='combat'?a.outcome===null:['defeat','simultaneous'].includes(a.outcome));
  f.arena=a;
  f.party=a.party;
}
function positiveDelay(c){return count(c.delay)&&c.delay>0&&c.ticks<=c.delay&&c.alert===c.ticks/c.delay}

// Supply the trusted original departure, not config read from the checkpoint.
export function decodeRun(raw,config,blocks=[]){
  const s=JSON.parse(raw);
  if(s?.version>1)throw new RangeError('Newer field checkpoint');
  const initial=startRun(config);
  check(s.version===1&&s.runId===initial.runId&&count(s.seq)&&s.seq<Number.MAX_SAFE_INTEGER);
  field(s.field,initial.field);
  const r=s.result;
  check((s.field.mode==='defeat')===(r?.kind==='defeat'));
  if(r!==null){
    check(s.seq>0&&r.id===s.runId+'/'+s.seq);
    if(r.kind==='defeat')check(r.spentId===null&&r.exitId===null);
    else{
      const prior={...s,items:initial.items,result:null};
      check(exitOptions(prior,blocks).some(o=>o.kind===r.kind&&
        (o.kind==='emergency'?o.id===r.spentId&&r.exitId===null:o.id===r.exitId&&r.spentId===null)));
    }
  }
  check(same(s.items,initial.items.filter(id=>id!==r?.spentId)));
  return s;
}
