import {W,H,road,trails,spawn,sites,nearby,clamp,follow,move,view} from './world.mjs';
import {landscape} from './landscape.mjs';
import {createMotion} from '../ra-04l/park.mjs';
const $=id=>document.getElementById(id);
const screen=$('world'),g=screen.getContext('2d'),panel=document.querySelector('dialog');
const p={...spawn},cam={x:0,y:0},keys=new Set(),visited=new Set();
let pointer=null,u=0,v=0,last=0,time=0,yaw=-30,ready=false;
const stick=$('stick');
function reset(){keys.clear();pointer=null;u=v=0;stick.hidden=true}
function resize(){
 const {width,height}=view(screen.clientWidth,screen.clientHeight);
 screen.width=width;screen.height=height;g.imageSmoothingEnabled=false;
 follow(cam,p,width,height,1);
}
function show(map){
 const i=nearby(p);
 if(!ready||panel.open||(!map&&i<0))return;
 reset();
 if(!map)visited.add(i);
 $('title').textContent=map?'Mount Serapong':sites[i][2];
 $('chart').hidden=!map;
 $('note').textContent=map?visited.size+' / '+sites.length+' landmarks inspected. Follow the road north to the harbour.':sites[i][3];
 if(map){
  const c=$('chart').getContext('2d');
  c.fillStyle='#123730';c.fillRect(0,0,264,452);
  c.fillStyle='#296962';c.fillRect(0,0,264,44);
  for(let j=0;j<27;j++){
   c.fillStyle='#49877b';c.fillRect(j*41%250,5+j*11%36,10,1);
  }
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
  c.fillStyle='#f47d36';c.strokeStyle='#fff2bd';c.lineWidth=2;c.beginPath();c.arc(p.x/5,p.y/5,6,0,7);c.fill();c.stroke();
 }
 panel.showModal();
}
$('map').onclick=()=>show(true);
$('inspect').onclick=()=>show(false);
$('close').onclick=()=>panel.close();
screen.onpointerdown=e=>{
 if(pointer||e.button||panel.open)return;
 pointer=e;screen.setPointerCapture(e.pointerId);stick.hidden=false;
 stick.style.left=e.clientX+'px';stick.style.top=e.clientY+'px';
 stick.firstElementChild.style.transform='none';
};
screen.onpointermove=e=>{
 if(pointer?.pointerId!==e.pointerId)return;
 const dx=e.clientX-pointer.clientX,dy=e.clientY-pointer.clientY,d=Math.hypot(dx,dy);
 const s=clamp((d-3)/38,0,1)/(d||1);
 u=dx*s;v=dy*s;stick.firstElementChild.style.transform='translate('+u*28+'px,'+v*28+'px)';
};
screen.onpointerup=screen.onpointercancel=screen.onlostpointercapture=e=>{if(pointer?.pointerId===e.pointerId)reset()};
window.onkeydown=e=>{
 if(panel.open)return;
 if(!e.repeat&&e.code==='KeyM')show(true);
 if(!e.repeat&&e.code==='KeyE')show(false);
 if(e.code.startsWith('Arrow'))e.preventDefault();
 keys.add(e.code);
};
window.onkeyup=e=>keys.delete(e.code);
window.onblur=reset;document.onvisibilitychange=reset;window.onresize=resize;
async function boot(){
 const res=await fetch('../../freddie.glb');
 if(!res.ok)throw Error('model unavailable');
 const sprite=document.createElement('canvas');sprite.width=sprite.height=120;
 const cat=Freddie(sprite,await res.arrayBuffer());cat.update(catDefault);
 const motion=createMotion(cat),{base,items,blocks}=landscape();
 const down=(a,b)=>Number(keys.has(a)||keys.has(b));
 ready=true;resize();reset();
 $('hint').textContent='Drag to walk · Pull farther to run';
 function frame(now){
  requestAnimationFrame(frame);
  if(panel.open||document.hidden){last=now;return}
  if(now-last<15)return;
  const dt=Math.min(.07,(now-last)/1000);last=now;time+=dt;
  const dx=pointer?u:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
  const dy=pointer?v:down('KeyS','ArrowDown')-down('KeyW','ArrowUp');
  const len=Math.hypot(dx,dy);
  const speed=pointer?Math.min(1,len):len?down('ShiftLeft','ShiftRight')?1:.68:0;
  const {pose}=motion(dt,speed,!!pointer);
  if(speed){
   const dist=dt*(speed<=.68?120*speed/.68:120+96*(speed-.68)/.32)/len;
   move(p,dist*dx,dist*dy,blocks);
   const angle=-Math.atan2(dx,dy)*180/Math.PI;
   yaw=(yaw+clamp(((angle-yaw)%360+540)%360-180,-dt*950,dt*950))%360;
  }
  pose.time*=1.4;pose.runTime*=1.4;
  const w=screen.width,h=screen.height;
  follow(cam,p,w,h,dt);
  const x=Math.round(cam.x),y=Math.round(cam.y);
  g.drawImage(base,x,y,w,h,0,0,w,h);
  cat.draw({...pose,yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
  function hero(){
   const a=Math.round(p.x)-x,b=Math.round(p.y)-y;
   g.fillStyle='#11251d77';g.beginPath();g.ellipse(a,b,17,6,0,0,7);g.fill();
   g.drawImage(sprite,a-49,b-61,98,98);
  }
  let drawn=false;
  for(const item of items){
   const {tile,foot}=item,left=item.x-x-tile.width/2,top=item.y-y-foot;
   if(left>w||left+tile.width<0||top>h||top+tile.height<0)continue;
   if(!drawn&&item.y>p.y){hero();drawn=true}
   if(drawn&&p.y>item.y-foot-10&&Math.abs(item.x-p.x)<tile.width*.47)g.globalAlpha=.36;
   g.drawImage(tile,left,top);g.globalAlpha=1;
  }
  if(!drawn)hero();
  for(let j=0;j<30;j++){
   const phase=time*(.18+j%5*.04)+j*27;
   const a=Math.round((j*173+time*10+14*Math.sin(phase*2)-x*.6+2000)%(w+30))-15;
   const b=Math.round((j*43+time*13-y*.65+2400)%(h+20))-10;
   g.fillStyle=j%3?'#fff3a878':'#ffe175be';g.fillRect(a,b,1+Math.round(Math.abs(Math.cos(phase))*2),1);
  }
  const i=nearby(p);
  $('inspect').hidden=i<0;
  $('hint').hidden=time>5||i>=0||!!pointer;
  const name=i>=0?sites[i][2]:p.y<460?'Harbour ridge':p.x<440?'Barracks trail':p.x>890?'Eastern track':'The old footpath';
  if($('place').textContent!==name)$('place').textContent=name;
 }
 requestAnimationFrame(frame);
}
boot().catch(e=>{console.error(e);$('hint').textContent='Trail unavailable · Tap to retry';$('hint').style.pointerEvents='auto';$('hint').onclick=()=>location.reload()});
