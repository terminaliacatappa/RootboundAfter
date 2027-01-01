import {nextFocus} from '../ra-02/focus.mjs';
import {applyArenaDamage,clampActorToArena,partyActorCanAct,nearestLivingActor} from '../ra-05a/arena.mjs';

export const COST=2;
export const skillName=a=>a.species==='cat'?'Flurry':a.species==='pigeon'?'Balm':a.species==='otter'?'Surge':null;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const canHeal=(a,b)=>b.hp>0&&b.hp<b.maxHp&&distance(a,b)<=100;
export function available(s,a){
  if(!a||!skillName(a)||s.outcome||s.paused||a.focus<COST||!partyActorCanAct(a))return false;
  if(skillName(a)==='Balm')return s.party.some(b=>canHeal(a,b));
  if(skillName(a)==='Flurry')return s.enemies.some(b=>b.hp&&!b.invulnTicks&&distance(a,b)<=72);
  return true;
}

function start(s,a,input,events){
  const name=skillName(a);
  const old=a.focus;
  a.focus=nextFocus(old,'skill',COST);
  a.recoveryTicks=24;
  events.push({type:'focus-change',actorId:a.id,tick:s.tick,previous:old,focus:a.focus,reason:'skill'});
  events.push({type:'skill-start',actorId:a.id,tick:s.tick,x:a.x,y:a.y,name});
  if(name==='Balm'){
    for(const b of s.party)if(canHeal(a,b)){
      const amount=Math.min(9,b.maxHp-b.hp);
      b.hp+=amount;
      events.push({type:'heal',source:'Balm',actorId:a.id,targetId:b.id,amount,hp:b.hp,x:b.x,y:b.y,tick:s.tick});
    }
    return;
  }
  let x=input.moveX,y=input.moveY;
  const target=nearestLivingActor(a,name==='Flurry'?s.enemies.filter(b=>!b.invulnTicks):s.enemies);
  if((name==='Flurry'||Math.hypot(x,y)<.05)&&target){x=target.x-a.x;y=target.y-a.y}
  const len=Math.hypot(x,y);
  a.cast={name,age:0,hit:[],dx:len?x/len:a.facingX,dy:len?y/len:a.facingY};
}

// Each sweep can catch new foes. Respect enemy invulnerability and hit each foe once.
export function advanceSkills(s,actor,input,pressed,events){
  if(pressed&&available(s,actor))start(s,actor,input,events);
  const charging=new Set();
  for(const a of s.party){
    const c=a.cast;
    if(!c)continue;
    if(!a.hp){delete a.cast;continue}
    const surge=c.name==='Surge';
    if(surge){
      charging.add(a.id);
      const x0=a.x,y0=a.y;
      a.x+=c.dx*11;a.y+=c.dy*11;
      clampActorToArena(a,s.tuning);
      s.terrain?.constrain(a,x0,y0);
    }
    if(surge||c.age%5===0){
      const angle=Math.atan2(c.dy,c.dx)+(surge?0:[0,-2.1,2.1][c.age/5]);
      a.facingX=Math.cos(angle);a.facingY=Math.sin(angle);
      events.push({type:'skill-pulse',name:c.name,actorId:a.id,tick:s.tick,x:a.x,y:a.y,angle});
      for(const b of s.enemies){
        if(!b.hp||b.invulnTicks||c.hit.includes(b.id))continue;
        const d=distance(a,b);
        if(surge?d>a.radius+b.radius+5:d>72)continue;
        if(!surge&&((b.x-a.x)*a.facingX+(b.y-a.y)*a.facingY)<d*.42)continue;
        if(s.terrain?.blocked(a,b))continue;
        c.hit.push(b.id);
        applyArenaDamage(s,a,b,surge?2*a.attack:Math.max(1,Math.round(1.2*a.attack)-b.defense),events);
      }
    }
    if(++c.age>=(surge?8:11))delete a.cast;
  }
  return charging;
}
