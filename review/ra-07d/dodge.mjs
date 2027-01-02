import {move} from '../ra-07a/world.mjs';

export const DODGE=Object.freeze({cooldown:60,minimum:18,ticks:10,distance:60});

// Future equipment and skills supply a combined fractional reduction by actor.
export function cooldownTicks(reduction=0){
  if(!Number.isFinite(reduction)||reduction<0||reduction>1)throw new RangeError('Invalid dodge reduction');
  return Math.max(DODGE.minimum,Math.round(DODGE.cooldown*(1-reduction)));
}

export function dodgeStatus(s){
  const i=s.party.findIndex(a=>a.id===s.playerId);
  const a=s.party[i],timer=s.dodgeTimers?.[i];
  const remaining=timer?.remaining??0;
  return {ready:!!a?.hp&&!a.cast&&s.mode!=='defeat'&&remaining<=1,
    remaining,total:timer?.total??DODGE.cooldown};
}

function direction(a,input){
  const x=input.moveX??0,y=input.moveY??0;
  if(!Number.isFinite(x)||!Number.isFinite(y))throw new RangeError('Invalid dodge input');
  const mag=Math.hypot(x,y);
  if(mag>.05)return {dx:x/mag,dy:y/mag};
  const len=Math.hypot(a.facingX,a.facingY);
  return len?{dx:a.facingX/len,dy:a.facingY/len}:{dx:0,dy:-1};
}

// Timers live above combat so crossing an encounter boundary cannot refresh them.
export function stepDodge(s,input,blocks,advance){
  if(s.mode==='defeat')return {state:s,events:[]};
  const i=s.party.findIndex(a=>a.id===s.playerId);
  const a=s.party[i];
  const start=input.dodgePressed===true&&dodgeStatus(s).ready;
  if(!start&&!s.dodgeTimers)return advance(s,input);
  const timers=s.party.map((_,j)=>{
    const old=s.dodgeTimers?.[j];
    return old?.remaining>1?{...old,remaining:old.remaining-1}:null;
  });
  let dash=s.dodge;
  if(start){
    const total=cooldownTicks(s.dodgeReductions?.[i]);
    timers[i]={remaining:total,total};
    dash={id:a.id,age:0,...direction(a,input)};
  }else if(dash){
    dash=dash.age+1<DODGE.ticks?{...dash,age:dash.age+1}:null;
  }
  const next={...s,dodge:dash,dodgeTimers:timers.some(Boolean)?timers:null};
  if(!dash)return advance(next,input);

  // Ease out over ten protected ticks. Use the same swept foot collision as walking.
  const {dx,dy,age}=dash;
  const step=DODGE.distance*(1.6-1.2*age/(DODGE.ticks-1))/DODGE.ticks;
  const actor={...a,facingX:dx,facingY:dy,attackTicks:0,swingHits:[],guarding:false,guardTicks:0};
  move(actor,dx*step,dy*step,blocks);
  const party=s.party.slice();
  party[i]=actor;
  next.party=party;
  next.swing=null;
  if(s.mode==='combat'){
    // The arena decrements protection before resolving enemy attacks.
    actor.invulnTicks=Math.max(2,actor.invulnTicks);
    actor.evading=true;
    next.arena={...s.arena,party};
  }
  const result=advance(next,{});
  const moved=result.state.party[i];
  if(moved.evading)delete moved.evading;
  if(start)result.events.unshift({type:'dodge-start',actorId:a.id,x:a.x,y:a.y,dx,dy,cooldown:timers[i].total});
  return result;
}
