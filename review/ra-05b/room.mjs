import {createArena, stepArena, accumulateTicks} from '../ra-05a/arena.mjs';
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
const pace=1.15;
const fresh=()=>createArena({
  seed:'Serapong',startingFocus:1,tuning:{arenaWidth:300,arenaHeight:260,walkSpeed:84*pace,runSpeed:156*pace},
  party:[{id:'hero',species:'cat',maxHp:36,attack:10,defense:2,speed:14,x:150,y:212}],
  enemies:[{kind:'mimosa',x:150,y:58}]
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
    if(e.type==='attack-start'&&e.actorId==='hero'||e.type==='damage')fx.push(e);
  }
  fx=fx.filter(e=>state.tick-e.tick<(e.type==='damage'?28:12));
  const swipe=fx.find(e=>e.type==='attack-start');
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
  const a=state.party[0],m=state.enemies[0],t=m.telegraph;
  g.drawImage(art,0,0,360,420);
  g.save();g.translate(30,127);
  g.strokeStyle='#fff4bb80';g.setLineDash([4,6]);g.strokeRect(0,0,300,260);g.setLineDash([]);
  if(t){
    const hit=m.ai==='attack';
    ring(t.targetX,t.targetY,t.radius,hit?'#ff5926ce':'#9d202778','#ffffc4');
    ring(t.targetX,t.targetY,t.radius*(1-t.remainingTicks/t.totalTicks),'#fc502852','#ff5325');
    g.font='bold 20px monospace';g.fillStyle='#fff';g.fillText('!',t.targetX-6,t.targetY+6);
  }
  const close=Math.hypot(m.x-a.x,m.y-a.y)<=a.radius+m.radius+state.tuning.meleeReach;
  if(close&&m.hp)ring(m.x,m.y,18,'#ffe38040','#ffed94');
  if(m.hp)drawUnrooted(g,'mimosa',m.x,m.y+7,62,state.tick/60,m.x>a.x?-1:1);
  if(cat&&a.hp){
    cat.draw({...pose,yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34+(design.head-50)*.005,headLift:16});
    g.globalAlpha=a.invulnTicks%8>4?.6:1;
    g.drawImage(sprite,Math.round(a.x)-55,Math.round(a.y)-59,110,110);
    g.globalAlpha=1;
    if(a.guarding)ring(a.x,a.y-11,29,'#7be7ff60','#ceffff');
  }
  for(const e of fx){
    const age=state.tick-e.tick;
    if(e.type==='damage'){
      g.font='bold 19px monospace';g.lineWidth=3;g.strokeStyle='#401e20';
      g.fillStyle=e.targetId==='hero'?'#ff9280':'#fff2a1';
      const label='-'+e.amount;
      g.strokeText(label,e.x-10,e.y-42-age);g.fillText(label,e.x-10,e.y-42-age);
    }else{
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
  $('health').value=a.hp;$('enemy').value=m.hp;
  $('hp').textContent=a.hp+'/36';$('ehp').textContent=m.hp+'/16';
  $('focus').textContent='◆'.repeat(a.focus)+'◇'.repeat(5-a.focus);
  $('intent').textContent=t?'! Thorn':close?'In reach':'Approach';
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
