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
 if(age<0||age>=22)return null;
 const ease=v=>{v=clamp(v,0,1);return v*v*(3-2*v)};
 const load=ease(age/5),drive=ease((age-4)/3);
 const impact=swing.hitTick??7+swing.start;
 const since=tick-impact;
 const settle=ease((age-(swing.hit?10:12))/(swing.hit?12:10));
 const extension=drive*(1-settle),compression=load*(1-drive);
 const recoil=swing.hit?Math.sin(Math.PI*clamp(since/7,0,1)):0;
 const t=.23*load+.25*drive+.11*ease((age-9)/5)+.41*ease((age-13)/9);
 const phase=age<5?'anticipate':age<7?'smear':age>=14?'recover':swing.hit?(since<3?'hit':'follow'):swing.miss?'whiff':'swing';
 const strength=reduced?.28:1;
 return {clip:'Swat',time:swatDur*t,phase,
   reach:strength*(-3*compression+extension*(8+3*ease((age-8)/4)*(swing.miss?1:0))-3*recoil),
   squash:1+strength*(-.09*compression+.04*extension-.05*recoil),
   lean:strength*(-.06*compression+.09*extension),
   spark:swing.hit&&since>=0&&since<5,whiff:swing.miss&&age<15,
   smear:age===6&&!reduced,arc:age>=5&&age<=12};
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

// Turn toward the actual target with a small three-quarter bias.
export function strikeYaw(face,fy,fallback=-30){
 if(Math.hypot(face,fy)<.001)return fallback;
 const yaw=-Math.atan2(face,fy)*180/Math.PI;
 return yaw+22*fy*(face<-.15?1:-1);
}
