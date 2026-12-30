'use strict';
const byId=id=>document.getElementById(id);
const field=byId('field'),g=field.getContext('2d',{alpha:false});
const pad=byId('pad'),knob=byId('knob'),action=byId('interact'),bubble=byId('bubble');
const sprite=document.createElement('canvas');
sprite.width=sprite.height=600;
let cat,design=null,headScale=1.34;
try{design=JSON.parse(sessionStorage.getItem('walkCat'))}catch{}
if(design?.d){
 byId('name').textContent=design.name;
 headScale+=(design.d.head-50)*.005;
}

// Paint a repeating, walkable meadow once. All marks are flat ground.
const grass=document.createElement('canvas'),T=512;
grass.width=grass.height=T;
function meadow(){
 const c=grass.getContext('2d');
 let seed=1728;
 function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)}
 function dot(x,y,w,h,color){
   c.fillStyle=color;
   c.fillRect(x,y,w,h)
 }
 const greens=['#648b54','#6d9456','#739956','#7b9f59','#80a45c','#87a75c'];
 const wave=v=>Math.sin(v*2*Math.PI/T);
 for(let y=0;y<T;y+=2)for(let x=0;x<T;x+=2){
   const v=wave(3*x+y)+wave(2*y-x)+.6*wave(7*y+4*x)+.24*wave(13*x-17*y);
   dot(x,y,2,2,greens[Math.min(5,Math.max(0,Math.floor(3+v+.25*rand(2))))]);
 }
 for(let n=0;n<6000;n++){
   const x=rand(T),y=rand(T);
   dot(x,y,1+rand(4),1,rand(2)?'#496f4736':'#c4ca713a');
 }
 for(let n=0;n<615;n++){
   const x=rand(T-9)+4,y=rand(T-9)+5;
   dot(x-3,y,6,1,'#466f46');
   for(let i=-2;i<=2;i+=2){
     const h=1+rand(3);
     dot(x+i,y-h,1,h,'#537e47');dot(x+i+Math.sign(i),y-h-1,1,2,'#a8bb60');
   }
   if(n%9===0){
     const color=['#ffdda0','#f4f0c9','#ffd36c'][rand(3)];
     dot(x-1,y-4,3,1,color);dot(x,y-5,1,3,color);dot(x,y-4,1,1,'#d19843');
   }
 }
 for(let n=0;n<115;n++){
   const x=rand(T),y=rand(T);
   dot(x,y,4,2,'#507546');dot(x+1,y-1,3,2,'#a5aa77');
 }
}
meadow();
const keys=new Set();
let pointer=null,stickX=0,stickY=0;
function moveStick(event){
 if(event.pointerId!==pointer)return;
 const rect=pad.getBoundingClientRect(),radius=rect.width*.32;
 const x=event.clientX-rect.left-rect.width/2,y=event.clientY-rect.top-rect.height/2;
 const len=Math.hypot(x,y),amount=Math.min(1,len/radius);
 const gain=Math.max(0,(amount-.1)/.9)/(len||1);
 stickX=x*gain;stickY=y*gain;
 const scale=Math.min(1,radius/(len||1));
 knob.style.transform='translate('+x*scale+'px,'+y*scale+'px)';
}
function release(event){
 if(event&&event.pointerId!==pointer)return;
 pointer=null;stickX=stickY=0;knob.style.transform='';
}
pad.onpointerdown=e=>{
 if(speaking||pointer!==null||e.button!==0)return;
 e.preventDefault();pointer=e.pointerId;pad.setPointerCapture(pointer);moveStick(e)
};
pad.onpointermove=moveStick;
pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=release;
function resetInput(){
 keys.clear();release();action.classList.remove('pressed')
}
window.addEventListener('blur',resetInput);
document.addEventListener('visibilitychange',resetInput);
window.addEventListener('pagehide',resetInput);
const movement=['ShiftLeft','ShiftRight','KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey)return;
 if(speaking){
   e.preventDefault();
   if(!e.repeat&&['KeyE','Space','Enter','Escape'].includes(e.code))conversation(false);
   return
 }
 if(movement.includes(e.code)){e.preventDefault();keys.add(e.code)}
 if(e.code==='KeyE'||e.code==='Space'&&e.target===document.body){
   e.preventDefault();if(!e.repeat)interact()
 }
});
window.addEventListener('keyup',e=>keys.delete(e.code));
let x=0,y=0,cameraX=0,cameraY=0,yaw=-32,last=0,painted=-Infinity;
const WALK=84,RUN=156,REST_DELAY=8,HOP_DURATION=.32;
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
let clip='Sit',time=0,fromPose,blend=1,meow=-Infinity;
let idle=0,hop=1,runTime=0,runWeight=0,running=false;
// A thumb travels through the walk range on its way to a running start.
let launchWindow=0,heldFor=0,peakSpeed=0;
function advancePose(dt,moving,speed,velocity){
 running=moving&&speed>=(running?.66:.74);
 const idleBeforeMove=idle;
 idle=moving?0:idle+dt;
 const next=moving?'Walk':idle>=REST_DELAY?'Rest':'Sit';
 if(next!==clip){
   // Start from what was actually on screen, even if the previous blend was interrupted.
   fromPose=cat.pose;
   if(moving){
     const settled=idleBeforeMove>.23||!hasMoved;
     hop=running&&settled?0:1;
     launchWindow=settled && !running && pointer!==null ? .24 : 0;
     heldFor=0;peakSpeed=0;
     hasMoved=true;
     runTime=0;
   }else{
     launchWindow=0;hop=1;runWeight=0;
   }
   clip=next;time=0;blend=0;painted=-Infinity;
 }
 if(launchWindow>0){
   if(pointer===null||speed<peakSpeed-.10)launchWindow=0;
   else if(running){
     hop=0;launchWindow=0;painted=-Infinity;
   }else{
     if(speed>peakSpeed+.025){peakSpeed=speed;heldFor=0}
     heldFor+=dt;
     // Holding a walking pace commits to a grounded start.
     launchWindow=heldFor>=.08?0:launchWindow-dt;
   }
 }
 const duration=clip==='Rest'?.72:moving?.13:1/6;
 blend=Math.min(1,blend+dt/duration);
 hop=Math.min(1,hop+dt/HOP_DURATION);
 const target=moving?smooth((speed-.62)/.22):0;
 runWeight+=(target-runWeight)*(1-Math.exp(-dt*22));
 time+=dt*(moving?Math.min(1.72,velocity/50):1);
 runTime+=dt*velocity/106;
 const label=moving?(running?'Running':'Walking'):clip==='Rest'?'Resting':'Idle';
 if(byId('state').textContent!==label)byId('state').textContent=label;
}
let hasMoved=false;
let step=0,side=3;
const prints=[];
// The two visitors stay in their original spots for this visit.
const talkMark=byId('talkMark'),reply=byId('reply'),dialogue=byId('conversation');
let talker,listener,replyAt=-Infinity,speaking=false,near=false;
const TALK_RANGE=44;
const pick=items=>items[Math.floor(Math.random()*items.length)];
const coats=[
 ['Calico','#fff0cc','#322632','#ea782c'],['Tuxedo','#302b37','#fff8e8','#aaaabe'],
 ['Tabby','#df9148','#693326','#ba6632'],['Marbled','#a2a6b0','#414253','#edeacd'],
 ['Colourpoint','#f2dcb6','#584143','#885f51'],['Tortie','#3b2b31','#dc702e','#f5be75'],
 ['Harlequin','#fff1da','#4a4249','#cb7235'],['Solid','#8495ac','#423031','#c58142']
];
function visitor(model,coat,x,y,yaw){
 const [style,base,ink,accent]=coat;
 const appearance={style,coat:base,ink,accent,mark:'#fff0cc',pattern:'Natural',
   eye:pick(['#bde77c','#f3bd4e','#81dcf5']),face:pick(['Kitten','Round','Wedge','Broad','Lynx']),
   floof:pick([25,50,75]),build:pick([35,50,65]),fur:pick([35,50,65]),
   ears:50,angle:50,paws:50,tail:50,plume:50,curve:'Full',toes:'Soft',earType:pick(['Pointed','Round'])};
 const image=document.createElement('canvas');
 image.width=image.height=600;
 const rig=Freddie(image,model);
 rig.update(appearance);
 const poses=[];
 // Reuse a small number of rendered frames instead of skinning three cats every tick.
 function frame(index){
   if(!poses[index]){
     const pose=document.createElement('canvas');pose.width=pose.height=120;
     const c=pose.getContext('2d');c.imageSmoothingEnabled=false;
     rig.draw({clip:'Sit',time:index===2?1.2:0,yaw,pitch:31,headScale:1.34,scale:128,
       cx:0,cy:.65,headLift:[15,18,14,37][index]});
     c.drawImage(image,0,0,120,120);poses[index]=pose;
   }
   return poses[index]
 }
 return {x,y,frame,rig,image}
}
function populate(model){
 const first=pick(coats),wide=field.height<255;
 talker=visitor(model,first,wide?-62:-45,wide?-12:-53,-34);
 listener=visitor(model,pick(coats.filter(c=>c!==first)),wide?62:45,wide?18:47,34);
 const name=pick(['Miso','Pandan','Taro','Kaya','Kopi','Sago'].filter(n=>n!==byId('name').textContent));
 byId('speakerName').textContent=name;
 talker.rig.draw({clip:'Sit',time:0,yaw:-18,pitch:10,headTurn:-10,scale:150,cx:0,cy:.8,headScale:1.34,headLift:12});
 const c=byId('speakerArt').getContext('2d');c.imageSmoothingEnabled=false;
 c.drawImage(talker.image,196,168,240,217,0,0,62,56);
 // Pixel lettering for the single test line. The canvas carries the text alternative.
 const letters=[[17,27,21,21,17,17,17],[0,0,14,17,31,16,15],[0,0,14,17,17,17,14],[0,0,17,17,21,21,10],[4,4,4,4,4,0,4]];
 const text=byId('words').getContext('2d');
 for(const offset of [1,0]){
   text.fillStyle=offset?'#09132a':'#fff4d0';
   letters.forEach((rows,i)=>rows.forEach((bits,j)=>{
     for(let k=0;k<5;k++)if(bits&(16>>k))text.fillRect(6*i+k+offset,j+offset,1,1);
   }))
 }
}
function nearby(){return talker&&Math.hypot(x-talker.x,y-talker.y)<=TALK_RANGE}
function conversation(open){
 speaking=open;resetInput();
 dialogue.hidden=!open;
 document.body.classList.toggle('speaking',open);
 if(open){
   meow=replyAt=-Infinity;bubble.hidden=reply.hidden=true;
   yaw=-Math.atan2(talker.x-x,talker.y-y)*180/Math.PI;
   dialogue.focus({preventScroll:true});
 }else action.focus({preventScroll:true});
}
dialogue.addEventListener('click',()=>conversation(false));
function interact(){
 if(speaking){conversation(false);return}
 if(!listener)return;
 if(nearby()){conversation(true);return}
 meow=performance.now();
 if(replyAt<meow)replyAt=meow+610;
 action.classList.add('pressed');
 bubble.hidden=false;
}
function place(el,px,py){
 el.style.left=px+'px';el.style.top=py+'px'
}
function actors(now,cx,cy,sx,sy){
 const kx=field.clientWidth/field.width,ky=field.clientHeight/field.height;
 const age=now-replyAt,answering=age>=0&&age<1050;
 if(near!==nearby()){
   near=nearby();action.classList.toggle('near',near);
   byId('verb').textContent=near?'Talk':'Interact';
 }
 const cast=[{x,y,body:sprite},talker,listener].sort((a,b)=>a.y-b.y);
 for(const actor of cast){
   if(actor.body){g.drawImage(sprite,sx-49,sy-61,98,98);continue}
   const px=Math.round(cx+actor.x-cameraX),py=Math.round(cy+actor.y-cameraY);
   const visible=px>-18&&px<field.width+18&&py>0&&py<field.height+38;
   const talks=actor===talker;
   if(visible){
     const phase=Math.floor(now/580+(talks?0:2))%4;
     const calling=talks?speaking:answering&&age<450;
     g.drawImage(actor.frame(calling?3:[0,1,0,2][phase]),px-49,py-61,98,98)
   }
   if(talks){
     talkMark.hidden=!visible||speaking;
     if(visible)place(talkMark,px*kx,Math.max(28,(py-43)*ky))
   }else{
     reply.hidden=!answering||speaking;
     if(answering){
       const left=Math.max(50,Math.min(field.clientWidth-50,px*kx));
       const top=Math.max(118,Math.min(field.clientHeight-140,(py-44)*ky));
       reply.classList.toggle('away',!visible);
       place(reply,left,top)
     }
   }
 }
}
action.addEventListener('pointerdown',e=>{if(e.button===0){e.preventDefault();interact()}});
action.addEventListener('click',e=>{if(!e.detail)interact()});
function resize(){
 resetInput();
 const scale=Math.max(1.8,Math.min(3.5,Math.min(field.clientWidth,field.clientHeight)/180));
 field.width=Math.round(field.clientWidth/scale);
 field.height=Math.round(field.clientHeight/scale);
 g.imageSmoothingEnabled=false;
}
new ResizeObserver(resize).observe(field);
resize();
function ground(cx,cy){
 const ox=Math.round(cx-cameraX),oy=Math.round(cy-cameraY);
 for(let i=ox%T-T;i<field.width;i+=T)
   for(let j=oy%T-T;j<field.height;j+=T)g.drawImage(grass,i,j);
 // A worn planting circle at spawn gives a reference for distance.
 if(ox<-65||oy<-50||ox>field.width+65||oy>field.height+50)return;
 g.save();g.translate(ox,oy);
 for(let i=0;i<32;i++){
   const a=i*Math.PI/16;
   const px=Math.round(50*Math.cos(a)),py=Math.round(32*Math.sin(a));
   const cardinal=i%8===0;
   g.fillStyle='#476c45';g.fillRect(px-3,py-1,7,4);
   g.fillStyle=cardinal?'#eed98d':'#aeb47c';g.fillRect(px-3,py-2,7,3);
   g.fillStyle=cardinal?'#997744':'#84966a';g.fillRect(px-2,py,5,1);
   if(cardinal){g.fillStyle='#f9e6a3';g.fillRect(px-1,py-4,3,7)}
 }
 g.restore()
}
const down=(a,b)=>Number(keys.has(a)||keys.has(b));
function tick(now){
 const dt=Math.min(.05,(now-last)/1000);last=now;
 let dx=stickX,dy=stickY;
 if(pointer===null){
   dx=down('ArrowRight','KeyD')-down('ArrowLeft','KeyA');
   dy=down('ArrowDown','KeyS')-down('ArrowUp','KeyW');
 }
 const mag=Math.hypot(dx,dy);
 // Keyboard walks by default. Touch reserves the outer travel for running.
 const speed=pointer===null&&mag?(down('ShiftLeft','ShiftRight')?1:.68):Math.min(1,mag);
 const velocity=speed<=.68?WALK*speed/.68:WALK+(RUN-WALK)*(speed-.68)/.32;
 const moving=speed>.001;
 if(moving){
   const distance=dt*velocity;
   dx/=mag;dy/=mag;
   x+=dx*distance;y+=dy*distance;
   for(const npc of [talker,listener]){
     const ax=x-npc.x,ay=y-npc.y,r=Math.hypot(ax,ay);
     if(r<29&&r>0){x=npc.x+ax*29/r;y=npc.y+ay*29/r}
   }
   const target=-Math.atan2(dx,dy)*180/Math.PI;
   const delta=((target-yaw+540)%360)-180;
   yaw+=Math.max(-dt*950,Math.min(dt*950,delta));
   yaw=((yaw+540)%360)-180;
   step+=distance;
   if(step>=11){
     step%=11;
     side=-side;
     prints.push({x:x-dx*10+dy*side,y:y-dy*10-dx*side,born:now});
   }
 }
 if(speaking)idle=0;
 advancePose(dt,moving,speed,velocity);
 const age=now-meow;
 if(now-painted>=1000/(hop<1?40:moving||blend<1||age<500?24:12)){
   const arc=4*hop*(1-hop);
   cat.draw({clip,time,fromPose,blend:clip==='Sit'?blend:smooth(blend),
     runWeight,runTime,hopWeight:smooth(hop*4)*smooth((1-hop)*3),hopTime:.28+.54*hop,
     lift:.16*arc,yaw,pitch:31,scale:128,cx:0,cy:.65,
     headScale,headLift:16+Math.max(0,1-age/370)*17});
   painted=now;
 }
 const w=field.width,h=field.height,cx=w/2,cy=h*.46;
 // Let the cat move slightly ahead of the camera before tracking.
 const ease=1-Math.exp(-dt*(4.6+runWeight*2));
 cameraX+=(x-cameraX)*ease;cameraY+=(y-cameraY)*ease;
 const sx=Math.round(cx+x-cameraX),sy=Math.round(cy+y-cameraY);
 ground(cx,cy);
 while(prints.length&&now-prints[0].born>1250)prints.shift();
 for(const p of prints){
   g.globalAlpha=.46*(1-(now-p.born)/1250);g.fillStyle='#324c33';
   g.fillRect(Math.round(cx+p.x-cameraX),Math.round(cy+p.y-cameraY),3,2)
 }
 g.globalAlpha=1;
 if(age<520){
   const r=12+age*.065;
   g.strokeStyle='rgba(255,239,173,'+(1-age/520)+')';
   g.beginPath();g.ellipse(sx,sy,r,r*.61,0,0,7);g.stroke()
 }
 if(age>=130)action.classList.remove('pressed');
 if(age<870){
   bubble.style.left=(sx/w*100)+'%';
   bubble.style.top=((sy-44-age*.006)/h*100)+'%';
 }else bubble.hidden=true;
 actors(now,cx,cy,sx,sy);
 requestAnimationFrame(tick)
}
async function start(){
 const response=await fetch('../freddie.glb');
 if(!response.ok)throw Error('Model unavailable');
 const model=await response.arrayBuffer();
 cat=Freddie(sprite,model);
 populate(model);
 if(design?.d)cat.update(design.d);
 cat.draw({clip:'Sit',time:0,yaw:0,pitch:9,scale:144,cx:0,cy:.8,headScale,headLift:10});
 const portrait=byId('portrait').getContext('2d');
 portrait.imageSmoothingEnabled=false;
 portrait.drawImage(sprite,184,140,232,232,0,0,48,48);
 byId('load').hidden=true;
 requestAnimationFrame(tick)
}
start().catch(err=>{byId('load').textContent='Could not load Freddie. Reload to retry.';console.error(err)});
