import {dodgeStatus,DODGE} from '../ra-07d/dodge.mjs';
import {clearings,road,roadX,trails,sites,nearby,clamp,follow,view} from './world.mjs';
import {landscape} from './landscape.mjs';
import {createMotion} from '../ra-04l/park.mjs';
import {createTerrain} from '../ra-07f/terrain.mjs';
import {stepWithSkills} from '../ra-05e/arena.mjs';
import {advanceSkills} from '../ra-05g/skills.mjs';
import {createScout,stepScout} from '../ra-07d/awareness.mjs';
import {accumulateTicks,setCompanionTactic,TICK_DT} from '../ra-05e/arena.mjs';
import {available,skillName} from '../ra-05g/skills.mjs';
import {demoParty} from '../ra-05e/fixtures.mjs';
import {warning,burst} from '../ra-05d/attacks.mjs';
import {createAnim,applyEvents,swingPose,plantWarning,hurtFlash,guardPose,strikeStyle,lookFromStep,strikeYaw} from './anim.mjs';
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
const plantBuf=document.createElement('canvas');
plantBuf.width=plantBuf.height=128;
const plantG=plantBuf.getContext('2d',{willReadFrequently:true});
const morphCache=new Map();
const warnHold=new Map();

function leader(){return state.party.find(a=>a.id===state.playerId)||state.party[0]}
function reset(){attacking=null;controls.reset();stick.hidden=true}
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
 if(!ready||panel.open||editor.open||(!map&&(state.mode!=='explore'||i<0)))return;
 reset();
 if(!map)visited.add(i);
 $('title').textContent=map?'Mount Serapong':sites[i][2];
 $('chart').hidden=!map;
 $('note').textContent=map?visited.size+' / '+sites.length+' landmarks inspected. Explore the courtyards or head north to the harbour.':sites[i][3];
 if(map){
  const c=$('chart').getContext('2d');
  c.fillStyle='#123730';c.fillRect(0,0,264,280);
  c.fillStyle='#296962';c.fillRect(0,0,264,44);
  for(let j=0;j<27;j++){c.fillStyle='#49877b';c.fillRect(j*41%250,5+j*11%36,10,1)}
  function path(points,color,width){
   c.strokeStyle=color;c.lineWidth=width;c.beginPath();
   for(const [x,y] of points)c.lineTo(x/5,y/5);
   c.stroke();
  }
  for(const t of trails)path(t,'#74945e',19);
  path(road.slice(1),'#c4a471',14);
  for(const {x,y,rx,ry} of clearings){c.fillStyle='#547445';c.beginPath();c.ellipse(x/5,y/5,rx/5,ry/5,0,0,7);c.fill()}
  c.font='11px "Grove Pixel",monospace';c.textAlign='center';
  sites.forEach(([x,y,name],j)=>{
   c.fillStyle=visited.has(j)?'#cdee83':'#ffe8ae';c.fillRect(x/5-5,y/5-5,10,10);
   c.fillStyle='#fff1cf';c.lineWidth=4;c.strokeStyle='#10332e';
   const tx=clamp(x/5,49,219);
   c.strokeText(name,tx,y/5-12+(j===1?36:0));c.fillText(name,tx,y/5-12+(j===1?36:0));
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
const actionButton=$('attack');
$('interact').onclick=()=>show(false);
let attacking=null;
// WebKit can treat consecutive releases as zoom, even with touch-action:none.
// Cancel its synthesized click on the play surface. Attack already runs on
// pointerdown/up, so only forward taps for the other click-based controls.
const gameSurface=e=>e.target===screen||e.target.closest('button:not(dialog button)');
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
actionButton.onpointerdown=e=>{
 if(e.button!==0||attacking!==null||!ready||state.mode==='defeat')return;
 attacking=e.pointerId;
 actionButton.setPointerCapture(attacking);
 controls.pressAttack();
 e.preventDefault();
};
actionButton.onpointerup=actionButton.onpointercancel=actionButton.onlostpointercapture=e=>{
 if(e.pointerId!==attacking)return;
 attacking=null;
 controls.releaseAttack();
};
actionButton.onclick=e=>{
 if(!e.detail){controls.pressAttack();controls.releaseAttack()}
};
$('close').onclick=()=>panel.close();
const dodgeButton=$('dodge');
dodgeButton.onpointerdown=e=>{
 if(e.button!==0||dodgeButton.disabled)return;
 e.preventDefault();
 controls.pressDodge();
};
dodgeButton.onclick=e=>{if(!e.detail)controls.pressDodge()};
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
 if(!e.repeat&&e.code==='KeyG')controls.pressDodge();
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
let terrain;
function resolve(a,input){return stepWithSkills(a,input,advanceSkills,terrain)}
function tick(render){
 const sample=controls.consume();
 const {dx,dy,speed}=readMove(sample);
 const input={moveX:dx,moveY:dy,attackPressed:sample.attackPressed,attackHeld:(sample.attackHeld||sample.keys.has('Space')),dodgePressed:sample.dodgePressed,skillPressed:false};
 if(sample.switchToId)input.switchToId=sample.switchToId;
 if(sample.skillPressed&&state.mode==='combat'){
  const actor=leader();
  if(available(state.arena,{...actor,attackTicks:0,recoveryTicks:0}))input.skillPressed=true;
 }
 const prevMode=state.mode,prevPlayer=state.playerId;
 const result=stepScout(state,input,blocks,resolve);
 state=result.state;
 if(state.playerId!==prevPlayer)reset();
 // Presentation time stays continuous across the exploration/combat boundary.
 if(state.mode!==prevMode){
  anim.plants.clear();anim.guards.clear();
 }
 lastTick++;
 applyEvents(anim,result.events.map(e=>({...e,tick:lastTick})),lastTick);
 for(const e of result.events){
  if(e.type==='dodge-start')anim.swings.delete(e.actorId);
  if(e.type==='engaged')toast(state.opener==='ambush'?'Ambush':'Encounter');
  if(e.type==='alert')toast('The plant has noticed you');
  if(e.type==='ambush')toast('Ambush');
  if(e.type==='cleared')toast('Cleared');
  if(e.type==='escaped')toast('Retreated, enemy wounds remain');
 }
 if(state.mode==='defeat'){reset();toast('The party is down',4000);$('again').hidden=false}
 actors.advance(state,speed,!!sample.pointer,false,render);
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
  const motion=createMotion(cat);
  const idle=motion(0,0,false);
  cat.draw({...idle.pose,yaw:-30,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
  map.set(member.id,{cat,sprite,motion,yaw:-30,pose:idle.pose,prev:null,lookX:0,lookY:-1,hitHold:0,lastHitTick:null,windHold:0,smearHold:0,lastSwingStart:null});
 }
 return {
  advance(s,speed,touch,still=false,render=true){
   for(const a of s.party){
    if(!a.hp)continue;
    const r=map.get(a.id);if(!r)continue;
    const controlled=a.id===s.playerId;
    let mag=controlled?speed:0;
    if(!controlled&&r.prev)mag=Math.min(1,Math.hypot(a.x-r.prev.x,a.y-r.prev.y)/3.6);

    if(!still&&s.mode!=='combat'){
     const look=lookFromStep(r.prev,a,{x:r.lookX,y:r.lookY});
     r.lookX=look.x;r.lookY=look.y;
    }else if(!still&&s.mode==='combat'&&(a.facingX||a.facingY)){
     r.lookX=a.facingX;r.lookY=a.facingY;
    }
    r.prev={x:a.x,y:a.y};
    if(still){
     r.pose={...(r.pose||r.motion(0,0,false).pose)};
    }else{
     const step=r.motion(TICK_DT,mag,controlled&&touch);
     r.pose=step.pose;
     r.pose.time*=1.4;r.pose.runTime*=1.4;
     if(reduced()){r.pose.lift*=.35;r.pose.hopWeight*=.4}
    }
    const style=strikeStyle(a);
    if(!still&&style.name==='heavy'){r.pose.lift*=1.12;r.pose.hopWeight*=1.08}
    if(!still&&style.name==='quick'){r.pose.lift*=.9;r.pose.runTime*=1.08}
    if(!still&&style.name==='peck'){r.pose.lift*=1.18;r.pose.runTime*=1.16}
    if(!still&&style.name==='lunge'){r.pose.lift*=1.04;r.pose.hopWeight*=1.16}
    let swing=swingPose(anim.swings.get(a.id),lastTick,r.cat.clips.Swat?.dur||0.4,reduced(),style,r.cat.clips.Pounce?.dur||0.95);
    const live=anim.swings.get(a.id);
    if(live&&live!==r.strike){
     r.strike=live;
     r.strikeFace=live.facingX??r.lookX;r.strikeFy=live.facingY??r.lookY;
    }
    if(swing){
     r.pose={...r.pose,clip:swing.clip||'Swat',time:swing.time,fromPose:r.cat.pose,blend:Math.min(1,.32+(lastTick-live.start)*.17),runWeight:0,hopWeight:0,lift:0};
    }
    if(s.dodge?.id===a.id){
     const t=(s.dodge.age+1)/DODGE.ticks;
     const lift=reduced()?0:Math.sin(Math.PI*t);
     r.pose={...r.pose,clip:'Pounce',time:(.25+.48*t)*(r.cat.clips.Pounce?.dur||1),
       runWeight:0,hopWeight:0,lift:.13*lift,fromPose:r.cat.pose,blend:.72};
    }
    r.style=style;
    const face=(swing&&r.strikeFace!=null)?r.strikeFace:(r.lookX||0);
    const fy=(swing&&r.strikeFy!=null)?r.strikeFy:(r.lookY??-1);
    const target=swing?strikeYaw(face,fy,r.yaw):-Math.atan2(face,fy)*180/Math.PI;

    r.yaw=still?target:(r.yaw+clamp(((target-r.yaw)%360+540)%360-180,-style.yaw,style.yaw))%360;
    if(render)r.cat.draw({...r.pose,yaw:r.yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
    r.lift=r.pose.lift||0;
    r.swing=swing;
   }
  },
  draw(ctx,s,x,y,only){
   for(const a of [...s.party].sort((p,q)=>p.y-q.y)){
    if(!a.hp)continue;
    if(only&&!only(a))continue;
    const r=map.get(a.id);if(!r)continue;
    const travel=r.swing?.reach??0;
    const face=(r.swing&&r.strikeFace!=null)?r.strikeFace:(r.lookX||0);
    const fy=(r.swing&&r.strikeFy!=null)?r.strikeFy:(r.lookY??-1);
    const px=Math.round(a.x)-x+Math.round(face*travel),py=Math.round(a.y)-y+Math.round(fy*travel)-(reduced()?0:Math.round((r.lift||0)*18));
    ctx.fillStyle=a.id===s.playerId?'#11251d99':'#11251d66';
    ctx.beginPath();ctx.ellipse(Math.round(a.x)-x,Math.round(a.y)-y,17,6,0,0,7);ctx.fill();
    const flash=hurtFlash(anim.hurts.get(a.id),lastTick,reduced());
    ctx.globalAlpha=flash?.7:1;
    const squash=r.swing?.squash||1;
    const side=Math.abs(face)>0.18?Math.sign(face):(fy>=0?1:-1);
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(side*(r.swing?.lean??0));
    ctx.scale(1/Math.sqrt(squash),squash);
    ctx.drawImage(r.sprite,-49,-63,98,98);
    ctx.restore();
    ctx.globalAlpha=1;
    r.drawX=px;r.drawY=py;r.face=face;r.fy=fy;
    if(r.swing&&r.swing.phase!=='recover'&&!reduced())drawStrike(ctx,px,py,face,fy,r.swing,r.style);
    if(guardPose(a)){
     ctx.strokeStyle='#ceffff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(px,py-11,26,0,7);ctx.stroke();
    }
    if(r.swing?.spark&&!reduced()){
     ctx.fillStyle='#fff4c4';
     for(let i=0;i<6;i++)ctx.fillRect(px-8+i*3+Math.round(face*18),py-28-(i%3)*2+Math.round(fy*12),2,2);
    }
    if(r.swing?.whiff&&!reduced()){
     ctx.fillStyle='#f4e6b0';
     ctx.fillRect(px+Math.round(face*22)-14,py+10,22,4);
     ctx.fillRect(px+Math.round(face*34)-6,py+14,16,3);
     ctx.fillRect(px+Math.round(face*44),py+11,8,3);
     ctx.fillStyle='#d8c48acc';
     ctx.fillRect(px+Math.round(face*28)-10,py+18,18,3);
     ctx.fillRect(px-12,py+16,9,3);
     ctx.fillRect(px+8,py+17,8,2);
    }
    if(a.id===s.playerId){
     ctx.fillStyle='#ffdf68';ctx.beginPath();ctx.moveTo(px-7,py+14);ctx.lineTo(px+7,py+14);ctx.lineTo(px,py+22);ctx.fill();
    }
   }
  },
  snapshot(){
   const a=leader(),r=map.get(a.id);
   return r?{lift:r.pose?.lift||0,hop:r.pose?.hopWeight||0,clip:r.pose?.clip,swing:r.swing}:null;
  }
 };
}
function cueFor(id){return (state.awareness||[]).find(c=>c.id===id)}
function drawStrike(ctx,px,py,face,fy,swing,style){
 const phase=swing.phase;
 if(phase==='recover')return;
 // The Swat sprite already carries the paw. A stamped limb sat on the chest
 // and read as a brown panel, so the strike now uses the body pose, smear
 // flecks, a hit spark, and the miss dust.
 const dir=Math.hypot(face,fy)||1;
 const nx=face/dir,ny=fy/dir;
 const reach=phase==='whiff'?28:phase==='hit'||phase==='hitstop'?18:phase==='smear'||phase==='swing'?14:8;
 const pawX=px+Math.round(nx*reach),pawY=py-22+Math.round(ny*10);
 if(swing.smear||phase==='whiff'||phase==='swing'){
  ctx.fillStyle=phase==='whiff'?'#f4e6b0aa':'#fff6c888';
  for(let i=1;i<=5;i++){
   ctx.fillRect(pawX-Math.round(nx*i*5)-1,pawY-Math.round(ny*i*4),2,2);
  }
 }
 if(swing.spark){
  ctx.fillStyle='#fff8d0';
  ctx.fillRect(pawX-2,pawY-3,5,5);
  ctx.fillStyle='#ffe08a';
  ctx.fillRect(pawX+Math.round(nx*4)-1,pawY+Math.round(ny*4)-1,3,3);
  ctx.fillRect(pawX-5,pawY+2,2,2);
  ctx.fillRect(pawX+4,pawY-5,2,2);
 }
}
function drawPlant(e,px,py,s){
 const cue=cueFor(e.id);
 // Body warnings follow the attack telegraph ticks. Awareness only sways the
 // plant; using the scout delay as a fake telegraph made the pose snap back
 // to idle when combat cleared the cue.
 const tel=e.telegraph||null;
 const warn=plantWarning(e.kind,tel,reduced());
 const alert=cue?.alert||0;
 const sway=reduced()?0:Math.sin(time*3+e.x)*(tel?warn.warn:alert)*3;
 let body=tel?warn.warn:alert*0.38;
 const held=warnHold.get(e.id);
 if(tel)warnHold.set(e.id,{body:warn.warn,until:time+0.22});
 else if(held&&time<held.until)body=Math.max(body,held.body);
 else if(held)warnHold.delete(e.id);
 const dir=e.x>(leader().x)?-1:1;
 g.save();
 g.translate(px+sway,py+8);
 if(body>0.08){
  g.fillStyle='#07140fcc';
  g.beginPath();g.ellipse(0,2,34+body*8,12+body*3,0,0,7);g.fill();
 }
 const hurt=fxHurt(e.id);
 if(hurt&&!reduced())g.filter='brightness(1.28)';
 morphPlant(e.kind,body,dir,time,alert);
 g.filter='none';
 g.restore();
 if(cue&&cue.alert>0){
  g.fillStyle='#ffe7a0';
  g.fillRect(px-10,py-(body>0.2?78:58),20*cue.alert,2);
 }
}
function morphPlant(kind,t,dir,clock,alert){
 const frame=Math.floor((clock+(alert*0.4))*6)%8;
 const q=Math.round(Math.min(1,t)*20);
 const key=kind+'|'+q+'|'+dir+'|'+frame+'|'+(reduced()?1:0);
 const cached=morphCache.get(key);
 if(cached){g.drawImage(cached,-64,-118);return}
 plantG.clearRect(0,0,128,128);
 plantG.imageSmoothingEnabled=false;
 drawUnrooted(plantG,kind,64,118,72,clock+(alert*0.4),dir);
 const amp=reduced()?0.5:1;
 // Ease the telegraph so a mid-warning pose already reads, while the last
 // ticks still reach the full fold, swell or curl.
 const u=Math.min(1,Math.pow(Math.min(1,t*amp),0.62));
 if(u>0.04){
  const src=plantG.getImageData(0,0,128,128);
  const dst=plantG.createImageData(128,128);
  const cx=64,foot=118,size=72;
  for(let y=0;y<128;y++){
   const rise=Math.max(0,(foot-y)/size);
   for(let x=0;x<128;x++){
    let sx=x,sy=y;
    if(kind==='mimosa'){
     // Close the upper crown and keep a bush silhouette. A near-zero width
     // erased the leaves and left a thin stem.
     const fold=Math.min(1,Math.max(0,rise-0.10)/0.68);
     const scaleX=1-u*0.72*fold;
     sx=cx+(x-cx)/Math.max(0.32,scaleX);
     sy=y+u*7*fold;
    }else if(kind==='pandan'){
     // Draw the blade leaves back into an upright crown and hold that pose.
     // Collapsing the width hid the green blades and left only the brown roots.
     const gather=Math.min(1,Math.max(0,rise-0.05)/0.76);
     const drop=u>0.88?(u-0.88)/0.12:0;
     const scaleX=1-u*0.58*gather;
     sx=cx+(x-cx)/Math.max(0.40,scaleX);
     sy=y+u*16*gather-drop*7*gather;
    }else if(kind==='pitcher'){
     // Swell and tilt the pod, but keep the neck, belly, rim and lid readable.
     // A large sideways sample smeared the two pitchers into one red mass.
     const swell=1+u*0.38;
     sx=cx+(x-cx)/swell-dir*u*14*rise;
     sy=foot+(y-foot)/(1+u*0.20);
    }else if(kind==='fern'){
     // Curl fronds inward and upward into a nest cup. Sampling from above
     // pushed the crown down and read like a shorter idle fan.
     const outward=Math.min(1,Math.abs(x-cx)/26);
     const gather=Math.min(1,Math.max(0,rise-0.02)/0.86);
     const scaleX=1-u*0.62*gather;
     sx=cx+(x-cx)/Math.max(0.38,scaleX);
     sy=y+u*(11+outward*18)*gather;
    }
    sx=Math.round(sx);sy=Math.round(sy);
    if(sx<0||sy<0||sx>=128||sy>=128)continue;
    const si=(sy*128+sx)*4,di=(y*128+x)*4;
    dst.data[di]=src.data[si];
    dst.data[di+1]=src.data[si+1];
    dst.data[di+2]=src.data[si+2];
    dst.data[di+3]=src.data[si+3];
   }
  }
  plantG.putImageData(dst,0,0);
  if(kind==='mimosa'&&u>0.12){
   const folded=plantG.getImageData(0,0,128,128);
   const px=folded.data;
   for(let i=0;i<px.length;i+=4){
    if(px[i]>120&&px[i+1]<210&&px[i+2]>70&&px[i]>px[i+1]+8){
     px[i]=Math.round(px[i]*(1-u)+48*u);
     px[i+1]=Math.round(px[i+1]*(1-u)+112*u);
     px[i+2]=Math.round(px[i+2]*(1-u)+52*u);
    }
   }
   plantG.putImageData(folded,0,0);
  }
  if(kind==='mimosa'&&u>0.12){
   // Thorns sit on the folded crown. Long bars floated above the leaves and
   // read as a second telegraph instead of the plant bristling.
   // Short thorns sit on the folded crown and splay outward. Tall bars read
   // as a second telegraph floating above the leaves.
   const spike=3+Math.round(u*3);
   for(const [tx,ty,lean] of [[54,72,-1],[74,70,1],[58,64,-1],[70,62,1],[64,56,0],[50,78,-1],[78,76,1],[60,68,-1],[68,66,1]]){
    plantG.fillStyle='#1a1408';
    plantG.fillRect(tx-1+lean,ty-spike,3,spike+1);
    plantG.fillStyle='#fff6cc';
    plantG.fillRect(tx+lean,ty-spike,1,spike);
    plantG.fillStyle='#fffdf2';
    plantG.fillRect(tx+lean,ty-spike,1,1);
   }
  }
 }
 const copy=document.createElement('canvas');
 copy.width=copy.height=128;
 copy.getContext('2d').drawImage(plantBuf,0,0);
 if(morphCache.size>96)morphCache.clear();
 morphCache.set(key,copy);
 g.drawImage(copy,-64,-118);
}
function fxHurt(id){
 const h=anim.hurts.get(id);
 return h&&lastTick-h.tick<6;
}
function drawWarnings(s,x,y){
 if(s.mode!=='combat'||!s.arena)return;
 // Ground telegraphs sit under the party so a late warning cannot hide the
 // attack silhouette. Plant bodies still paint after the canopy.
 for(const e of s.arena.enemies)if(e.hp>0&&e.telegraph){
  g.save();g.translate(-x,-y);warning(g,e.telegraph);g.restore();
 }
}
function drawFoes(s,x,y,w,h,only){
 const foes=[];
 if(s.mode==='combat'&&s.arena){
  for(const e of s.arena.enemies)if(e.hp>0)foes.push(e);
 }else{
  for(const group of s.groups){
   if(group.cleared||group.id===s.active)continue;
   for(const e of group.enemies)if(e.hp!==0)foes.push(e);
  }
 }
 for(const e of [...foes].sort((a,b)=>a.y-b.y||a.x-b.x)){
  if(!only||e!==only)continue;
  const px=Math.round(e.x)-x,py=Math.round(e.y)-y;
  if(px<-40||py<-40||px>w+40||py>h+40)continue;
  drawPlant(e,px,py,s);
  if(e.maxHp){
   const cue=cueFor(e.id);
   const warning=!!(e.telegraph||(cue&&cue.alert>0.2));
   const bar=warning?py-100:py-52;
   g.fillStyle='#1b2421';g.fillRect(px-19,bar,38,6);
   g.fillStyle='#ff826b';g.fillRect(px-18,bar+1,36*e.hp/e.maxHp,4);
  }
 }
 if(!only&&s.mode==='combat'&&s.arena){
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
 const combat=state.mode==='combat';
 if(combat)drawWarnings(state,x,y);
 const foes=combat?state.arena.enemies:state.groups.filter(v=>!v.cleared).flatMap(v=>v.enemies);
 const drawables=[
  ...items.filter(i=>i.x>x-180&&i.x<x+w+180&&i.y>y-100&&i.y<y+h+260).map(item=>({y:item.y,item})),
  ...foes.filter(e=>e.hp!==0).map(foe=>({y:foe.y,foe})),
  ...state.party.filter(a=>a.hp).map(hero=>({y:hero.y,hero}))
 ].sort((a,b)=>a.y-b.y);
 for(const row of drawables){
  if(row.hero){actors.draw(g,state,x,y,a=>a===row.hero);continue}
  if(row.foe){drawFoes(state,x,y,w,h,row.foe);continue}
  const item=row.item,{tile,foot}=item,left=item.x-x-tile.width/2,top=item.y-y-foot;
  if(left>w||left+tile.width<0||top>h||top+tile.height<0)continue;
  // Fade only a tile rooted on or behind a walker whose crown covers the
  // sprite. A broad overlap washed nearby canopy the party was standing in front of.
  const cover=state.party.some(a=>{
   if(!a.hp||item.y<a.y-6)return false;
   if(a.y<item.y-foot-10)return false;
   const sx=Math.round(a.x)-x,sy=Math.round(a.y)-y;
   return sx+24>left&&sx-24<left+tile.width&&sy-6>top&&sy-50<top+tile.height;
  });
  // A crown rooted in front of a landmark can hide the thing the party came
  // to inspect. Fade that cover while the landmark is in range, the same way
  // a crown over a walker fades, without moving the tile.
  const mark=nearby(p);
  const landmarkCover=mark>=0&&item.y>sites[mark][1]&&Math.hypot(item.x-sites[mark][0],item.y-sites[mark][1])>4&&(()=>{
   const [sx,sy]=sites[mark];
   return sx+28>left&&sx-28<left+tile.width&&sy+12>top&&sy-36<top+tile.height;
  })();
  if(cover||landmarkCover)g.globalAlpha=.48;
  g.drawImage(tile,left,top);g.globalAlpha=1;
 }
 if(combat)drawFoes(state,x,y,w,h);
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
  const puddles=[[1018,1088],[1068,1104],[1032,1136],[990,1018],[556,1954],[720,1668],[236,1208],[1090,1028]];
  for(let i=0;i<puddles.length;i++){
   const [wx,wy]=puddles[i];
   const px=wx-x,py=wy-y;
   if(px<-8||py<-8||px>w+8||py>h+8)continue;
   const gleam=Math.sin(time*2.4+i)*0.5+0.5;
   g.fillStyle=gleam>.55?'#d6f0d8aa':'#68c8b766';
   g.fillRect(px+Math.round(gleam*4),py,3,1);
  }
  if(y<520){
   g.fillStyle='#d6e8c428';
   for(let j=0;j<6;j++){
    const mist=Math.round((time*7+j*70-x*.2)%(w+40))-20;
    g.fillRect(mist,18+j*7,28,2);
   }
  }else if(y>1480){
   g.fillStyle='#1a3a3222';
   for(let j=0;j<5;j++){
    const mist=Math.round((time*5+j*86-x*.15)%(w+50))-24;
    g.fillRect(mist,h-46-j*9,36,3);
   }
  }
  // Verge grass ticks sway in place. They stay off the road so walkers
  // and warning shapes keep a clear silhouette.
  for(let j=0;j<14;j++){
   const wy=y+40+((j*97)%Math.max(80,h-90));
   const side=j%2?1:-1;
   const wx=Math.round(roadX(wy)-x+side*(58+(j%5)*4));
   if(wx<4||wx>w-6)continue;
   const sway=Math.round(Math.sin(time*2.2+j)*2);
   g.fillStyle=j%3?'#3f7a38':'#6aa044';
   g.fillRect(wx+sway,wy-6,1,6);
   g.fillRect(wx+2+sway,wy-4,1,4);
  }
 }
 const i=nearby(p);
 const ambush=inReach();
 $('interact').hidden=state.mode!=='explore'||i<0;
 actionButton.disabled=state.mode==='defeat';
 const dodge=dodgeStatus(state);
 dodgeButton.disabled=!dodge.ready;
 dodgeButton.style.setProperty('--wait',dodge.ready?'0%':(100*dodge.remaining/dodge.total)+'%');
 const caption=dodge.remaining>1?(Math.ceil(dodge.remaining/6)/10).toFixed(1)+'s':'Dodge';
 if(dodgeButton.lastElementChild.textContent!==caption)dodgeButton.lastElementChild.textContent=caption;
 $('tactics').disabled=!combat;
 $('skill').disabled=!combat||!available(state.arena,{...p,attackTicks:0,recoveryTicks:0});
 const skill=skillName(p)||'Skill';
 if($('skillLabel').textContent!==skill)$('skillLabel').textContent=skill;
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
$('again').onclick=()=>location.reload();
async function boot(){
 const res=await fetch('../../freddie.glb');
 if(!res.ok)throw Error('model unavailable');
 const buffer=await res.arrayBuffer();
 actors=makeActors(buffer);
 ({base,items,blocks}=landscape());
 state=createScout({party,startingFocus:1,seed:'ra-07b',tactics:{hero:'balanced',kaya:'balanced'}});
 terrain={...createTerrain(blocks),windupTicks:7};
 state.party.forEach((a,i)=>Object.assign(a,{x:650+32*i,y:1120+26*i}));
 state.trail=state.party.map(({x,y})=>({x,y}));
 const positions=[[655,920],[212,1040],[1040,604],[1160,524]];
 state.groups.flatMap(g=>g.enemies).forEach((e,i)=>{[e.x,e.y]=positions[i]});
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
  const elapsed=Math.max(0,Math.min(.05,(now-last)/1000));
  last=now;time+=elapsed;
  performance.mark('ra07b-frame-start');
  const cpu0=performance.now();
  let ticks=0;
  if(state.mode!=='defeat'&&!frozen()){
   const stepped=accumulateTicks(fraction,elapsed);
   fraction=stepped.accumulator;
   ticks=stepped.ticks;
   for(let n=0;n<stepped.ticks;n++)tick(n===stepped.ticks-1);
  }else if(frozen()&&actors){
   actors.advance(state,0,false,true);
  }
  performance.mark('ra07b-sim-end');
  const sim=performance.now()-cpu0;
  paint();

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
