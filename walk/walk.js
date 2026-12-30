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
 if(pointer!==null||e.button!==0)return;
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
const movement=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey)return;
 if(movement.includes(e.code)){e.preventDefault();keys.add(e.code)}
 if(e.code==='KeyE'||e.code==='Space'&&e.target===document.body){
   e.preventDefault();if(!e.repeat)interact()
 }
});
window.addEventListener('keyup',e=>keys.delete(e.code));
let x=0,y=0,cameraX=0,cameraY=0,yaw=-32,last=0,painted=-Infinity;
let clip='Sit',time=0,from,fromTime,blend=1,meow=-Infinity;
let step=0,side=3;
const prints=[];
function interact(){
 meow=performance.now();
 action.classList.add('pressed');
 bubble.hidden=false;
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
 const mag=Math.hypot(dx,dy),speed=Math.min(1,mag);
 const moving=speed>.001;
 if(moving){
   const distance=dt*52*speed;
   dx/=mag;dy/=mag;
   x+=dx*distance;y+=dy*distance;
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
 const next=moving?'Walk':'Sit';
 if(clip!==next){
   from=clip;fromTime=time;clip=next;time=0;blend=0;painted=-Infinity;
   byId('state').textContent=moving?'Walking':'Idle'
 }
 blend=Math.min(1,blend+dt*6);
 time+=dt*(moving?speed*1.05:1);
 const age=now-meow;
 if(now-painted>=1000/(moving||blend<1||age<500?24:12)){
   cat.draw({clip,time,from,fromTime,blend,yaw,pitch:31,scale:128,cx:0,cy:.65,
     headScale,headLift:16+Math.max(0,1-age/370)*17});
   painted=now;
 }
 const w=field.width,h=field.height,cx=w/2,cy=h*.46;
 // Let the cat move slightly ahead of the camera before tracking.
 const ease=1-Math.exp(-dt*4.6);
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
 g.drawImage(sprite,sx-49,sy-61,98,98);
 requestAnimationFrame(tick)
}
async function start(){
 const response=await fetch('../freddie.glb');
 if(!response.ok)throw Error('Model unavailable');
 cat=Freddie(sprite,await response.arrayBuffer());
 if(design?.d)cat.update(design.d);
 cat.draw({clip:'Sit',time:0,yaw:0,pitch:9,scale:144,cx:0,cy:.8,headScale,headLift:10});
 const portrait=byId('portrait').getContext('2d');
 portrait.imageSmoothingEnabled=false;
 portrait.drawImage(sprite,184,140,232,232,0,0,48,48);
 byId('load').hidden=true;
 requestAnimationFrame(tick)
}
start().catch(err=>{byId('load').textContent='Could not load Freddie. Reload to retry.';console.error(err)});
