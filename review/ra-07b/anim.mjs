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

export function strikeStyle(member={}){
 const species=member.species||'cat';
 if(species==='pigeon'||species==='bird')return {species,weight:0.72,yaw:22,smear:2,hold:1,reach:0.82,name:'peck'};
 if(species==='otter')return {species,weight:1.18,yaw:14,smear:3,hold:2,reach:1.12,name:'lunge'};
 if(member.id==='kaya'||(member.speed||0)>=15)return {species:'cat',weight:0.86,yaw:20,smear:2,hold:1,reach:0.9,name:'quick'};
 return {species:'cat',weight:1.1,yaw:16,smear:3,hold:2,reach:1.08,name:'heavy'};
}

export function swingPose(swing,tick,swatDur,reduced=false,style=1,pounceDur=swatDur){
 if(!swing)return null;
 const age=tick-swing.start;
 if(age<0||age>18)return null;
 const weight=typeof style==='number'?style:(style.weight||1);
 const hold=typeof style==='number'?2:(style.hold||2);
 const reachMul=typeof style==='number'?1:(style.reach||1);
 const smear=typeof style==='number'?2:(style.smear||2);
 // Anticipation on the start tick, strongest pose on the engine hit tick,
 // then a visual-only hold and follow-through. A miss overshoots and drops the spark.
 // The Swat clip peaks near 0.48 of its length, where the cat rears and the
 // paw comes up. Early Swat frames stay close to a stand, so the wind-up
 // also crouches and pulls back on the canvas. A miss uses the Pounce
 // stretch so the empty swing does not reuse the reared hit silhouette.
 let phase='anticipate',t=0.02,clip='Swat';
 if(swing.hit){
  const since=tick-(swing.hitTick??swing.start);
  if(since<=0){phase='hit';t=0.48}
  else if(since<hold){phase='hitstop';t=0.48}
  else if(since<hold+4){phase='follow';t=0.54+(since-hold)*0.025}
  else {phase='recover';t=0.90}
 }else if(swing.miss){
  const since=tick-(swing.missTick??swing.start);
  phase=since<6?'whiff':'recover';
  clip=since<6?'Pounce':'Swat';
  t=since<6?0.52:0.88;
 }else if(age<=0){
  phase='anticipate';t=0.02;
 }else if(age<=smear){
  phase='smear';t=clamp(0.30+age*(0.05/weight),0.30,0.42);
 }else{
  phase='swing';t=clamp(0.40+age*(0.03/weight),0.40,0.46);
 }
 if(reduced)t=clamp(t,0.28,0.72);
 const reach=phase==='hit'?28:phase==='hitstop'?10:phase==='follow'?16:phase==='smear'?14:phase==='swing'?18:phase==='whiff'?44:phase==='anticipate'?-34:1;
 const recoil=phase==='hitstop'?-10:phase==='follow'?-6:0;
 const dur=clip==='Pounce'?pounceDur:swatDur;
 return {clip,time:dur*t,phase,spark:!!swing.hit&&tick-(swing.hitTick??tick)<6,
  whiff:!!swing.miss,reach:(reach+recoil)*weight*reachMul,
  squash:phase==='anticipate'?0.66:phase==='hit'?1.24:phase==='hitstop'?1.12:phase==='whiff'?1.18:phase==='smear'?0.86:phase==='follow'?1.06:1,
  smear:phase==='smear'||phase==='swing',
  arc:phase==='smear'||phase==='swing'||phase==='hit'||phase==='hitstop'||phase==='follow'||phase==='whiff'};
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

// Exploration travel does not write facing. The renderer keeps the last
// step so a walker turns with the path instead of sliding north.
export function lookFromStep(prev,next,fallback={x:0,y:-1}){
 if(!prev||!next)return fallback;
 const dx=next.x-prev.x,dy=next.y-prev.y;
 const mag=Math.hypot(dx,dy);
 if(mag<0.18)return fallback;
 return {x:dx/mag,y:dy/mag};
}

// Straight front and back views hide the Swat paw and collapse the cat into
// a narrow column. A rear three-quarter also hides the raised paw, so north
// strikes stay closer to a side view where the hit silhouette reads.
export function strikeYaw(face,fy,fallback=-30){
 const dir=Math.hypot(face,fy);
 if(dir<0.001)return fallback;
 const nx=face/dir,ny=fy/dir;
 if(Math.abs(nx)<0.42){
  const side=nx<0?-1:1;
  return ny<0?side*-96:side*-58;
 }
 return -Math.atan2(nx,ny)*180/Math.PI;
}
