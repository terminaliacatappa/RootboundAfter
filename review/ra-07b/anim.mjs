// Visual-only animation. Engine events and actor state drive every pose.
// Nothing here delays input, changes hit timing or invents damage.

const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));

export function createAnim(){
 return {swings:new Map(),hurts:new Map(),guards:new Map(),plants:new Map(),impacts:[]};
}

export function applyEvents(anim,events,tick){
 for(const e of events||[]){
  if(e.type==='attack-start'){
   anim.swings.set(e.actorId,{
    actorId:e.actorId,start:e.tick??tick,facingX:e.facingX,facingY:e.facingY,
    hit:false,miss:false,hitTick:null,missTick:null
   });
  }else if(e.type==='attack-hit'){
   const swing=anim.swings.get(e.actorId);
   if(swing&&!swing.hit){swing.hit=true;swing.hitTick=e.tick??tick}
   anim.impacts.push({kind:'hit',tick:e.tick??tick,x:e.x,y:e.y,actorId:e.actorId,targetId:e.targetId});
  }else if(e.type==='attack-miss'){
   const swing=anim.swings.get(e.actorId);
   if(swing&&!swing.hit){swing.miss=true;swing.missTick=e.tick??tick}
  }else if(e.type==='damage'){
   anim.hurts.set(e.targetId,{tick:e.tick??tick,amount:e.amount,x:e.x,y:e.y});
   const swing=[...anim.swings.values()].find(s=>!s.hit&&!s.miss);
   if(swing&&e.targetId!==swing.actorId){
    swing.hit=true;swing.hitTick=e.tick??tick;
    anim.impacts.push({kind:'hit',tick:e.tick??tick,x:e.x,y:e.y,actorId:swing.actorId,targetId:e.targetId});
   }
  }else if(e.type==='guard-start'){
   anim.guards.set(e.actorId,{tick:e.tick??tick,until:(e.tick??tick)+(e.durationTicks||30)});
  }else if(e.type==='guard-end'){
   anim.guards.delete(e.actorId);
  }else if(e.type==='telegraph-start'){
   anim.plants.set(e.actorId,{tick:e.tick??tick,shape:e.shape,name:e.attackName,total:e.totalTicks||e.remainingTicks||36});
  }else if(e.type==='telegraph-end'){
   anim.plants.delete(e.actorId);
  }else if(e.type==='alert'||e.type==='ambush'){
   anim.plants.set(e.actorId,{tick:e.tick??tick,shape:e.type,name:e.reason||e.type,total:18,alert:1});
  }
 }
 anim.impacts=anim.impacts.filter(i=>tick-i.tick<10);
 return anim;
}

export function swingPose(swing,tick,swatDur,reduced=false){
 if(!swing)return null;
 const age=tick-swing.start;
 if(age>18)return null;
 // Anticipation on the start tick, strongest pose on the engine hit tick,
 // then follow-through. A miss keeps the follow-through and drops the spark.
 let phase='anticipate',t=0.18;
 if(swing.hit){
  const since=tick-(swing.hitTick??swing.start);
  if(since<=0){phase='hit';t=0.62}
  else if(since<5){phase='follow';t=0.62+since*0.06}
  else {phase='recover';t=0.92}
 }else if(swing.miss){
  const since=tick-(swing.missTick??swing.start);
  phase=since<4?'whiff':'recover';
  t=since<4?0.78:0.94;
 }else if(age<=0){
  phase='anticipate';t=0.22;
 }else{
  phase='swing';t=clamp(0.22+age*0.12,0.22,0.58);
 }
 if(reduced)t=clamp(t,0.3,0.7);
 return {clip:'Swat',time:swatDur*t,phase,spark:!!swing.hit&&tick-(swing.hitTick??tick)<6,whiff:!!swing.miss};
}

export function plantWarning(kind,telegraph,reduced=false){
 if(!telegraph)return {kind,warn:0,lean:0,spread:0,swell:0};
 const warn=1-telegraph.remainingTicks/Math.max(1,telegraph.totalTicks);
 const amp=reduced?0.45:1;
 if(kind==='mimosa')return {kind,warn,lean:0,spread:-0.35*warn*amp,swell:0.15*warn};
 if(kind==='pandan')return {kind,warn,lean:0.2*warn*amp,spread:0.55*warn*amp,swell:0};
 if(kind==='pitcher')return {kind,warn,lean:0.4*warn*amp,spread:0.1*warn,swell:0.45*warn*amp};
 if(kind==='fern')return {kind,warn,lean:0.1*warn,spread:0.7*warn*amp,swell:0.2*warn};
 return {kind,warn,lean:0.15*warn,spread:0.2*warn,swell:0.1*warn};
}

export function hurtFlash(hurt,tick,reduced=false){
 if(!hurt||reduced)return 0;
 const age=tick-hurt.tick;
 return age>=0&&age<5?1:0;
}

export function guardPose(actor){
 return !!(actor?.guarding);
}

export function motionSpeed(dx,dy){
 return Math.min(1,Math.hypot(dx,dy));
}
