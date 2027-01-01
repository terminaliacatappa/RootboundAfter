import {road,trails,sites,nearby,clamp,follow,view} from './world.mjs';
import {landscape} from './landscape.mjs';
import {createMotion} from '../ra-04l/park.mjs';
import {createScout,stepScout} from '../ra-07d/awareness.mjs';
import {accumulateTicks,setCompanionTactic,TICK_DT} from '../ra-05e/arena.mjs';
import {available,skillName} from '../ra-05g/skills.mjs';
import {demoParty} from '../ra-05e/fixtures.mjs';
import {warning,burst} from '../ra-05d/attacks.mjs';
import {createAnim,applyEvents,swingPose,plantWarning,hurtFlash,guardPose,strikeStyle} from './anim.mjs';
import {createControls} from './controls.mjs';

const $=id=>document.getElementById(id);
const screen=$('world'),g=screen.getContext('2d'),panel=$('sheet'),editor=$('editor');
const visited=new Set();
const stick=$('stick');
const controls=createControls();
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const frozen=()=>new URLSearchParams(location.search).has('freeze');
let last=0,time=0,ready=false,fraction=0;
let state=null,blocks=[],items=[],base=null,bannerUntil=0,actors=null;
const cam={x:0,y:0};
const party=demoParty();
const anim=createAnim();
let lastTick=0;

