import {advanceSkills,skillName,available,COST} from '../ra-05g/skills.mjs';
import {stepWithSkills, accumulateTicks, setCompanionTactic} from '../ra-05e/arena.mjs';
import {warning,burst} from '../ra-05d/attacks.mjs';
import {makeTeam,practice,bouts,roster} from './party.mjs';
import {cards,edit} from './hud.mjs';
import {makeActors} from './actors.mjs';
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'), g=canvas.getContext('2d');
const art=estate();
g.imageSmoothingEnabled=false;
let profile;
try{profile=JSON.parse(localStorage.getItem('rootboundAfter.profile.v1'))}catch{}
const host=window.frameElement?.expedition;
const action=host?await import('../ra-05h/expedition.mjs'):null;
const team=host?structuredClone(host.team):makeTeam(profile),tactics={};
let pending=[],changes=[];
function flush(){
  if(host&&pending.length)host.commit(pending.splice(0));
}
let bout=3,actors,updateCards,switchToId=null;
const fresh=()=>practice(team,bout,tactics);
let state=host?structuredClone(host.state):fresh(),live=false,last=0,fraction=0;
function select(id){
  if(live && id!==state.playerId)switchToId=id;
}
$('settings').onclick=()=>{
  pause();
  edit(state,(id,preset)=>{
    if(host)changes.push({id,preset});
    tactics[id]=preset;
    state=setCompanionTactic(state,id,preset);
  });
};
let queued=null,attack=false, pressed=false, defend=false, stick=null, finger=null, x=0,y=0;
const keys=new Set();
let fx=[], raf;
function clear(){
  queued=null;switchToId=null;attack=pressed=defend=false;stick=finger=null;x=y=0;keys.clear();
  $('pad').firstElementChild.style.transform='';
  $('interact').classList.remove('pressed');
}
function panel(title,tip,button){
  live=false;cancelAnimationFrame(raf);clear();
  $('title').textContent=title;$('tip').textContent=tip;
  $('start').textContent=button;$('panel').hidden=false;
}
function choose(delta){
  if(host||live||!actors)return;
  bout=(bout+delta+bouts.length)%bouts.length;
  updateCards=cards(roster(team,bout),select);
  state=fresh();actors.reset();fx=[];fraction=0;
  panel(bouts[bout][0],bouts[bout][1],'Fight');
  paint();
}
$('prev').onclick=()=>choose(-1);
$('next').onclick=()=>choose(1);
function pause(){if(live){flush();panel('Paused','The clearing can wait.','Resume')}}
$('pause').onclick=pause;
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('pagehide',pause);
const pad=$('pad');
function steer(e){
  if(e.pointerId!==stick)return;
  const b=pad.getBoundingClientRect(), dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
  const radius=b.width*.25,len=Math.hypot(dx,dy);
  const gain=Math.max(0,(Math.min(1,len/radius)-.06)/.94)/(len||1);
  x=dx*gain;y=dy*gain;
  pad.firstElementChild.style.transform='translate('+x*b.width*.32+'px,'+y*b.width*.32+'px)';
}
pad.onpointerdown=e=>{
  if(!live||stick!==null)return;
  stick=e.pointerId;pad.setPointerCapture(stick);steer(e);
};
pad.onpointermove=steer;
pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
  if(e.pointerId===stick){x=y=0;stick=null;pad.firstElementChild.style.transform=''}
};
const paw=$('interact');
paw.onpointerdown=e=>{
  if(!live||finger!==null)return;
  finger=e.pointerId;paw.setPointerCapture(finger);attack=pressed=true;
  paw.classList.add('pressed');
};
paw.onpointerup=paw.onpointercancel=paw.onlostpointercapture=e=>{
  if(e.pointerId===finger){attack=false;finger=null;paw.classList.remove('pressed')}
};
paw.onclick=e=>{if(live&&e.detail===0)pressed=true};
$('guard').onclick=()=>{if(live)defend=true};
const skill=$('skill');
const symbols={
  Flurry:'M2 25L10 9L16 4L9 20ZM10 28L19 8L25 3L17 23ZM20 27L26 13L31 9L26 23Z',
  Balm:'M11 2H21V11H30V21H21V30H11V21H2V11H11Z',
  Surge:'M1 5L15 16L1 27H11L25 16L11 5ZM16 5L28 16L16 27H22L32 16L22 5Z'
};
function requestSkill(){
  if(live&&!skill.disabled)queued={id:state.playerId,until:state.tick+24};
}
skill.onclick=requestSkill;
window.onkeydown=e=>{
  if(e.code==='KeyE'&&!e.repeat)requestSkill();
  if(!live)return;
  if(e.code==='Escape')return pause();
  if(!e.repeat && state.party[Number(e.key)-1])select(state.party[Number(e.key)-1].id);
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)pressed=true}
  if(e.code==='KeyG'&&!e.repeat)defend=true;
  keys.add(e.code);
};
window.onkeyup=e=>keys.delete(e.code);
const down=(a,b)=>Number(keys.has(a)||keys.has(b));
function update(){
  let u=x,v=y;
  if(stick===null){
    u=down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
    v=down('KeyS','ArrowDown')-down('KeyW','ArrowUp');
    const k=(down('ShiftLeft','ShiftRight')?1:.68)/(Math.hypot(u,v)||1);
    u*=k;v*=k;
  }
  const inputId=state.playerId;
  if(queued&&(switchToId||queued.id!==inputId||defend||state.tick>queued.until))queued=null;
  const actor=state.party.find(a=>a.id===inputId);
  if(queued&&!available(state,{...actor,attackTicks:0,recoveryTicks:0}))queued=null;
  const cast=!!queued&&available(state,actor);
  if(cast)queued=null;
  const input={skillPressed:cast,switchToId,moveX:u,moveY:v,attackPressed:!queued&&pressed,attackHeld:!queued&&(attack||keys.has('Space')),guardPressed:defend};
  if(changes.length)input.setTactic=changes.shift();
  const r=host?action.simulate(state,input):stepWithSkills(state,input,advanceSkills);
  if(host){
    pending.push(input);
    if(pending.length>=action.BATCH||r.state.outcome)flush();
  }
  switchToId=null;state=r.state;pressed=defend=false;

  for(const e of r.events){
    if(e.type==='attack-start'||e.type==='damage')fx.push(e);
    if(e.type==='skill-start'||e.type==='skill-pulse')fx.push(e);
    if(e.type==='skill-pulse'&&e.name==='Flurry')fx.push({...e,type:'attack-start',facingX:Math.cos(e.angle),facingY:Math.sin(e.angle)});
    if(e.type==='heal'&&e.source==='Balm')fx.push(e);
    else if(e.type==='heal'&&e.amount){
      const m=state.enemies.find(m=>m.id===e.actorId);
      fx.push({...e,x:m.x,y:m.y});
    }
  }
  fx=fx.filter(e=>state.tick-e.tick<(e.type==='attack-start'?12:28));
  actors.advance(state,fx,r.events.find(e=>e.type==='control-changed'&&e.reason==='manual')?.newActorId??inputId,Math.hypot(u,v),stick!==null);
  if(host&&state.outcome){live=false;clear();return}
  if(state.outcome)panel(state.outcome==='victory'?'Victory':'Defeat','Practice bout · No rewards','Rematch');

}
function ring(x,y,r,fill,line){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=fill;g.fill();
  g.lineWidth=2;g.strokeStyle=line;g.stroke();
}
function paint(){
  const a=state.party.find(p=>p.id===state.playerId), group=state.enemies;
  const living=group.filter(m=>m.hp);
  const close=m=>Math.hypot(m.x-a.x,m.y-a.y)<=a.radius+m.radius+state.tuning.meleeReach;
  g.drawImage(art,0,0,360,420);
  g.save();g.translate(30,127);
  g.strokeStyle='#fff4bb80';g.setLineDash([4,6]);g.strokeRect(0,0,300,260);g.setLineDash([]);
  for(const m of living)if(m.telegraph)warning(g,m.telegraph);
  for(const m of living){
    if(close(m))ring(m.x,m.y,18,'#ffe38040','#ffed94');
    const strike=fx.find(e=>e.type==='attack-start'&&e.actorId===m.id);
    const recoil=strike?Math.sin((state.tick-strike.tick)*Math.PI/12)*6:0;
    g.save();
    if(fx.some(e=>e.type==='damage'&&e.targetId===m.id&&state.tick-e.tick<6))g.filter='brightness(2)';
    drawUnrooted(g,m.id==='banyan-0'?'banyan':m.kind,m.x+recoil*m.facingX,m.y+7+recoil*m.facingY,m.id==='banyan-0'?86:62,state.tick/60,m.x>a.x?-1:1);
    g.restore();
    if(group.length>1){
      g.fillStyle='#1b2421';g.fillRect(m.x-19,m.y-59,38,6);
      g.fillStyle='#ff826b';g.fillRect(m.x-18,m.y-58,36*m.hp/m.maxHp,4);
    }
    if(m.telegraph){
      const ratio=1-m.telegraph.remainingTicks/m.telegraph.totalTicks;
      const y=m.y-(group.length>1?71:62);
      ring(m.x,y,8,'#501d17','#ffefbe');
      g.beginPath();g.arc(m.x,y,6,-Math.PI/2,2*Math.PI*ratio-Math.PI/2);
      g.strokeStyle='#ffd165';g.lineWidth=3;g.stroke();
      g.fillStyle='#fff';g.fillRect(m.x-1,y-4,2,5);g.fillRect(m.x-1,y+2,2,2);
    }
  }
  actors?.draw(g,state,ring);
  for(const p of state.projectiles){
    ring(p.x,p.y,p.radius,'#bf2454','#fff4c6');
    g.fillStyle='#fff9c9';g.fillRect(p.x-1,p.y-2,2,2);
  }
  for(const e of fx){
    const age=state.tick-e.tick;
    if(e.type==='damage'||e.type==='heal') burst(g,e,age);
    else if(e.type==='skill-start'){
      g.save();g.globalAlpha=Math.min(1,(28-age)/10);
      if(e.name==='Balm')ring(e.x,e.y,Math.min(100,age*7+8),'#68ffc533','#adffcd');
      g.font='bold 14px sans-serif';g.textAlign='center';g.lineWidth=3;g.strokeStyle='#17332a';g.fillStyle='#ffefa2';
      g.strokeText(e.name,e.x,e.y-38-age*.5);g.fillText(e.name,e.x,e.y-38-age*.5);g.restore();
    }else if(e.type==='skill-pulse'){
      if(e.name==='Surge'&&age<10)ring(e.x,e.y,13-age,'#85f7ff44','#b9f6ff');
    }else if(state.party.some(p=>p.id===e.actorId)){
      const actor=state.party.find(a=>a.id===e.actorId);
      const angle=Math.atan2(e.facingY,e.facingX);
      const sweep=Math.min(1,(age+1)/5);
      g.globalAlpha=1-age/12;
      for(const r of [27,34,41]){
        g.beginPath();g.arc(actor.x,actor.y-7,(e.name==='Flurry'?r*1.55:r)+age*.45,angle-.8+age*.075,angle-.8+1.6*sweep);
        g.lineWidth=3;g.strokeStyle='#fff6b0';g.stroke();
      }
      g.globalAlpha=1;
    }
  }
  g.restore();
  updateCards?.(state);
  const threats=living.filter(m=>m.telegraph).map(m=>host?action.moveName(m):m.move);
  const name=skillName(a);
  const ready=available(state,{...a,attackTicks:0,recoveryTicks:0});
  const hint=a.focus<COST?'Attack or Guard for Focus':ready?name+' ready':
    a.guarding?'Guarding':name==='Balm'?'Stay near hurt allies':'Move closer to a foe';
  const message=state.outcome?'Finished':threats.length?'! '+threats.join(' · '):hint;
  if($('intent').textContent!==message)$('intent').textContent=message;
  if(skill.dataset.name!==name){
    skill.dataset.name=name;skill.querySelector('span').textContent=name;
    skill.querySelector('path').setAttribute('d',symbols[name]);
    skill.setAttribute('aria-label',name+', '+COST+' Focus');
  }
  skill.disabled=!ready;
  skill.classList.toggle('queued',queued?.id===a.id);
  $('guard').classList.toggle('cool',!!(a.guardRecoveryTicks||a.attackTicks||a.recoveryTicks));
}
function frame(now){
  if(!live)return;
  const {ticks,accumulator}=accumulateTicks(fraction,Math.max(0,Math.min(.1,(now-last)/1000)));
  last=now;fraction=accumulator;

  for(let n=0;n<ticks&&live;n++)update();
  if(ticks)paint();
  if(live)raf=requestAnimationFrame(frame);
}
paint();
async function boot(){
  const res=await fetch('../../freddie.glb');
  if(!res.ok)throw Error('model');
  actors=makeActors(host?team:[...team,...roster(team,3).slice(1)],await res.arrayBuffer());
  if(host){
    $('prev').hidden=$('next').hidden=true;
    updateCards=cards(team,select);
    panel(host.name,'Attack or Guard to build Focus. Skills cost 2.',state.tick?'Resume':'Fight');
    paint();
  }else choose(0);
  $('start').disabled=false;$('start').textContent=host&&state.tick?'Resume':'Fight';
  $('start').onclick=()=>{
    if(state.outcome){state=fresh();actors.reset();fx=[];fraction=0}
    clear();$('panel').hidden=true;live=true;last=performance.now();raf=requestAnimationFrame(frame);
  };
}
boot().catch(()=>{ if(host)return host.fail();$('start').disabled=false;$('start').textContent='Reload';$('start').onclick=()=>location.reload() });
