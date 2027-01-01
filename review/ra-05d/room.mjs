import {createArena, stepArena, accumulateTicks} from '../ra-05c/arena.mjs';
import {createMotion} from '../ra-04l/park.mjs';

const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'), g=canvas.getContext('2d');
const sprite=document.createElement('canvas');
sprite.width=sprite.height=120;
const art=estate();
g.imageSmoothingEnabled=false;
let profile;
try{profile=JSON.parse(localStorage.getItem('rootboundAfter.profile.v1'))}catch{}
const design={...catDefault,...profile?.d};
$('name').textContent=profile?.name||'Freddie';
import {bouts,warning,burst} from './attacks.mjs';
let bout=0;
const pace=1.15;
const fresh=()=>createArena({
  seed:'Serapong',startingFocus:1,tuning:{arenaWidth:300,arenaHeight:260,walkSpeed:84*pace,runSpeed:156*pace},
  party:[{id:'hero',species:'cat',maxHp:36,attack:10,defense:2,speed:14,x:150,y:212}],
  enemies:bouts[bout][2].map((kind,i,all)=>({
    kind,x:150+(i-(all.length-1)/2)*64,y:54+(i%2)*10
  }))
});
let state=fresh(), cat, motion, live=false, last=0, fraction=0, yaw=-30;
let attack=false, pressed=false, defend=false, stick=null, finger=null, x=0,y=0;
const keys=new Set();
let fx=[], raf;
function clear(){
  attack=pressed=defend=false;stick=finger=null;x=y=0;keys.clear();
  $('pad').firstElementChild.style.transform='';
  $('interact').classList.remove('pressed');
}
function panel(title,tip,button){
  live=false;cancelAnimationFrame(raf);clear();
  $('title').textContent=title;$('tip').textContent=tip;
  $('start').textContent=button;$('panel').hidden=false;
}
function choose(delta){
  if(live||!cat)return;
  bout=(bout+delta+bouts.length)%bouts.length;
  state=fresh();motion=createMotion(cat);fx=[];yaw=-30;fraction=0;
  panel(bouts[bout][0],bouts[bout][1],'Fight');
  paint(motion(0,0).pose);
}
$('prev').onclick=()=>choose(-1);
$('next').onclick=()=>choose(1);
function pause(){if(live)panel('Paused','The clearing can wait.','Resume')}
$('pause').onclick=pause;
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('pagehide',pause);
const pad=$('pad');
function steer(e){
  if(e.pointerId!==stick)return;
  const b=pad.getBoundingClientRect(), dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
  const radius=b.width*.32,len=Math.hypot(dx,dy);
  const gain=Math.max(0,(Math.min(1,len/radius)-.1)/.9)/(len||1);
  x=dx*gain;y=dy*gain;
  pad.firstElementChild.style.transform='translate('+x*radius+'px,'+y*radius+'px)';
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
window.onkeydown=e=>{
  if(!live)return;
  if(e.code==='Escape')return pause();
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
  const r=stepArena(state,{moveX:u,moveY:v,attackPressed:pressed,attackHeld:attack||keys.has('Space'),guardPressed:defend});
  state=r.state;pressed=defend=false;
  const hero=state.party[0];
  for(const e of r.events){
    if(e.type==='attack-start'||e.type==='damage')fx.push(e);
    if(e.type==='heal'&&e.amount){
      const m=state.enemies.find(m=>m.id===e.actorId);
      fx.push({...e,x:m.x,y:m.y});
    }
  }
  fx=fx.filter(e=>state.tick-e.tick<(e.type==='attack-start'?12:28));
  const swipe=fx.find(e=>e.type==='attack-start'&&e.actorId==='hero');
  const target=-Math.atan2(swipe?.facingX??hero.facingX,swipe?.facingY??hero.facingY)*180/Math.PI;
  yaw+=Math.max(-16,Math.min(16,((target-yaw)%360+540)%360-180));
  yaw%=360;
  const {pose}=motion(1/60,Math.hypot(u,v),stick!==null);
  pose.time*=pace;
  pose.runTime*=pace;
  if(state.outcome)panel(state.outcome==='victory'?'Victory':'Defeat','Practice bout · No rewards','Rematch');
  return pose;
}
function ring(x,y,r,fill,line){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=fill;g.fill();
  g.lineWidth=2;g.strokeStyle=line;g.stroke();
}
function paint(pose){
  const a=state.party[0], group=state.enemies;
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
    drawUnrooted(g,m.kind,m.x+recoil*m.facingX,m.y+7+recoil*m.facingY,62,state.tick/60,m.x>a.x?-1:1);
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
  if(cat&&a.hp){
    cat.draw({...pose,yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34+(design.head-50)*.005,headLift:16});
    g.globalAlpha=a.invulnTicks%8>4?.6:1;
    g.drawImage(sprite,Math.round(a.x)-55,Math.round(a.y)-59,110,110);
    g.globalAlpha=1;
    if(a.guarding)ring(a.x,a.y-11,29,'#7be7ff60','#ceffff');
  }
  for(const p of state.projectiles){
    ring(p.x,p.y,p.radius,'#bf2454','#fff4c6');
    g.fillStyle='#fff9c9';g.fillRect(p.x-1,p.y-2,2,2);
  }
  for(const e of fx){
    const age=state.tick-e.tick;
    if(e.type==='damage'||e.type==='heal') burst(g,e,age);
    else if(e.actorId==='hero'){
      const angle=Math.atan2(e.facingY,e.facingX);
      g.globalAlpha=1-age/12;
      for(const r of [27,34,41]){
        g.beginPath();g.arc(e.x,e.y-7,r+age*.7,angle-.8+age*.055,angle+.8);
        g.lineWidth=3;g.strokeStyle='#fff6b0';g.stroke();
      }
      g.globalAlpha=1;
    }
  }
  g.restore();
  const total=group.reduce((sum,m)=>sum+m.maxHp,0);
  const hp=group.reduce((sum,m)=>sum+m.hp,0);
  $('foe').textContent=group.length===1?group[0].name:'Pack';
  $('health').value=a.hp;$('enemy').max=total;$('enemy').value=hp;
  $('hp').textContent=a.hp+'/36';$('ehp').textContent=hp+'/'+total;
  $('focus').textContent='◆'.repeat(a.focus)+'◇'.repeat(5-a.focus);
  const threats=living.filter(m=>m.telegraph).map(m=>m.move);
  $('intent').textContent=state.outcome?'Finished':threats.length?'! '+threats.join(' · '):living.some(close)?'In reach':group.length>1?living.length+' remaining':group[0].move;
  $('guard').classList.toggle('cool',!!(a.guardRecoveryTicks||a.attackTicks||a.recoveryTicks));
}
function frame(now){
  if(!live)return;
  const {ticks,accumulator}=accumulateTicks(fraction,Math.max(0,Math.min(.1,(now-last)/1000)));
  last=now;fraction=accumulator;
  let pose;
  for(let n=0;n<ticks&&live;n++)pose=update();
  if(pose)paint(pose);
  if(live)raf=requestAnimationFrame(frame);
}
paint();
async function boot(){
  const res=await fetch('../../freddie.glb');
  if(!res.ok)throw Error('model');
  cat=Freddie(sprite,await res.arrayBuffer());cat.update(design);
  motion=createMotion(cat);
  paint(motion(0,0).pose);
  $('start').disabled=false;$('start').textContent='Fight';
  $('start').onclick=()=>{
    if(state.outcome){state=fresh();motion=createMotion(cat);fx=[];yaw=-30;fraction=0}
    clear();$('panel').hidden=true;live=true;last=performance.now();raf=requestAnimationFrame(frame);
  };
}
boot().catch(()=>{ $('start').disabled=false;$('start').textContent='Reload';$('start').onclick=()=>location.reload() });