function leader(){return state.party.find(a=>a.id===state.playerId)||state.party[0]}
function reset(){controls.reset();stick.hidden=true}
function inReach(){return state.mode==='explore'&&(state.awareness||[]).some(c=>c.inReach)}
function resize(){
 const {width,height}=view(screen.clientWidth,screen.clientHeight);
 screen.width=width;screen.height=height;g.imageSmoothingEnabled=false;
 if(state)follow(cam,leader(),width,height,1);
}
function toast(text,ms=1600){
 $('banner').hidden=false;$('banner').textContent=text;bannerUntil=time+ms/1000;
}
function show(map){
 const p=leader(),i=nearby(p);
 if(!ready||panel.open||editor.open||(!map&&(state.mode!=='explore'||i<0||inReach())))return;
 reset();
 if(!map)visited.add(i);
 $('title').textContent=map?'Mount Serapong':sites[i][2];
 $('chart').hidden=!map;
 $('note').textContent=map?visited.size+' / '+sites.length+' landmarks inspected. Follow the road north to the harbour.':sites[i][3];
 if(map){
  const c=$('chart').getContext('2d');
  c.fillStyle='#123730';c.fillRect(0,0,264,452);
  c.fillStyle='#296962';c.fillRect(0,0,264,44);
  for(let j=0;j<27;j++){c.fillStyle='#49877b';c.fillRect(j*41%250,5+j*11%36,10,1)}
  function path(points,color,width){
   c.strokeStyle=color;c.lineWidth=width;c.beginPath();
   for(const [x,y] of points)c.lineTo(x/5,y/5);
   c.stroke();
  }
  for(const t of trails)path(t,'#74945e',4);
  path(road,'#c4a471',8);
  c.font='13px "Grove Pixel",monospace';c.textAlign='center';
  sites.forEach(([x,y,name],j)=>{
   c.fillStyle=visited.has(j)?'#cdee83':'#ffe8ae';c.fillRect(x/5-5,y/5-5,10,10);
   c.fillStyle='#fff1cf';c.lineWidth=4;c.strokeStyle='#10332e';
   const tx=clamp(x/5,64,200);
   c.strokeText(name,tx,y/5-12);c.fillText(name,tx,y/5-12);
  });
  for(const group of state.groups){
   if(group.cleared)continue;
   for(const e of group.enemies){
    if(e.hp===0)continue;
    c.fillStyle='#e36a4a';c.fillRect(e.x/5-3,e.y/5-3,6,6);
   }
  }
  c.fillStyle='#f47d36';c.strokeStyle='#fff2bd';c.lineWidth=2;c.beginPath();c.arc(p.x/5,p.y/5,6,0,7);c.fill();c.stroke();
 }
 panel.showModal();
}
function paintParty(){
 const key=state.party.map(a=>[a.id,a.hp,a.focus,a.id===state.playerId].join('/')).join('|');
 if(paintParty.key===key)return;
 paintParty.key=key;
 $('party').replaceChildren(...state.party.map(member=>{
  const card=document.createElement('button');
  card.className='member';
  card.disabled=!member.hp;
  card.setAttribute('aria-pressed',String(member.id===state.playerId));
  card.setAttribute('aria-label',member.name+', '+member.hp+' health, '+(member.focus??0)+' Focus');
  card.innerHTML='<span></span><small></small><b><i></i></b>';
  card.children[0].textContent=member.name;
  card.children[1].textContent=(member.hp||'Out')+' · '+(member.focus??0);
  card.querySelector('i').style.width=Math.max(0,100*member.hp/member.maxHp)+'%';
  card.onclick=()=>{if(state.mode==='combat'&&member.hp)controls.queueSwitch(member.id)};
  return card;
 }));
}
function openTactics(){
 if(state.mode!=='combat')return;
 reset();
 $('roles').replaceChildren();
 for(const a of state.party){
  const row=document.createElement('label');
  row.textContent=a.name;
  const menu=document.createElement('select');
  for(const id of ['balanced','aggressive','defensive','support'])menu.add(new Option(id[0].toUpperCase()+id.slice(1),id));
  menu.value=state.arena?.partyAi?.[a.id]?.preset||state.tactics?.[a.id]||'balanced';
  const apply=()=>{
   if(state.mode==='combat'&&state.arena){
    const arena=setCompanionTactic(state.arena,a.id,menu.value);
    state={...state,arena,party:arena.party,tactics:{...state.tactics,[a.id]:menu.value}};
   }
  };
  menu.onchange=apply;
  menu.oninput=apply;
  row.append(menu);$('roles').append(row);
 }
 editor.showModal();
}
$('map').onclick=()=>show(true);
$('inspect').onclick=()=>{
 if(state.mode==='combat'||inReach()){controls.pressAttack();controls.releaseAttack();return}
 show(false);
};
$('inspect').onpointerdown=e=>{
 if(state?.mode==='combat'||inReach()){controls.pressAttack();e.preventDefault()}
};
$('inspect').onpointerup=$('inspect').onpointercancel=()=>controls.releaseAttack();
$('close').onclick=()=>panel.close();
$('guard').onclick=()=>{if(state.mode==='combat')controls.pressGuard()};
$('skill').onclick=()=>{if(state.mode==='combat')controls.pressSkill()};
$('tactics').onclick=openTactics;
$('done').onclick=()=>editor.close();
screen.onpointerdown=e=>{
 if(controls.pointer||e.button||panel.open||editor.open)return;
 controls.setPointer(e);screen.setPointerCapture(e.pointerId);stick.hidden=false;
 stick.style.left=e.clientX+'px';stick.style.top=e.clientY+'px';
 stick.firstElementChild.style.transform='none';
 controls._origin={x:e.clientX,y:e.clientY};
};
screen.onpointermove=e=>{
 if(controls.pointer?.pointerId!==e.pointerId)return;
 const origin=controls._origin||{x:e.clientX,y:e.clientY};
 const dx=e.clientX-origin.x,dy=e.clientY-origin.y,d=Math.hypot(dx,dy);
 const s=clamp((d-3)/38,0,1)/(d||1);
 controls.setStick(dx*s,dy*s);
 stick.firstElementChild.style.transform='translate('+dx*s*28+'px,'+dy*s*28+'px)';
};
screen.onpointerup=screen.onpointercancel=screen.onlostpointercapture=e=>{
 if(controls.pointer?.pointerId===e.pointerId){controls.setPointer(null);stick.hidden=true}
};
window.onkeydown=e=>{
 if(panel.open||editor.open)return;
 if(!e.repeat&&e.code==='KeyM')show(true);
 if(!e.repeat&&e.code==='KeyE'){
  if(state.mode==='combat')controls.pressSkill();
  else show(false);
 }
 if(!e.repeat&&e.code==='Space'){e.preventDefault();controls.pressAttack()}
 if(!e.repeat&&e.code==='KeyG')controls.pressGuard();
 if(e.code.startsWith('Arrow'))e.preventDefault();
 controls.keyDown(e.code);
};
window.onkeyup=e=>controls.keyUp(e.code);
window.onblur=reset;
document.onvisibilitychange=()=>{if(document.hidden)reset()};
window.onresize=resize;

