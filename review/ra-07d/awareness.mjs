import {stepDodge,cooldownTicks} from './dodge.mjs';
import {freeStrike,WINDUP} from './strike.mjs';
// Opt-in exploration rules. Distances in trail pixels, timers in 60 Hz ticks.
import {createTrail,travel,engage,stepTrail} from '../ra-07c/encounters.mjs';
import {PROVISIONAL_TUNING as tuning} from '../ra-05a/tuning.mjs';

const senses={
  // close contact, clear sight, running vibration, ticks to react
  mimosa:[30,68,128,22],
  pandan:[34,94,82,32],
  pitcher:[32,84,96,28],
  fern:[28,104,72,38]
};
const leader=s=>s.party.find(a=>a.id===s.playerId);

// Segment against a closed, axis-aligned rectangle. Sliding around a corner
// is legal for walkers but cannot establish a straight line of sight.
export function clearLine(a,b,blocks){
  return !blocks.some(([x,y,w,h])=>{
    let low=0,high=1;
    for(const [origin,delta,min,max] of [
      [a.x,b.x-a.x,x-w,x+w],[a.y,b.y-a.y,y-h,y+h]
    ]){
      if(!delta){if(origin<min||origin>max)return false;continue}
      const t=(min-origin)/delta,u=(max-origin)/delta;
      low=Math.max(low,Math.min(t,u));
      high=Math.min(high,Math.max(t,u));
      if(low>high)return false;
    }
    return true;
  });
}

export function createScout(config){
  const state={...createTrail(config),awareness:[],opener:null};
  if(config.dodgeReductions){
    state.dodgeReductions=state.party.map(a=>{
      const value=config.dodgeReductions[a.id]??0;
      cooldownTicks(value);
      return value;
    });
  }
  return state;
}

function sense(s,next,blocks){
  const p=leader(next),old=leader(s);
  const running=!!s.dodge||Math.hypot(p.x-old.x,p.y-old.y)>2.001;
  const cues=[];
  for(const group of s.groups){
    if(group.cleared)continue;
    for(const e of group.enemies){
      if(e.hp===0)continue;
      const [touch,sight,sound,delay]=senses[e.kind];
      const d=Math.hypot(e.x-p.x,e.y-p.y);
      const line=d<=Math.max(sight,60)&&clearLine(p,e,blocks);
      const reason=line&&d<=touch?'contact':
        running&&d<=sound?'vibration':line&&d<=sight?'sight':null;
      const prev=s.awareness.find(c=>c.id===e.id)?.ticks??0;
      const ticks=reason==='contact'?delay:reason?Math.min(delay,prev+1):Math.max(0,prev-2);
      const inReach=line&&d<=p.radius+tuning.enemyRadius+tuning.meleeReach;
      if(ticks||inReach)cues.push({id:e.id,group:group.id,reason,ticks,delay,
        distance:d,alert:ticks/delay,inReach});
    }
  }
  return cues.sort((a,b)=>a.distance-b.distance);
}

export function stepScout(s,input={},blocks=[],resolve){
  return stepDodge(s,input,blocks,(state,controls)=>advanceScout(state,controls,blocks,resolve));
}

function advanceScout(s,input,blocks,resolve){
  if(s.mode!=='explore'){
    if(s.mode==='defeat')return {state:s,events:[]};
    const r=stepTrail(s,input,blocks,resolve);
    if(r.state.mode!=='combat')r.state={...r.state,opener:null,awareness:[]};
    return r;
  }
  const next=travel(s,input,blocks);
  next.awareness=sense(s,next,blocks);
  const detected=next.awareness.find(c=>c.alert>=1);
  const pressed=input.attackPressed===true||input.attackHeld===true;
  const {swing,events:freeEvents}=freeStrike(s.swing,leader(next),pressed);
  const opening=swing?.age===0;
  const carrying=swing&&swing.age>0;
  const canConnect=opening||(carrying&&swing.age<WINDUP+tuning.attackActiveTicks);
  const target=detected??(canConnect&&next.awareness.find(c=>c.inReach));
  if(!target)return {state:{...next,swing},events:freeEvents};
  // A fresh attack starts in the arena. A swing already in progress enters
  // with the previous frame's counters and advances exactly once below.
  next.swing=carrying?s.swing:null;

  const group=s.groups.find(g=>g.id===target.group);
  const {state,events}=engage(next,group);
  state.opener=detected?'alert':'ambush';
  state.awareness=[];
  for(const e of state.arena.enemies){
    if(!e.defeated)e.aiTicks=detected?Math.max(1,e.aiTicks-12):e.aiTicks+18;
  }
  events.push({type:state.opener,actorId:target.id,reason:target.reason});
  if(opening||carrying){
    // Consume the tap once, without moving twice or granting free damage.
    const p=leader(state),e=state.arena.enemies.find(a=>a.id===target.id);
    const r=stepTrail(state,opening?{attackPressed:true,aimX:e.x-p.x,aimY:e.y-p.y}:{},blocks,resolve);
    return {state:{...r.state,opener:r.state.mode==='combat'?state.opener:null},events:events.concat(r.events)};
  }
  return {state,events};
}
