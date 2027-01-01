import {road,roadX,trails,sites,nearby,clamp,follow,view} from './world.mjs';
import {landscape} from './landscape.mjs';
import {createMotion} from '../ra-04l/park.mjs';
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
 // Arena ticks restart with each encounter. A swing left from the last fight
 // would otherwise keep a negative age and replay as a fresh wind-up.
 if(state.mode!==prevMode){
  anim.swings.clear();anim.hurts.clear();anim.plants.clear();anim.guards.clear();anim.impacts.length=0;
 }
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
 actors.advance(state,speed,!!sample.pointer);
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
  advance(s,speed,touch,still=false){
   for(const a of s.party){
    if(!a.hp)continue;
    const r=map.get(a.id);if(!r)continue;
    const controlled=a.id===s.playerId;
    let mag=controlled?speed:0;
    if(!controlled&&r.prev)mag=Math.min(1,Math.hypot(a.x-r.prev.x,a.y-r.prev.y)/3.6);
    // RA-07C travel moves the party without writing facing, so exploration
    // drawings follow the step. Combat facing still comes from the arena.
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
    // Anticipation lasts one simulation tick. Hold it across a few paints so
    // the cocked silhouette reads, without pausing ticks or input.
    if(live&&live.start!==r.lastSwingStart){
     r.lastSwingStart=live.start;
     if(live.facingX!=null||live.facingY!=null){r.strikeFace=live.facingX||0;r.strikeFy=live.facingY||0}
     else if(r.lookX||r.lookY){r.strikeFace=r.lookX;r.strikeFy=r.lookY}
     if(!live.hit&&!live.miss)r.windHold=reduced()?0:2;
    }
    if(r.windHold>0&&live&&!live.hit&&!live.miss){
     swing={
      ...(swing||{}),clip:'Swat',time:(r.cat.clips.Swat?.dur||0.4)*0.02,
      phase:'anticipate',spark:false,whiff:false,smear:false,arc:false,
      reach:(-34)*style.weight*style.reach,
      squash:0.66
     };
    }
    // Catch-up frames can skip the two hit-stop ticks. Hold the pose for two
    // paints so the impact still reads, without pausing ticks or input.
    if(live?.hit&&live.hitTick!==r.lastHitTick){
     r.lastHitTick=live.hitTick;
     r.hitHold=reduced()?0:2;
     r.windHold=0;
    }
    if(swing?.phase==='smear'&&!reduced())r.smearHold=2;
    else if(r.smearHold>0&&live&&!live.hit&&!live.miss){
     swing={
      ...(swing||{}),clip:'Swat',time:(r.cat.clips.Swat?.dur||0.4)*0.36,
      phase:'smear',spark:false,whiff:false,smear:true,arc:true,
      reach:16*style.weight*style.reach,squash:0.86
     };
     r.smearHold--;
    }
    if(r.hitHold>0&&live?.hit){
     const first=r.hitHold===2;
     swing={
      ...(swing||{}),clip:'Swat',time:(r.cat.clips.Swat?.dur||0.4)*0.48,
      phase:first?'hit':'hitstop',spark:true,whiff:false,smear:false,arc:true,
      reach:((first?28:0)*style.weight*style.reach),
      squash:first?1.22:1.1
     };
    }
    if(swing){
     r.pose={...r.pose,clip:swing.clip||'Swat',time:swing.time,fromPose:r.cat.pose,blend:swing.phase==='anticipate'?.18:1,hopWeight:0,lift:0};
    }
    r.style=style;
    const face=(swing&&r.strikeFace!=null)?r.strikeFace:(r.lookX||0);
    const fy=(swing&&r.strikeFy!=null)?r.strikeFy:(r.lookY||-1);
    const target=swing?strikeYaw(face,fy,r.yaw):-Math.atan2(face,fy)*180/Math.PI;
    // A swing has to face the strike on the first paint. The usual turn lag
    // left the body looking away while the paw pointed at the plant.
    r.yaw=still||swing?target:(r.yaw+clamp(((target-r.yaw)%360+540)%360-180,-style.yaw,style.yaw))%360;
    r.cat.draw({...r.pose,yaw:r.yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
    r.lift=r.pose.lift||0;
    r.swing=swing;
   }
  },
  draw(ctx,s,x,y,only){
   for(const a of [...s.party].sort((p,q)=>p.y-q.y)){
    if(!a.hp)continue;
    if(only&&!only(a))continue;
    const r=map.get(a.id);if(!r)continue;
    // RA-07C collapses the follow trail to the leader after a fight, so companions
    // can occupy the same point. Keep both silhouettes readable without moving them.
    // Normal follow sits about 30 px apart. Fan only a true collapse, otherwise
    // walking spreads the party into a permanent formation.
    const stacked=s.party.filter(b=>b.hp&&Math.hypot(b.x-a.x,b.y-a.y)<18);
    const ordered=stacked&&stacked.length>1?[...stacked].sort((p,q)=>p.x-q.x||p.y-q.y||p.id.localeCompare(q.id)):null;
    const fan=ordered?ordered.findIndex(b=>b.id===a.id)-(ordered.length-1)/2:0;
    const spread=s.mode==='combat'?22:32;
    // Fan along the road so a stacked companion stays on the path instead of
    // sliding into the verge. A pair sits one spread-step apart on each side
    // of the shared point, otherwise the 98 px drawings still cover each other.
    // Simulation coordinates stay put.
    const roadSide=Math.sign((roadX(a.y)-a.x)||1);
    let ox=Math.round(fan*spread*2*(s.mode==='combat'?roadSide:1)), oy=Math.round(Math.abs(fan)*(s.mode==='combat'?6:12));
    // A telegraphing plant is wider than the cat. Nudge idle drawings aside so
    // the folded, drawn-back, swollen or curled body stays visible. A striking
    // cat is redrawn over that body, so it has to stand beside the plant or the
    // reared Swat disappears into the roots. Simulation coordinates stay put.
    if(s.mode==='combat'&&s.arena){
     let plant=null,near=1e9;
     for(const e of s.arena.enemies){
      if(e.hp<=0)continue;
      const d=Math.hypot(a.x-e.x,a.y-e.y);
      if(d<near){plant=e;near=d}
     }
     if(plant){
      const dx=a.x-plant.x,dy=a.y-plant.y,d=near;
      const nx=d?dx/d:(a.id===s.playerId?1:-1),ny=d?dy/d:0;
      const striking=!!(r.swing&&r.swing.phase!=='recover');
      const side=a.id===s.playerId?1:-1;
      // Idle cats step off a telegraphing plant so the folded, drawn-back,
      // swollen or curled body stays visible beside them.
      if(plant.telegraph&&d<68&&!striking){
       const push=Math.max(68-d,34);
       ox+=Math.round(nx*push*0.92);
       oy+=Math.round(ny*push*0.40);
       if(d<20)ox+=Math.round(side*36);
      }
      // A striking cat is redrawn over that body, so it has to stand beside
      // the plant or the reared Swat disappears into the roots.
      if(striking&&d<72){
       let lx=-ny,ly=nx;
       if(Math.hypot(lx,ly)<0.25){lx=side;ly=0}
       ox+=Math.round(lx*70*side+nx*10);
       oy+=Math.round(ly*26*side+ny*10);
      }
     }
    }
    const reach=r.swing?.reach||0;
    // Pose reach stays large for the paw. The body only travels a fraction of
    // it, so the hit silhouette stays readable instead of sliding into the plant.
    const hitPhase=r.swing?.phase==='hit'||r.swing?.phase==='hitstop';
    const travel=reach*(r.swing?.phase==='whiff'?0.78:r.swing?.phase==='anticipate'?0.58:hitPhase?0.12:0.38);
    const face=(r.swing&&r.strikeFace!=null)?r.strikeFace:(r.lookX||0);
    const fy=(r.swing&&r.strikeFy!=null)?r.strikeFy:(r.lookY||-1);
    const px=Math.round(a.x)-x+ox+Math.round(face*travel),py=Math.round(a.y)-y+oy+Math.round(fy*travel)-(reduced()?0:Math.round((r.lift||0)*18));
    ctx.fillStyle=a.id===s.playerId?'#11251d99':'#11251d66';
    ctx.beginPath();ctx.ellipse(Math.round(a.x)-x+ox,Math.round(a.y)-y+oy,17,6,0,0,7);ctx.fill();
    const flash=hurtFlash(anim.hurts.get(a.id),lastTick,reduced());
    ctx.globalAlpha=flash?.7:1;
    // Smear belongs to the acceleration frames. The hit pose stays a solid
    // silhouette so the impact reads instead of a stretched trail.
    if(r.swing?.smear&&!reduced()){
     const trail=Math.min(2,r.style?.smear||2);
     for(let i=trail;i>=1;i--){
      ctx.globalAlpha=.16+i*.10;
      ctx.drawImage(r.sprite,px-49-Math.round(face*(3+i*4)),py-61-Math.round(fy*(3+i*4)),98,98);
     }
     ctx.globalAlpha=flash?.7:1;
    }
    const squash=r.swing?.squash||1;
    const side=Math.abs(face)>0.18?Math.sign(face):(fy>=0?1:-1);
    const heft=r.style?.weight||1;
    const phase=r.swing?.phase;
    // A steep lean tipped the sprite into a diagonal blob and hid the paw.
    // Keep the wind-up and the miss readable as a cat, not a rotated stamp.
    const lean=phase==='anticipate'?-side*.58*heft:phase==='whiff'?side*.34:phase==='hit'||phase==='hitstop'?side*.14*heft:phase==='follow'?side*.08:phase==='smear'?side*.26:phase==='swing'?side*.20:0;
    // Crouch on the wind-up and rise into the hit so the silhouette changes
    // even when the cocked paw is small on a phone canvas. A miss stays low
    // and long, which is the opposite of the reared hit.
    const crouchBase=phase==='anticipate'?22:phase==='smear'?6:phase==='swing'?2:phase==='hit'?-24:phase==='hitstop'?-16:phase==='follow'?-6:phase==='whiff'?12:0;
    const crouch=Math.round(crouchBase*(r.style?.name==='quick'||r.style?.name==='peck'?0.78:r.style?.name==='heavy'||r.style?.name==='lunge'?1.12:1));
    const size=phase==='hit'||phase==='hitstop'?128:phase==='anticipate'?108:phase==='whiff'?114:phase==='smear'?104:98;
    ctx.save();
    ctx.translate(px,py-18+crouch);
    if(lean)ctx.rotate(lean);
    const wide=phase==='anticipate'?Math.round(size*1.16):phase==='whiff'?Math.round(size*1.10):size;
    const tall=phase==='anticipate'?Math.round(size*0.74):phase==='whiff'?Math.round(size*0.84):Math.round(size*(0.92+0.08*squash));
    ctx.drawImage(r.sprite,-wide/2,-tall*0.46+(squash<1?8:squash>1?-6:0),wide,tall);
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
  drawStrikes(ctx,s){
   if(reduced())return;
   for(const a of s.party){
    if(!a.hp)continue;
    const r=map.get(a.id);if(!r?.swing||r.swing.phase==='recover')continue;
    if(r.drawX==null)continue;
    drawStrike(ctx,r.drawX,r.drawY,r.face||0,r.fy||1,r.swing,r.style);
   }
  },
  afterPaint(){
   for(const r of map.values()){
    if(r.hitHold>0)r.hitHold--;
    if(r.windHold>0)r.windHold--;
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
 for(const e of [...foes].sort((a,b)=>a.y-b.y||a.x-b.x)){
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
 const combat=state.mode==='combat';
 if(!combat)drawFoes(state,x,y,w,h);
 else drawWarnings(state,x,y);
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
  if(cover||landmarkCover){g.globalAlpha=combat?.16:.42;occluded=true}
  g.drawImage(tile,left,top);g.globalAlpha=1;
 }
 if(!heroDrawn)actors.draw(g,state,x,y);
 if(occluded&&!combat){
  // The faded crown still tints the scene. The party redraws on top so a
  // dark cat stays readable without punching a hole in the forest.
  actors.draw(g,state,x,y);
 }
 if(combat){
  // Plants paint first so a warning body can sit in the scene. The party
  // then paints on top, otherwise a connecting swing hides the attacker
  // under the plant and the hit pose reads as a streak.
  drawFoes(state,x,y,w,h);
  actors.draw(g,state,x,y);
  // Companion swings last many ticks, so waiting until nobody is mid-swing
  // hid the fold, drawback, swell and curl for most of a telegraph. Paint
  // the warning body over idle cats, then put a striking cat back on top.
  let warned=false;
  for(const e of state.arena.enemies){
   if(e.hp<=0||!e.telegraph)continue;
   const px=Math.round(e.x)-x,py=Math.round(e.y)-y;
   if(px<-40||py<-40||px>w+40||py>h+40)continue;
   drawPlant(e,px,py,state);
   if(e.maxHp){
    const bar=py-100;
    g.fillStyle='#1b2421';g.fillRect(px-19,bar,38,6);
    g.fillStyle='#ff826b';g.fillRect(px-18,bar+1,36*e.hp/e.maxHp,4);
   }
   warned=true;
  }
  if(warned){
   actors.draw(g,state,x,y,a=>{
    const sw=anim.swings.get(a.id);
    const age=sw?lastTick-(sw.start||0):99;
    return !!(sw&&age>=0&&age<=18);
   });
  }
  actors.drawStrikes(g,state);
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
  }else if(frozen()&&actors){
   actors.advance(state,0,false,true);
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