function readMove(sample){
 const down=(a,b)=>Number(sample.keys.has(a)||sample.keys.has(b));
 let dx=sample.pointer?sample.u:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
 let dy=sample.pointer?sample.v:down('KeyS','ArrowDown')-down('KeyW','ArrowUp');
 const len=Math.hypot(dx,dy);
 if(!sample.pointer&&len){
  const mag=down('ShiftLeft','ShiftRight')?1:.68;
  dx=dx/len*mag;dy=dy/len*mag;
 }
 return {dx,dy,speed:Math.hypot(dx,dy)};
}
function tick(){
 const sample=controls.consume();
 const {dx,dy,speed}=readMove(sample);
 const input={moveX:dx,moveY:dy,attackPressed:sample.attackPressed,attackHeld:state.mode==='combat'&&(sample.attackHeld||sample.keys.has('Space')),guardPressed:sample.guardPressed,skillPressed:false};
 if(sample.switchToId)input.switchToId=sample.switchToId;
 if(sample.skillPressed&&state.mode==='combat'){
  const actor=leader();
  if(available(state.arena,{...actor,attackTicks:0,recoveryTicks:0}))input.skillPressed=true;
 }
 const prevMode=state.mode,prevPlayer=state.playerId;
 const result=stepScout(state,input,blocks);
 state=result.state;
 if(state.playerId!==prevPlayer||state.mode!==prevMode)reset();
 lastTick=state.arena?.tick??lastTick+1;
 applyEvents(anim,result.events,lastTick);
 for(const e of result.events){
  if(e.type==='engaged')toast(state.opener==='ambush'?'Ambush':'Encounter');
  if(e.type==='alert')toast('The plant has noticed you');
  if(e.type==='ambush')toast('Ambush');
  if(e.type==='cleared')toast('Cleared');
  if(e.type==='escaped')toast('Retreated, enemy wounds remain');
 }
 if(state.mode==='defeat')toast('The party is down',4000);
 actors.advance(state,speed,!!sample.pointer,result.events);
 paintParty();
 if(window.__ra07b){
  window.__ra07b.lastEvents=result.events;
  window.__ra07b.input=input;
 }
}
function makeActors(buffer){
 const map=new Map();
 for(const member of party){
  const sprite=document.createElement('canvas');sprite.width=sprite.height=120;
  const cat=Freddie(sprite,buffer);cat.update({...catDefault,...member.design});
  map.set(member.id,{cat,sprite,motion:createMotion(cat),yaw:-30,pose:null,prev:null,hitHold:0,lastHitTick:null});
 }
 return {
  advance(s,speed,touch){
   for(const a of s.party){
    if(!a.hp)continue;
    const r=map.get(a.id);if(!r)continue;
    const controlled=a.id===s.playerId;
    let mag=controlled?speed:0;
    if(!controlled){
     if(r.prev)mag=Math.min(1,Math.hypot(a.x-r.prev.x,a.y-r.prev.y)/3.6);
     r.prev={x:a.x,y:a.y};
    }
    const step=r.motion(TICK_DT,mag,controlled&&touch);
    r.pose=step.pose;
    r.pose.time*=1.4;r.pose.runTime*=1.4;
    if(reduced()){r.pose.lift*=.35;r.pose.hopWeight*=.4}
    const style=strikeStyle(a);
    if(style.name==='heavy'){r.pose.lift*=1.12;r.pose.hopWeight*=1.08}
    if(style.name==='quick'){r.pose.lift*=.9;r.pose.runTime*=1.08}
    if(style.name==='peck'){r.pose.lift*=1.18;r.pose.runTime*=1.16}
    if(style.name==='lunge'){r.pose.lift*=1.04;r.pose.hopWeight*=1.16}
    let swing=swingPose(anim.swings.get(a.id),lastTick,r.cat.clips.Swat?.dur||0.4,reduced(),style);
    const live=anim.swings.get(a.id);
    // Catch-up frames can skip the two hit-stop ticks. Hold the pose for two
    // paints so the impact still reads, without pausing ticks or input.
    if(live?.hit&&live.hitTick!==r.lastHitTick){
     r.lastHitTick=live.hitTick;
     r.hitHold=reduced()?0:2;
    }
    if(r.hitHold>0&&live?.hit){
     const first=r.hitHold===2;
     swing={
      ...(swing||{}),clip:'Swat',time:(r.cat.clips.Swat?.dur||0.4)*0.62,
      phase:first?'hit':'hitstop',spark:true,whiff:false,smear:true,arc:true,
      reach:((first?20:5)*style.weight*style.reach),
      squash:first?1.24:1.12
     };
    }
    if(swing){
     r.pose={...r.pose,clip:'Swat',time:swing.time,fromPose:r.cat.pose,blend:swing.phase==='anticipate'?.28:1,hopWeight:0,lift:0};
    }
    r.style=style;
    const face=a.facingX||0,fy=a.facingY||1;
    const target=-Math.atan2(face,fy)*180/Math.PI;
    r.yaw=(r.yaw+clamp(((target-r.yaw)%360+540)%360-180,-style.yaw,style.yaw))%360;
    r.cat.draw({...r.pose,yaw:r.yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
    r.lift=r.pose.lift||0;
    r.swing=swing;
   }
  },
  draw(ctx,s,x,y){
   for(const a of [...s.party].sort((p,q)=>p.y-q.y)){
    if(!a.hp)continue;
    const r=map.get(a.id);if(!r)continue;
    // RA-07C collapses the follow trail to the leader after a fight, so companions
    // can occupy the same point. Keep both silhouettes readable without moving them.
    const stacked=s.party.filter(b=>b.hp&&Math.hypot(b.x-a.x,b.y-a.y)<14);
    const fan=stacked.length>1?stacked.findIndex(b=>b.id===a.id)-(stacked.length-1)/2:0;
    const ox=Math.round(fan*32), oy=Math.round(Math.abs(fan)*12);
    const reach=r.swing?.reach||0;
    const face=a.facingX||0, fy=a.facingY||0;
    const px=Math.round(a.x)-x+ox+Math.round(face*reach),py=Math.round(a.y)-y+oy+Math.round(fy*reach)-(reduced()?0:Math.round((r.lift||0)*18));
    ctx.fillStyle=a.id===s.playerId?'#11251d99':'#11251d66';
    ctx.beginPath();ctx.ellipse(Math.round(a.x)-x+ox,Math.round(a.y)-y+oy,17,6,0,0,7);ctx.fill();
    const flash=hurtFlash(anim.hurts.get(a.id),lastTick,reduced());
    ctx.globalAlpha=flash?.7:1;
    if(r.swing?.smear&&!reduced()){
     const trail=r.style?.smear||3;
     for(let i=trail;i>=1;i--){
      ctx.globalAlpha=.22+i*.12;
      ctx.drawImage(r.sprite,px-49-Math.round(face*(8+i*9)),py-61-Math.round(fy*(8+i*9)),98,98);
     }
     ctx.globalAlpha=flash?.7:1;
    }
    const squash=r.swing?.squash||1;
    const sw=squash<1?118:squash>1?82:98;
    const side=Math.abs(face)>0.18?Math.sign(face):(fy>=0?1:-1);
    const lean=r.swing?.phase==='anticipate'?-side*.42:r.swing?.phase==='whiff'?side*.48:r.swing?.phase==='hit'||r.swing?.phase==='hitstop'?side*.2:r.swing?.phase==='follow'?side*.12:r.swing?.phase==='smear'?side*.16:0;
    ctx.save();
    ctx.translate(px,py-18);
    if(lean)ctx.rotate(lean);
    ctx.drawImage(r.sprite,-Math.round(sw/2),-43+(squash<1?10:squash>1?-6:0),sw,Math.round(98*squash));
    ctx.restore();
    ctx.globalAlpha=1;
    if(r.swing?.arc&&!reduced()){
     const reachPx=Math.round((r.swing.reach||12));
     const ax=px+Math.round(face*(10+Math.abs(reachPx)*0.4));
     const ay=py-22+Math.round(fy*(8+Math.abs(reachPx)*0.3));
     ctx.fillStyle=r.swing.whiff?'#f4e6b0':'#fff6c8';
     for(let i=0;i<7;i++){
      const t=i/6;
      const ox=Math.round((face*18-fy*10)*t+fy*(i-3)*2);
      const oy=Math.round((fy*14+face*8)*t-face*(i-3)*2);
      ctx.fillRect(ax+ox,ay+oy,r.swing.whiff?3:4,r.swing.whiff?2:3);
     }
    }
    if(guardPose(a)){
     ctx.strokeStyle='#ceffff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(px,py-11,26,0,7);ctx.stroke();
    }
    if(r.swing?.spark&&!reduced()){
     ctx.fillStyle='#fff8d0';
     for(let i=0;i<11;i++)ctx.fillRect(px-16+i*3+Math.round(face*10),py-38-(i%3)*3+Math.round(fy*8),3,3);
     ctx.fillStyle='#ffe08a';
     ctx.fillRect(px+Math.round(face*22)-4,py-26+Math.round(fy*12),8,8);
     ctx.fillRect(px+Math.round(face*30)-2,py-18+Math.round(fy*10),4,4);
    }
    if(r.swing?.whiff&&!reduced()){
     ctx.fillStyle='#f4e6b0';
     ctx.fillRect(px+Math.round(face*28)-8,py+2,16,6);
     ctx.fillRect(px+Math.round(face*38),py+7,10,4);
     ctx.fillRect(px+Math.round(face*20)-12,py+9,8,4);
     ctx.fillStyle='#d8c48acc';
     ctx.fillRect(px+Math.round(face*34),py+13,12,3);
     ctx.fillRect(px+Math.round(face*24)-4,py+15,7,2);
    }
    if(a.id===s.playerId){
     ctx.fillStyle='#ffdf68';ctx.beginPath();ctx.moveTo(px-7,py+14);ctx.lineTo(px+7,py+14);ctx.lineTo(px,py+22);ctx.fill();
    }
   }
  },
  afterPaint(){
   for(const r of map.values())if(r.hitHold>0)r.hitHold--;
  },
  snapshot(){
   const a=leader(),r=map.get(a.id);
   return r?{lift:r.pose?.lift||0,hop:r.pose?.hopWeight||0,clip:r.pose?.clip,swing:r.swing}:null;
  }
 };
}
function cueFor(id){return (state.awareness||[]).find(c=>c.id===id)}
function drawPlant(e,px,py,s){
 const cue=cueFor(e.id);
 const tel=e.telegraph|| (cue?{remainingTicks:Math.max(0,cue.delay-cue.ticks),totalTicks:cue.delay}:null);
 const warn=plantWarning(e.kind,tel,reduced());
 const alert=cue?.alert||warn.warn;
 const sway=reduced()?0:Math.sin(time*3+e.x)*alert*3;
 g.save();
 g.translate(px+sway,py+8);
 // Body warnings stay on the sprite: fold, draw-back, swell and curl.
 if(e.kind==='mimosa'){
  g.scale(1-warn.warn*0.42,1+warn.warn*0.08);
 }else if(e.kind==='pandan'){
  g.rotate((warn.lean||0)*0.28);
  g.scale(1-(warn.warn||0)*0.18,1+warn.warn*0.16);
 }else if(e.kind==='pitcher'){
  g.rotate((warn.lean||0)*0.72);
  g.scale(1+(warn.swell||0)*0.58,1+(warn.swell||0)*0.22);
 }else if(e.kind==='fern'){
  g.scale(1-(warn.spread||0)*0.28,1+(warn.spread||0)*0.2);
 }else{
  g.rotate((warn.lean||0)*0.15);
  const scale=1+(warn.swell||0)*0.08;
  g.scale(scale*(1+(warn.spread||0)*0.08),scale);
 }
 const hurt=fxHurt(e.id);
 if(hurt&&!reduced())g.filter='brightness(1.7)';
 if(warn.warn>0.18)g.globalAlpha=Math.max(0.28,1-warn.warn*0.72);
 drawUnrooted(g,e.kind,0,0,e.kind==='pitcher'&&warn.warn>0.2?70:62,time+(alert*0.4),e.x>(leader().x)?-1:1);
 g.globalAlpha=1;
 drawPlantBody(e.kind,warn,alert);
 g.restore();
 if(cue&&cue.alert>0){
  g.fillStyle='#ffe7a0';
  g.fillRect(px-10,py-58,20*cue.alert,2);
 }
}
function blot(x,y,w,h,color){
 g.fillStyle=color;
 g.fillRect(Math.round(x),Math.round(y),Math.max(1,w),Math.max(1,h));
}
function stroke(x,y,u,v,color,w=2){
 const n=Math.max(1,Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))));
 g.fillStyle=color;
 for(let i=0;i<=n;i++)g.fillRect(Math.round(x+(u-x)*i/n),Math.round(y+(v-y)*i/n),w,w);
}
function drawPlantBody(kind,warn,alert){
 const w=Math.max(warn.warn,alert*0.55);
 if(w<=0.02)return;
 const amp=reduced()?0.45:1;
 const t=w*amp;
 g.save();
 if(kind==='mimosa'){
  // Closed crown replaces the open pink flowers; pale thorns bristle outward.
  const wide=22-t*8;
  blot(-wide,-52,wide*2,24,'#143422');
  blot(-wide+2,-50,wide*2-4,20,'#2f6e34');
  blot(-8,-48,16,8,'#4f9a3a');
  for(const side of [-1,1]){
   const open=10-t*6;
   for(let j=0;j<12;j++){
    blot(side*(4+j*open/12)-(side<0?6:0),-46+j,6,2,'#1a3f28');
    blot(side*(4+j*open/12)-(side<0?5:1),-46+j,4,1,'#6aaa48');
   }
  }
  if(t>0.18){
   for(const [cx,cy] of [[-18,-44],[16,-42],[-10,-54],[12,-52],[0,-56]]){
    blot(cx,cy,3,5,'#f0dc78');
    blot(cx+1,cy-2,2,3,'#fff4c0');
   }
  }
 }else if(kind==='pandan'){
  // Blades pull into a tight upright crown, then snap down on the last ticks.
  const snap=t>0.78;
  blot(-10,-36,20,10,'#1a3320');
  for(const i of [-4,-3,-2,-1,0,1,2,3,4]){
   const spread=snap?6+Math.abs(i)*4:28-t*20;
   const tipX=i*spread/4;
   const tipY=snap?-16:-64+t*6;
   stroke(i,-26,tipX,tipY,'#102818',5);
   stroke(i,-26,tipX,tipY,snap?'#f0dc78':'#d8ea88',3);
   blot(tipX-2,tipY-(snap?1:3),5,5,snap?'#fff3b0':'#eef6b0');
  }
 }else if(kind==='pitcher'){
  // One leading pod swells and tilts; neck, belly and rim stay distinct.
  const swell=16+t*22;
  const tilt=6+t*18;
  const top=-58-t*8;
  const tall=40+t*10;
  const lid=14+t*10;
  blot(-20,-46,42,36,'#2a1814');
  blot(tilt-lid/2-2,top-6,lid+4,6,'#2a1018');
  blot(tilt-lid/2,top-5,lid,5,'#f3cf78');
  blot(tilt-lid/2+2,top-4,Math.max(5,lid-4),3,'#2a1018');
  blot(tilt-6,top-11,12,6,'#d07068');
  for(let j=0;j<10;j++){
   blot(tilt-7,top+j,14,1,'#2a1018');
   blot(tilt-6,top+j,12,1,'#d07068');
  }
  for(let j=10;j<tall;j++){
   const u=(j-10)/Math.max(1,tall-10);
   const belly=12+swell*Math.sin(u*Math.PI);
   const x=tilt-belly/2+t*4;
   blot(x-1,top+j,belly+2,1,'#2a1018');
   blot(x,top+j,Math.max(5,belly),1,u<0.22?'#d07068':'#9a4450');
  }
  blot(tilt+3,top+16,4,Math.max(10,tall-22),'#f79555');
  blot(tilt-2,top+tall-4,8,4,'#6a3030');
 }else if(kind==='fern'){
  // Fronds curl into a tight nest; pale tips mark the warning.
  blot(-14,-34,28,16,'#1a3320');
  for(const i of [-4,-3,-2,-1,0,1,2,3,4]){
   const spread=26-t*16;
   const midX=i*spread/4;
   const midY=-14-t*4;
   const tipX=i*(spread/4)*(1-t*0.95);
   const tipY=-28-t*22+Math.abs(i);
   stroke(i,-12,midX,midY,'#102818',5);
   stroke(midX,midY,tipX,tipY,'#102818',5);
   stroke(i,-12,midX,midY,i%2?'#4f8d3c':'#d0e878',3);
   stroke(midX,midY,tipX,tipY,'#e8f0a0',3);
   blot(tipX-2,tipY-2,5,5,'#f0dc78');
  }
 }
 g.restore();
}
function fxHurt(id){
 const h=anim.hurts.get(id);
 return h&&lastTick-h.tick<6;
}
function drawFoes(s,x,y,w,h){
 const foes=[];
 if(s.mode==='combat'&&s.arena){
  for(const e of s.arena.enemies)if(e.hp>0)foes.push(e);
 }else{
  for(const group of s.groups){
   if(group.cleared||group.id===s.active)continue;
   for(const e of group.enemies)if(e.hp!==0)foes.push(e);
  }
 }
 if(s.mode==='combat'&&s.arena){
  for(const e of s.arena.enemies)if(e.hp>0&&e.telegraph){
   g.save();g.translate(-x,-y);warning(g,e.telegraph);g.restore();
  }
 }
 for(const e of foes){
  const px=Math.round(e.x)-x,py=Math.round(e.y)-y;
  if(px<-40||py<-40||px>w+40||py>h+40)continue;
  drawPlant(e,px,py,s);
  if(e.maxHp){
   g.fillStyle='#1b2421';g.fillRect(px-19,py-52,38,6);
   g.fillStyle='#ff826b';g.fillRect(px-18,py-51,36*e.hp/e.maxHp,4);
  }
 }
 if(s.mode==='combat'&&s.arena){
  for(const p of s.arena.projectiles){
   const px=Math.round(p.x)-x,py=Math.round(p.y)-y;
   g.fillStyle='#bf2454';g.beginPath();g.arc(px,py,p.radius||5,0,7);g.fill();
  }
  if(!reduced()){
   for(const hit of anim.impacts){
    if(hit.kind!=='hit')continue;
    burst(g,{type:'damage',x:hit.x-x,y:hit.y-y,amount:1,targetId:hit.targetId},lastTick-hit.tick);
   }
  }
 }
}
function paint(){
 const p=leader();
 const w=screen.width,h=screen.height;
 follow(cam,p,w,h,frozen()?1:TICK_DT);
 const x=Math.round(cam.x),y=Math.round(cam.y);
 g.drawImage(base,x,y,w,h,0,0,w,h);
 drawFoes(state,x,y,w,h);
 const drawables=[
  ...items.map(item=>({y:item.y,item})),
  ...state.party.filter(a=>a.hp).map(a=>({y:a.y,hero:true}))
 ].sort((a,b)=>a.y-b.y);
 let heroDrawn=false,occluded=false;
 for(const row of drawables){
  if(row.hero){
   if(!heroDrawn){actors.draw(g,state,x,y);heroDrawn=true}
   continue;
  }
  const item=row.item,{tile,foot}=item,left=item.x-x-tile.width/2,top=item.y-y-foot;
  if(left>w||left+tile.width<0||top>h||top+tile.height<0)continue;
  const cover=heroDrawn&&p.y>item.y-foot-10&&Math.abs(item.x-p.x)<tile.width*.47;
  if(cover){g.globalAlpha=.28;occluded=true}
  g.drawImage(tile,left,top);g.globalAlpha=1;
 }
 if(!heroDrawn)actors.draw(g,state,x,y);
 if(occluded){
  g.globalAlpha=.92;
  actors.draw(g,state,x,y);
  g.globalAlpha=1;
 }
  if(!reduced()&&!frozen()){
  for(let j=0;j<30;j++){
   const phase=time*(.18+j%5*.04)+j*27;
   const a=Math.round((j*173+time*10+14*Math.sin(phase*2)-x*.6+2000)%(w+30))-15;
   const b=Math.round((j*43+time*13-y*.65+2400)%(h+20))-10;
   g.fillStyle=j%3?'#fff3a878':'#ffe175be';g.fillRect(a,b,1+Math.round(Math.abs(Math.cos(phase))*2),1);
  }
  for(let j=0;j<10;j++){
   const drift=time*(8+j)+j*90;
   const a=Math.round((drift-x*.35+1800)%(w+40))-20;
   const b=Math.round((j*71+time*11+Math.sin(time+j)*8-y*.2+2200)%(h+24))-12;
   g.fillStyle=j%2?'#c46a2acc':'#d8a84acc';
   g.fillRect(a,b,3,2);g.fillRect(a+2,b+1,2,1);
  }
 }
 const i=nearby(p);
 const combat=state.mode==='combat';
 const ambush=inReach();
 $('combat').hidden=!combat;
 $('inspect').hidden=combat||ambush?false:i<0;
 $('inspect').textContent=combat||ambush?'Attack':'Inspect';
 if(combat){
  const actor=leader();
  $('skill').disabled=!available(state.arena,{...actor,attackTicks:0,recoveryTicks:0});
  $('skill').textContent=skillName(actor)||'Skill';
 }
 $('hint').hidden=time>5||i>=0||!!controls.pointer||combat||ambush;
 const name=combat?'Encounter':ambush?'In reach':i>=0?sites[i][2]:p.y<460?'Harbour ridge':p.x<440?'Barracks trail':p.x>890?'Eastern track':'The old footpath';
 if($('place').textContent!==name)$('place').textContent=name;
 if(time>bannerUntil)$('banner').hidden=true;
 if(window.__ra07b){
  window.__ra07b.state=state;window.__ra07b.p=p;window.__ra07b.cam=cam;
  window.__ra07b.mode=state.mode;window.__ra07b.nearby=()=>nearby(p);
  window.__ra07b.anim=actors.snapshot();window.__ra07b.awareness=state.awareness;
  window.__ra07b.canvas=screen;
 }
}
async function boot(){
 const res=await fetch('../../freddie.glb');
 if(!res.ok)throw Error('model unavailable');
 const buffer=await res.arrayBuffer();
 actors=makeActors(buffer);
 ({base,items,blocks}=landscape());
 state=createScout({party,startingFocus:1,seed:'ra-07b',tactics:{hero:'balanced',kaya:'balanced'}});
 ready=true;resize();reset();paintParty();
 $('hint').textContent='Drag to walk · Pull farther to run';
 if(new URLSearchParams(location.search).has('debug')){
  window.__ra07b={state,blocks,sites,cam,mode:state.mode,p:leader(),nearby:()=>nearby(leader()),anim:null,awareness:[]};
 }
 function frame(now){
  requestAnimationFrame(frame);
  if(!ready||panel.open||editor.open||document.hidden){
   last=now;
   if(ready&&window.__ra07b){window.__ra07b.state=state;window.__ra07b.mode=state.mode}
   return;
  }
  const elapsed=Math.max(0,Math.min(.1,(now-last)/1000));
  last=now;time+=elapsed;
  performance.mark('ra07b-frame-start');
  const cpu0=performance.now();
  let ticks=0;
  if(state.mode!=='defeat'&&!frozen()){
   const stepped=accumulateTicks(fraction,elapsed);
   fraction=stepped.accumulator;
   ticks=stepped.ticks;
   for(let n=0;n<stepped.ticks;n++)tick();
  }
  performance.mark('ra07b-sim-end');
  const sim=performance.now()-cpu0;
  paint();
  actors.afterPaint();
  performance.mark('ra07b-frame-end');
  performance.measure('ra07b-frame','ra07b-frame-start','ra07b-frame-end');
  const marked=performance.getEntriesByName('ra07b-frame').at(-1)?.duration??(performance.now()-cpu0);
  const cpu=marked;
  if(window.__ra07b){
   window.__ra07b.lastCost={cpu,sim,paint:cpu-sim,ticks};
  }
  performance.clearMarks('ra07b-frame-start');
  performance.clearMarks('ra07b-sim-end');
  performance.clearMarks('ra07b-frame-end');
  performance.clearMeasures('ra07b-frame');
  if(window.__ra07b){
   const bag=window.__ra07b.cpu||(window.__ra07b.cpu=[]);
   bag.push(cpu);if(bag.length>180)bag.shift();
  }
 }
 requestAnimationFrame(frame);
}
boot().catch(e=>{console.error(e);$('hint').textContent='Trail unavailable · Tap to retry';$('hint').style.pointerEvents='auto';$('hint').onclick=()=>location.reload()});
