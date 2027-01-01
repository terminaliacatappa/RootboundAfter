(()=>{
'use strict';
const byId=id=>document.getElementById(id);
const field=byId('field'),g=field.getContext('2d',{alpha:false}),pad=byId('pad'),knob=byId('knob'),action=byId('interact');
const sprite=document.createElement('canvas');sprite.width=sprite.height=120;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const travel=(a,b,t)=>a+(b-a)*t;
const chapterKey='rootboundAfter.chapter.v1',profileKey='rootboundAfter.profile.v1';
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
let chosen=read(profileKey);
try{chosen=JSON.parse(sessionStorage.getItem('walkCat'))||chosen}catch{}
const hero={id:'hero',name:chosen?.name||'Freddie',species:'cat',design:{...catDefault,...chosen?.d},level:1,hp:36,maxHp:36,attack:10,defense:2,speed:14};
const headScale=1.34+(hero.design.head-50)*.005;
const guests=tutorialGuests(),foes=['mimosa','pandan','mimosa'];
const lastChapter=read(chapterKey);
let cat,camp,residents=[],player=hero,homes={},mode='loading',elapsed=0,then=0,noticeUntil=0,runtimeModules;
const sky=ascension(),meadow=estate(),battleArt=meadow.toDataURL();
const busy=()=>byId('guide').open||!byId('camp').hidden||!byId('battle').hidden;
let viewWidth,viewHeight;
function resize(){
 const w=field.clientWidth,h=field.clientHeight;
 viewWidth=w;viewHeight=h;
 const scale=Math.max(Math.max(w,h)/500,.90*Math.max(1.8,Math.min(3.5,Math.min(w,h)/180)));
 field.width=Math.min(500,Math.round(w/scale));field.height=Math.min(500,Math.round(h/scale));g.imageSmoothingEnabled=false;
 resetInput()
}
function stage(scene){
 mode=scene;elapsed=0;lastPoseTime=-1;resetInput();
 byId('title').hidden=scene!=='title';byId('roam').hidden=scene!=='park';
 byId('story').hidden=['title','battle','park'].includes(scene);
 byId('line').hidden=true;
 byId('skip').hidden=['wake','light'].includes(scene);
 if(scene==='park'){
   save(chapterKey,'park');refresh();
   notice(camp.hasRun()?'Camp  /  Resume expedition':residents.length?'Camp  /  Prepare an expedition':'Camp  /  Invite a companion',4500)
 }
}
function notice(msg,ms=1400){
 const hint=byId('hint');hint.textContent=msg;hint.hidden=false;
 noticeUntil=performance.now()+ms
}
function refresh(){
 if(!camp)return;
 player=camp.getHero();homes=camp.getHomes();
 const positions=[[192,277],[308,270],[154,323],[369,289],[209,364],[351,377],[255,344],[133,409],[284,327]];
 residents=camp.getResidents().map((unit,i)=>({unit,x:positions[i][0],y:positions[i][1]}));
 const portrait=byId('avatar').getContext('2d');portrait.clearRect(0,0,48,48);
 drawHero(portrait,player,24,46,40,'Sit',0,1)
}
function openCamp(section){
 if(mode!=='park'||busy())return;
 resetInput();byId('hint').hidden=true;camp.open(section)
}
function battle({party,enemies,onEnd,tutorial=false}){
 resetInput();
 const root=byId('battle');root.hidden=false;
 startBattle({root,party,enemies,tutorial,background:battleArt,onEnd:result=>{
   root.hidden=true;resetInput();onEnd(result)
 }})
}
function lesson(){
 stage('battle');
 battle({tutorial:true,party:[{...hero}],enemies:foes,onEnd:({won})=>{
   if(!won)return lesson();
   if(lastChapter!=='park')save(chapterKey,'coast');
   playAct('victory')
 }})
}
const preview=window.parent!==window&&location.search==='?preview';
let act='intro',page=0,pages=[],showWake=false;
function display(card){
 const actor={hero,...Object.fromEntries(guests.map(u=>[u.id,u]))}[card.portrait];
 const portrait=byId('portrait');
 portrait.hidden=!actor;
 if(actor){
   const c=portrait.getContext('2d');c.clearRect(0,0,100,88);
   drawHero(c,actor,50,85,68,'Sit',0,1);
 }
 const resolve=str=>str.replaceAll('{player}',()=>hero.name);
 byId('chapter').textContent=resolve(card.title)||actor?.name||'';
 byId('text').textContent=resolve(card.text);
 byId('line').hidden=false;
 byId('text').scrollTop=0;
}
function playAct(key){
 act=key;pages=openingStory[key];tell(0)
}
function finishAct(){
 if(act==='intro')return lesson();
 if(act==='victory')return stage('coast');
 enterPark()
}
function tell(i){
 page=i;
 if(i>=pages.length)return finishAct();
 const card=pages[i];
 if(mode!==card.scene)stage(card.scene);
 showWake=!preview&&act==='wake'&&i===0&&mode==='wake'&&elapsed<1.6;
 if(!showWake)display(card)
}
function notifyEditor(type){parent.postMessage({type},location.origin)}
function connectPreview(){
 byId('title').hidden=true;
 window.addEventListener('message',e=>{
   if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='card')return;
   const card=e.data.card;
   if(!card){mode='blank';byId('story').hidden=true;g.fillStyle='#101f24';g.fillRect(0,0,field.width,field.height);return}
   if(mode!==card.scene||e.data.restart)stage(card.scene);
   if(mode==='wake')elapsed=Math.max(elapsed,2);
   byId('skip').hidden=true;
   display(card)
 });
 notifyEditor('ready')
}
function startStory(replay=false){
 save(profileKey,{name:hero.name,d:hero.design});
 if(!replay&&lastChapter==='park')return enterPark();
 if(!replay&&lastChapter==='coast')return playAct('victory');
 playAct('intro')
}
function enterPark(){
 x=Park.spawn.x;y=Park.spawn.y;cameraX=x;cameraY=y;time=0;clip='Sit';idle=0;blend=1;
 stage('park')
}
byId('line').onclick=()=>preview?notifyEditor('advance'):tell(page+1);
byId('skip').onclick=()=>mode==='coast'?playAct('wake'):finishAct();
byId('begin').onclick=()=>startStory();
byId('replay').onclick=()=>startStory(true);
byId('ledger').onclick=()=>openCamp('camp');
byId('profile').onclick=()=>openCamp('roster');

function veil(amount,color='#050710'){
 g.save();g.globalAlpha=clamp(amount);g.fillStyle=color;g.fillRect(0,0,field.width,field.height);g.restore()
}
function backdrop(image,w,h,focus,scale,topColor,bottomColor){
 const width=Math.ceil(Math.max(w,h*.60)*scale);
 const left=Math.floor((w-width)/2),top=Math.floor((h-width)*focus);
 g.fillStyle=topColor;g.fillRect(0,0,w,h);
 g.fillStyle=bottomColor;g.fillRect(0,Math.max(0,top+width-1),w,h);
 g.drawImage(image,left,top,width,width);
 if(top>0){
   const grad=g.createLinearGradient(0,top,0,top+width*.17);
   grad.addColorStop(0,topColor);grad.addColorStop(1,'transparent');g.fillStyle=grad;g.fillRect(0,top,w,width*.17)
 }
 if(top+width<h){
   const bottom=top+width;
   const grad=g.createLinearGradient(0,bottom-width*.22,0,bottom);
   grad.addColorStop(0,'transparent');grad.addColorStop(1,bottomColor);g.fillStyle=grad;g.fillRect(0,bottom-width*.22,w,width*.22+1)
 }
}
function skyScene(w,h,t){
 const landscape=w>h*1.22;
 const dim=landscape?Math.min(h*1.03,w*.69):Math.min(w*1.01,h*.76);
 const left=landscape?w*.68-dim*.5:(w-dim)*.5;
 const top=landscape?(h-dim)/2:(h-dim)*(mode==='title'?.44:.17);
 g.fillStyle='#0b1f3b';g.fillRect(0,0,w,h);
 // The sky fades at the edges without stretching the tree.

 g.drawImage(sky,Math.round(left),Math.round(top),Math.ceil(dim),Math.ceil(dim));
 const fade=(x1,y1,x2,y2,color)=>{
   const v=g.createLinearGradient(x1,y1,x2,y2);v.addColorStop(0,color);v.addColorStop(1,'transparent');g.fillStyle=v;g.fillRect(0,0,w,h)
 };
 fade(0,top,0,top+dim*.072,'#0c2344');
 fade(0,top+dim,0,top+dim*.84,'#081829');
 if(left>0){fade(left,0,left+dim*.10,0,'#0c2344');fade(left+dim,0,left+dim*.90,0,'#0c2344')}
 for(let i=0;i<115;i++){
   const px=i*193.31%w,py=i*57.93%(top+dim*.59);
   const a=(Math.sin(t*1.5+i*31)+1)*.38;
   g.globalAlpha=a;g.fillStyle='#fff3bb';g.fillRect(Math.floor(px),Math.floor(py),1,1)
 }
 g.globalAlpha=1
}
function meadowScene(w,h,t){
 const danger=mode!=='peace',attack=mode==='attack';
 const center=w*.5,base=h*(w>h?.48:.50),size=Math.min(52,w*.165,h*.19);
 backdrop(meadow,w,h,.32,1,'#243e41','#10282b');
 for(let i=0;i<13;i++){
   const a=i*3.1+t,b=(i*31+t*5)%w;
   g.fillStyle=i%2?'#ffe6a4':'#fafbd7';
   g.fillRect(Math.floor(b),Math.floor(h*.35+i*4+Math.sin(a)*3),2,1)
 }
 const p=attack?1:danger?smooth(t/.8):0;
 const hx=center-p*size*1.37;
 if(danger){
   const enter=attack?1:smooth(t/1.6);
   foes.forEach((id,i)=>{
     const tx=center+size*(i===1?1.98:.92);
     drawUnrooted(g,id,travel(w+36,tx,enter),base+size*(i-1)*.76,size*1.16,t,-1)
   })
 }
 if(attack){
   const v=smooth(t/.9);
   guests.forEach((unit,i)=>drawHero(g,unit,travel(-size,hx+size*(i===1?1:.22),v),base+(i===1?.4:i-1)*size,size*.77,v<1?'Run':'Sit',t,1))
 }
 drawHero(g,hero,hx,base,size,danger?'Sit':'Rest',t,1);
 if(danger)veil(.08,'#620d00')
}
let lastPoseTime=-1,collapsePose;
function renderCat(o,t,rate=18){
 if(lastPoseTime<0||t-lastPoseTime>=1/rate){cat.draw(o);lastPoseTime=t}
}
function coastScene(w,h,t){
 const wake=mode==='wake';
 const progress=smooth((t-.3)/6);
 const zoom=wake?Math.min(500/w,500/h):Math.min(500/w,500/h,1.22);
 const width=Math.round(w*zoom),height=Math.round(h*zoom);
 const xx=wake?249:309-60*progress,yy=wake?211:352-141*progress;
 const left=clamp(250-width*.5,0,500-width),top=clamp(yy-height*(wake?.51:.61),0,500-height);
 const phase=t*6.2,limp=Math.max(0,Math.sin(phase)),collapse=smooth((t-6.2)/1.2);
 const pose=wake?'Rest':collapse>0?'Flop':'Walk';
 if(pose==='Walk')collapsePose=cat.pose;
 const flopTime=Math.min(cat.clips.Flop.dur-.001,Math.max(0,t-6.2));
 renderCat({clip:pose,time:wake?t:collapse?flopTime:t*.48+.034*Math.sin(phase),
  fromPose:pose==='Flop'?collapsePose:null,blend:smooth((t-6.2)/.28),
  yaw:wake?-38:travel(128,52,collapse),pitch:27,scale:128,cx:0,cy:.65,headScale,
  headLift:wake?5:-18-12*limp,lift:wake?0:-.052*limp*(1-collapse)},t);
 g.save();g.scale(w/width,h/height);
 Park.draw(g,left,top,width,height,t,[{x:xx,y:yy,draw(c,px,py){
   c.save();c.translate(px,py);c.rotate(wake?0:.075*limp*(1-collapse));
   c.drawImage(sprite,-49,-61,98,98);c.restore()
 }}]);
 g.restore();
 if(wake){
   veil(1-smooth(t/1.8),'#fff6cb');
   if(showWake&&t>1.6){showWake=false;display(pages[page])}
 }else{
   const edge=g.createRadialGradient(w*.5,h*.55,0,w*.5,h*.55,Math.hypot(w,h)*.55);
   edge.addColorStop(0,'transparent');edge.addColorStop(1,'rgba(16,3,10,'+(.42+progress*.53)+')');
   g.fillStyle=edge;g.fillRect(0,0,w,h);
   veil(Math.max(1-smooth(t/.8),smooth((t-7.35)/1.65)),'#000');
   if(t>9.55)stage('light')
 }
}
function lightScene(w,h,t){
 const swell=smooth((t-.55)/2.3)*.27-smooth((t-2.9)/1.25)*.16+smooth((t-4.1)/3.2);
 const cx=w/2,cy=h*.47,R=2+Math.hypot(w,h)*swell;
 g.fillStyle='#000';g.fillRect(0,0,w,h);
 if(t<.55)return;
 const v=g.createRadialGradient(cx,cy,0,cx,cy,R);
 for(const [stop,col] of [[0,'#fffde6'],[.06,'#ffedaa'],[.24,'#ed9c44'],[.52,'#a13c16'],[1,'#000']])v.addColorStop(stop,col);
 g.fillStyle=v;g.fillRect(0,0,w,h);
 for(let i=1;i<=86;i++){
   const angle=i*2.4+t*.09,r=R*(.11+.59*((i*.113+t*.094)%1));
   g.globalAlpha=(1+Math.sin(i*7+t*2))*.36;g.fillStyle='#fff6bf';
   g.fillRect(Math.floor(cx+Math.cos(angle)*r),Math.floor(cy+Math.sin(angle)*r),1,1)
 }
 g.globalAlpha=1;veil(smooth((t-5.5)/2.1),'#fff6cb');
 if(t>8.05)playAct('wake')
}
const keys=new Set();
let padBounds,pointer=null,stickX=0,stickY=0;
function moveStick(event){
 if(event.pointerId!==pointer)return;
 const rect=padBounds,radius=rect.width*.32;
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
 if(mode!=='park'||busy()||pointer!==null||e.button!==0)return;
 e.preventDefault();padBounds=pad.getBoundingClientRect();pointer=e.pointerId;pad.setPointerCapture(pointer);moveStick(e)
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
 if(busy()||e.altKey||e.ctrlKey||e.metaKey)return;
 if(mode==='park'&&movement.includes(e.code)){e.preventDefault();keys.add(e.code);return}
 if(!['KeyE','Space','Enter'].includes(e.code))return;
 if(e.target!==document.body&&e.target!==action&&e.code!=='KeyE')return;
 e.preventDefault();if(e.repeat)return;
 if(mode==='park')interact();
 else if(mode==='title'&&!preview)byId('begin').click();
 else if(!byId('line').hidden)byId('line').click()
});
window.addEventListener('keyup',e=>keys.delete(e.code));
let x=0,y=0,cameraX=0,cameraY=0,yaw=-32,painted=-Infinity;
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
   fromPose=parkPose||cat.pose;
   if(moving){
     const settled=idleBeforeMove>.23||!hasMoved;
     hop=running&&settled?0:1;
     launchWindow=settled && !running && pointer!==null ? .32 : 0;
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
     launchWindow=heldFor>=.12?0:launchWindow-dt;
   }
 }
 const duration=clip==='Rest'?.72:moving?.13:1/6;
 blend=Math.min(1,blend+dt/duration);
 hop=Math.min(1,hop+dt/HOP_DURATION);
 const target=moving?smooth((speed-.62)/.22):0;
 runWeight+=(target-runWeight)*(1-Math.exp(-dt*22));
 time+=dt*(moving?Math.min(1.72,velocity/50):1);
 runTime+=dt*velocity/106;
}
let hasMoved=false;
const down=(a,b)=>Number(keys.has(a)||keys.has(b));
function nearStation(){return Park.stations.find(s=>Math.hypot(x-s.x,y-s.y)<=46)}
const species=[
 ['Ketapang','Terminalia catappa','Look along each tier. The broad paddle-shaped leaves gather at the branch tips. Older leaves turn yellow or red before falling.'],
 ['Mengkuang laut','Pandanus tectorius','Follow the trunk down to the supporting roots. Above them, long narrow leaves spiral out from the growing tips.',62,422,155],
 ['Sea lettuce','Scaevola taccada','Look for fleshy leaves, small white fruits and flowers shaped like half a fan.',425,459,115],
 ['Tapak kuda','Ipomoea pes-caprae','Trace the runners across the sand. Each notched leaf resembles a hoof. The flowers open into pink trumpets.',117,478,78]
];
let specimen=0,rotation=0;
function identify(i){
 specimen=(i+species.length)%species.length;
 const [name,latin,traits,cx,cy,width]=species[specimen];
 byId('common').textContent=name;byId('latin').textContent=latin;byId('traits').textContent=traits;
 byId('turn').hidden=!!specimen;
 const c=byId('specimen').getContext('2d');
 c.imageSmoothingEnabled=false;c.fillStyle='#8ab9b3';c.fillRect(0,0,300,210);
 if(!specimen)drawKetapang(c,150,196,.96,false,rotation);
 else c.drawImage(Park.image,clamp(Math.round(cx-width/2),0,500-width),clamp(Math.round(cy-width*.35),0,500-Math.round(width*.7)),width,Math.round(width*.7),0,0,300,210)
}
byId('previous').onclick=()=>identify(specimen-1);
byId('forward').onclick=()=>identify(specimen+1);
byId('turn').onclick=()=>{rotation+=Math.PI/5;identify(0)};
const nearTree=()=>Math.hypot(x-249,y-209)<42;
function interact(){
 if(busy()||mode!=='park')return;
 const s=nearStation();
 if(s)return openCamp(s.id);
 if(nearTree()){resetInput();identify(0);byId('guide').showModal();return}
 meow=performance.now();notice('Meow!',850)
}
action.onclick=interact;
const tags=Park.stations.map(s=>{
 const el=document.createElement('span');el.textContent=s.label;byId('tags').appendChild(el);
 return el
});
// Allow just one outstanding pose. Slow renders must never queue old input.
let worker,inFlight=false,parkBitmap,parkPose;
function localPoses(){
 worker?.terminate();worker=null;inFlight=false;
 parkBitmap?.close();parkBitmap=parkPose=null;painted=-Infinity;
}
function startRenderer(buffer){
 if(!window.Worker||!window.OffscreenCanvas)return;
 try{
   worker=new Worker('pose-worker.js');
   worker.onerror=worker.onmessageerror=localPoses;
   worker.onmessage=({data})=>{
     parkBitmap?.close();parkBitmap=data.bitmap;parkPose=data.pose;inFlight=false;
   };
   // Warm the park's first pose while the title is visible.
   worker.postMessage({buffer,design:hero.design,initial:{
     clip:'Sit',time:0,yaw,pitch:31,scale:128,cx:0,cy:.65,headScale,headLift:16
   }});
 }catch{localPoses()}
}
function roam(now,dt){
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
   ({x,y}=Park.move(x,y,dx*distance,dy*distance));
   const target=-Math.atan2(dx,dy)*180/Math.PI;
   const delta=((target-yaw+540)%360)-180;
   yaw+=Math.max(-dt*950,Math.min(dt*950,delta));
   yaw=((yaw+540)%360)-180;
 }
 advancePose(dt,moving,speed,velocity);
 const age=now-meow;
 const period=1000/(hop<1||moving||blend<1||age<500?30:12);
 if(!inFlight&&now-painted>=period-.5){
   const arc=4*hop*(1-hop);
   const options={clip,time,fromPose:blend<1?fromPose:null,blend:clip==='Sit'?blend:smooth(blend),
     runWeight,runTime,hopWeight:smooth(hop*4)*smooth((1-hop)*3),hopTime:.28+.54*hop,
     lift:.16*arc,yaw,pitch:31,scale:128,cx:0,cy:.65,
     headScale,headLift:16+Math.max(0,1-age/370)*17};
   if(parkBitmap){
     inFlight=true;worker.postMessage(options);
   }else cat.draw(options);
   painted=Number.isFinite(painted)&&now-painted<period*1.5?painted+period:now;
 }
 const w=field.width,h=field.height,cx=w/2,cy=h*.46;
 // Let the cat move slightly ahead of the camera before tracking.
 const ease=1-Math.exp(-dt*(4.6+runWeight*2));
 cameraX+=(x-cameraX)*ease;cameraY+=(y-cameraY)*ease;
 const left=clamp(Math.round(cameraX-cx),0,500-w);
 const top=clamp(Math.round(cameraY-cy),0,500-Math.ceil(h*.70));
 const visible=Math.min(h,500-top);
 const actors=residents.map(({unit,x,y},i)=>({x,y,draw(c,px,py){
   if(px>=-30&&px<w+30&&py>=0&&py<h+40)drawHero(c,unit,px,py,32,'Sit',now*.001+i*.6,x<249?1:-1)
 }}));
 actors.push({x,y,draw(c,px,py){
   c.drawImage(parkBitmap||sprite,px-49,py-61,98,98);
   const turn=-Math.sin(yaw*Math.PI/180);
   wear(c,player.cosmetic,px+6*turn,py-14-4*Math.sin(hop*Math.PI),35,turn<0?-1:1);
   if(age<520){
     const radius=12+age*.065;
     c.strokeStyle='rgba(255,239,173,'+(1-age/520)+')';
     c.beginPath();c.ellipse(px,py,radius,radius*.61,0,0,7);c.stroke()
   }
 }});
 Park.draw(g,left,top,w,visible,now*.001,actors,{homes});
 if(visible<h){
   // Fade the shore into shade behind the controls at the map edge.
   const grad=g.createLinearGradient(0,visible-24,0,h);
   grad.addColorStop(0,'transparent');grad.addColorStop(24/(h-visible+24),'#112d26');grad.addColorStop(1,'#091f20');
   g.fillStyle=grad;g.fillRect(0,visible-24,w,h-visible+24)
 }
 const target=nearStation();
 action.classList.toggle('near',!!target||nearTree());
 const verb=byId('verb'),label=target?'Open':nearTree()?'Flora':'Meow';
 if(verb.textContent!==label)verb.textContent=label;
 Park.stations.forEach((s,i)=>{
   const el=tags[i],px=s.x-left,py=s.y-top-(homes[s.id]===0?30:s.height)-4;
   const hidden=px<12||px>w-12||py<28||py>h*.85||(Math.abs(s.x-x)<32&&Math.abs(y-top-py-15)<28);
   if(el.hidden!==hidden)el.hidden=hidden;
   if(hidden)return;
   el.style.transform='translate3d('+Math.round(clamp(px/w,.16,.84)*viewWidth)+'px,'+Math.round(py/h*viewHeight)+'px,0) translate(-50%,-100%)';
   el.classList.toggle('active',target===s)
 });
 if(now>noticeUntil&&!byId('hint').hidden)byId('hint').hidden=true
}
function frame(now){
 const dt=Math.max(0,Math.min(.07,(now-then)*.001));then=now;
 if(!busy()){
   elapsed+=dt;
   const w=field.width,h=field.height;
   if(mode==='park')roam(now,dt);
   else if(mode==='title'||mode==='sky')skyScene(w,h,elapsed);
   else if(mode==='coast'||mode==='wake')coastScene(w,h,elapsed);
   else if(mode==='light')lightScene(w,h,elapsed);
   else if(mode!=='battle'&&mode!=='blank')meadowScene(w,h,elapsed)
 }
 requestAnimationFrame(frame)
}
async function boot(){
 const res=await fetch('../freddie.glb');
 if(!res.ok)throw Error('Model not found');
 const buffer=await res.arrayBuffer();
 prepareActors(buffer);cat=Freddie(sprite,buffer);cat.update(hero.design);
 if(preview){
   resize();new ResizeObserver(resize).observe(field);
   mode='blank';connectPreview();requestAnimationFrame(frame);return
 }
 startRenderer(buffer);
 runtimeModules=await import('./boot-modules.mjs');
 if(runtimeDevOptIn()){
   const ownership=await import('./camp-runtime.mjs');
   await ownership.startPlayableRuntime({
     enabled:true,
     preview:false,
     embedded:window.parent!==window,
     hero:{name:hero.name,design:hero.design},
     document,
     window
   });
   byId('heroName').textContent=hero.name;
   byId('begin').textContent='Diagnostic';
   byId('begin').disabled=true;byId('replay').hidden=true;
   resize();new ResizeObserver(resize).observe(field);
   stage('title');requestAnimationFrame(frame);return
 }
 camp=createCamp({root:byId('camp'),hero,battle,refresh});refresh();
 byId('heroName').textContent=hero.name;
 byId('begin').textContent=lastChapter?'Continue':'Begin';
 byId('begin').disabled=false;byId('replay').hidden=!lastChapter;
 resize();new ResizeObserver(resize).observe(field);
 stage('title');requestAnimationFrame(frame)
}
function runtimeDevOptIn(){
 try{if(new URLSearchParams(location.search).get('ra04g')==='1')return true}catch{}
 try{if(sessionStorage.getItem('rootboundAfter.ra04g.dev')==='1')return true}catch{}
 return false
}
boot().catch(e=>{byId('error').hidden=false;console.error(e)})
})();
