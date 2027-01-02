import {freeStrike} from '../ra-07d/strike.mjs';
import {swingPose} from '../ra-07j/anim.mjs';
import {closest,smallTalk} from '../ra-06c/dialogue.mjs';
import {makeTalk} from '../ra-06c/talk.mjs';
import {settlementDetails} from '../ra-06b/settlement.mjs';
import {createResidents,drawResident} from '../ra-06a/residents.mjs';
// Match the original game/play/game.js walk, sprint and launch transitions.
export function createMotion(cat) {
  const WALK=84,RUN=156,REST_DELAY=8,HOP_DURATION=.32;
  const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
  let clip='Sit',time=0,fromPose,blend=1;
  let idle=0,hop=1,runTime=0,runWeight=0,running=false;
  // A thumb travels through the walk range on its way to a running start.
  let launchWindow=0,heldFor=0,peakSpeed=0;
  function advancePose(dt,moving,speed,velocity,touch){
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
       launchWindow=settled && !running && touch ? .32 : 0;
       heldFor=0;peakSpeed=0;
       hasMoved=true;
       runTime=0;
     }else{
       launchWindow=0;hop=1;runWeight=0;
     }
     clip=next;time=0;blend=0;
   }
   if(launchWindow>0){
     if(!touch||speed<peakSpeed-.10)launchWindow=0;
     else if(running){
       hop=0;launchWindow=0;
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
  return function update(dt,speed,touch=false) {
    const velocity=speed<=.68?WALK*speed/.68:WALK+(RUN-WALK)*(speed-.68)/.32;
    advancePose(dt,speed>.001,speed,velocity,touch);
    return {
      velocity, hop,
      pose:{
        clip,time,fromPose:blend<1?fromPose:null,blend:clip==='Sit'?blend:smooth(blend),
        runWeight,runTime,hopWeight:smooth(hop*4)*smooth((1-hop)*3),
        hopTime:.28+.54*hop,lift:.16*4*hop*(1-hop)
      }
    };
  };
}

// The park is a view of committed camp data. All mutations stay inside camp.
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
export function createPark(root,camp,buffer,sync,getSave=()=>null) {
  const village=createResidents(Park.move);
  let camera,approach=null;
  const chatter=smallTalk();
  const talk=makeTalk((section,id)=>{reset();camp.open(section,id);sync()});
  function speak(a){
    if(!running||!a||talk.open)return;
    reset();
    a.dir=x<a.x?-1:1;
    talk.show(a,getSave());
  }
  const field = root.querySelector('canvas'), ctx = field.getContext('2d');
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 120;
  const cat = Freddie(sprite,buffer);
  const action = root.querySelector('#park-action'), hint = root.querySelector('#park-hint');
  const stick = root.querySelector('#park-stick');
  let {x,y} = Park.spawn, cameraX=x, cameraY=y, yaw=-35;
  const motion=createMotion(cat);
  let animation, running=false, details, homes, player, residents, last=0, pointer=null, dx=0, dy=0, path=[];
  const keys=new Set();
  function reset(){
    approach=null;pointer=null; dx=dy=0; keys.clear(); path=[]; stick.hidden=true;
  }
  function nearby(){return Park.stations.find(s=>Math.hypot(s.x-x,s.y-y)<=46)}
  function visit(){
    const station=nearby();
    if(!running || !station)return;
    reset(); camp.open(station.id); sync();
  }
  function interact(){
    const a=closest(residents,x,y);
    if(a)speak(a);else visit();
  }
  action.onclick=interact;
  const attack=root.querySelector('#park-attack');
  let attackPointer=null,pressed=false,swing=null,clock=0;
  function clearAttack(){attackPointer=null;pressed=false;swing=null;clock=0}
  attack.onpointerdown=e=>{
    if(!running||talk.open||e.button!==0||attackPointer!==null)return;
    attackPointer=e.pointerId;
    attack.setPointerCapture(e.pointerId);
    pressed=true;
    e.preventDefault();
  };
  attack.onpointerup=attack.onpointercancel=attack.onlostpointercapture=e=>{
    if(e.pointerId===attackPointer)attackPointer=null;
  };
  attack.onclick=e=>{if(!e.detail&&running&&!talk.open)pressed=true};
  attack.addEventListener('touchend',e=>e.preventDefault(),{passive:false});
  window.addEventListener('blur',clearAttack);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearAttack()});
  const signs=Park.stations.map(s=>{
    const sign=document.createElement('button'), label=document.createElement('span');
    label.textContent=s.label;
    sign.append(label); sign.className='park-sign';
    root.querySelector('#park-labels').append(sign);
    sign.onclick=()=>{
      if(nearby()===s)return visit();
      reset();
      // Approach from the clear path between the two rows of buildings.
      path=[{x,y:316},{x:s.x,y:316},{x:s.x,y:s.y+(s.y<316?28:-29)}];
    };
    return sign;
  });
  field.onpointerdown=e=>{
    if(pointer || e.button!==0)return;
    reset(); pointer=e; field.setPointerCapture(e.pointerId);
    stick.style.left=e.clientX+'px';stick.style.top=e.clientY+'px';stick.hidden=false;
    stick.firstElementChild.style.transform='none';
  };
  field.onpointermove=e=>{
    if(e.pointerId!==pointer?.pointerId)return;
    const a=e.clientX-pointer.clientX,b=e.clientY-pointer.clientY;
    const length=Math.max(46,Math.hypot(a,b));
    const gain=Math.max(0,(Math.hypot(a,b)/length-.1)/.9)/(Math.hypot(a,b)||1);
    dx=a*gain;dy=b*gain;
    stick.firstElementChild.style.transform='translate('+dx*28+'px,'+dy*28+'px)';
  };
  field.onpointerup=e=>{
    if(pointer?.pointerId!==e.pointerId)return;
    if(camera&&Math.hypot(e.clientX-pointer.clientX,e.clientY-pointer.clientY)<8){
      const r=field.getBoundingClientRect();
      const px=(e.clientX-r.left)*field.width/r.width+camera.left;
      const py=(e.clientY-r.top)*field.height/r.height+camera.top;
      const hit=residents.filter(a=>Math.hypot(a.x-px,a.y-16-py)<23).sort((a,b)=>b.y-a.y)[0];
      if(hit){
        reset();
        if(Math.hypot(x-hit.x,y-hit.y)<49)return speak(hit);
        hit.label=2;
        approach=hit;
        path=[{x:hit.x,y:hit.y}];
        return;
      }
    }
    reset();
  };
  field.onpointercancel=field.onlostpointercapture=e=>{if(pointer?.pointerId===e.pointerId)reset()};
  window.addEventListener('blur',reset);
  window.addEventListener('keydown',e=>{
    if(!running||talk.open)return;
    if(e.code==='Space'&&e.target!==action){e.preventDefault();if(!e.repeat)pressed=true;keys.add('Space');return}
    if(e.code.startsWith('Shift'))keys.add(e.code);
    if(e.code==='KeyE' || (e.code==='Enter' && e.target===document.body)){if(!e.repeat)interact();return}
    if(/^(Arrow(Left|Right|Up|Down)|Key[WASD])$/.test(e.code)){
      e.preventDefault();approach=null;path=[];keys.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  const down=(a,b)=>Number(keys.has(a)||keys.has(b));
  function frame(now){
    if(!running)return;
    animation=requestAnimationFrame(frame);
    if(talk.open){clearAttack();last=now;return}
    if(approach&&Math.hypot(x-approach.x,y-approach.y)<43)return speak(approach);
    if(now-last<32)return;
    const dt=Math.min(.08,(now-last)/1000); last=now;
    const touch=pointer!==null;
    let u=touch?dx:down('ArrowRight','KeyD')-down('ArrowLeft','KeyA');
    let v=touch?dy:down('ArrowDown','KeyS')-down('ArrowUp','KeyW');
    if(path.length){u=path[0].x-x;v=path[0].y-y}
    const mag=Math.hypot(u,v);
    const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');
    const speed=touch?Math.min(1,mag):mag===0?0:sprint&&!path.length?1:.68;
    const moving=speed>.001;
    const {velocity,hop,pose}=motion(dt,speed,touch);
    const step=Math.min(dt*velocity,path.length?mag:Infinity);
    if(moving){
      const prevX=x, prevY=y;
      const distance=step/mag;
      ({x,y}=Park.move(x,y,u*distance,v*distance));
      if(path.length && Math.hypot(x-prevX,y-prevY)<.01){path=[];approach=null}
      const target=-Math.atan2(u,v)*180/Math.PI;
      yaw+=clamp(((target-yaw)%360+540)%360-180,-dt*950,dt*950);
      yaw%=360;
    }
    if(path.length && Math.hypot(path[0].x-x,path[0].y-y)<2){
      path.shift();
      if(!path.length && nearby())return visit();
    }
    const scale=Math.max(root.clientWidth/500,root.clientHeight/500,Math.min(root.clientWidth,root.clientHeight)/262);
    const w=Math.round(root.clientWidth/scale),h=Math.round(root.clientHeight/scale);
    if(field.width!==w||field.height!==h){field.width=w;field.height=h;ctx.imageSmoothingEnabled=false}
    cameraX+=(x-cameraX)*(1-Math.exp(-dt*(4.6+pose.runWeight*2)));cameraY+=(y-cameraY)*(1-Math.exp(-dt*(4.6+pose.runWeight*2)));
    const left=clamp(Math.round(cameraX-w/2),0,500-w);
    const top=clamp(Math.round(cameraY-h*.48),0,500-Math.ceil(h*.72));
    const visible=Math.min(h,500-top);
    camera={left,top};
    chatter(residents,dt);
    village.step(dt,{x,y},Date.now(),approach);
    clock+=dt*60;
    const radians=yaw*Math.PI/180;
    while(clock>=1){
      const step=freeStrike(swing,{id:'hero',x,y,radius:12,speed:14,
        facingX:-Math.sin(radians),facingY:Math.cos(radians)},pressed||attackPointer!==null||keys.has('Space'));
      swing=step.swing;pressed=false;clock--;
      for(const event of step.events){
        if(event.type==='strike-contact')root.dispatchEvent(new CustomEvent('strike-contact',{detail:event}));
      }
    }
    const swat=swing&&swingPose({start:0,miss:swing.age>=10},swing.age,cat.clips.Swat?.dur||.4,
      matchMedia('(prefers-reduced-motion: reduce)').matches);
    const strikePose=swat?{clip:'Swat',time:swat.time,fromPose:cat.pose,blend:Math.min(1,.32+swing.age*.17)}:pose;
    cat.draw({...strikePose,yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
    Park.draw(ctx,left,top,w,visible,now/1000,[...residents,{x,y,draw(c,a,b){
      if(swat){
        a+=Math.round(swing.facingX*swat.reach);
        b+=Math.round(swing.facingY*swat.reach);
      }
      c.drawImage(sprite,a-49,b-61,98,98);
      const turn=-Math.sin(yaw*Math.PI/180);
      wear(c,player.cosmetic,a+6*turn,b-14-4*Math.sin(hop*Math.PI),35,turn<0?-1:1);
    }}],{homes,...details});
    if(visible<h){
      const fade=ctx.createLinearGradient(0,visible-24,0,h);
      fade.addColorStop(0,'transparent');fade.addColorStop(24/(h-visible+24),'#112d26');fade.addColorStop(1,'#091f20');
      ctx.fillStyle=fade;ctx.fillRect(0,visible-24,w,h-visible+24);
    }
    const station=nearby();
    signs.forEach((sign,i)=>{
      const s=Park.stations[i],a=s.x-left,b=s.y-top-(homes[s.id]===0?30:s.height)-10;
      sign.hidden=a<0||a>w||b*scale<80||b*scale>root.clientHeight-88;
      sign.style.left=clamp(a*scale,64,root.clientWidth-64)+'px';
      sign.style.top=b*scale+'px';
    });
    const friend=closest(residents,x,y);
    const prompt=friend?'Talk to '+friend.unit.name:station?.label;
    action.hidden=!prompt||!!path.length;
    if(prompt&&action.title!==prompt){
      action.title=prompt;
      action.setAttribute('aria-label','Interact · '+prompt);
    }
    hint.hidden=!!prompt||moving||!!pointer;
  }
  return {show(visible){
    if(running===visible)return;
    running=visible;clearAttack();reset();cancelAnimationFrame(animation);
    if(!visible){talk.close();return}
    homes=camp.getHomes();player=camp.getHero();
    cat.update({...catDefault,...player.design});
    const save=getSave();
    details=settlementDetails(save);
    residents=village.sync(camp.getResidents(),save?.run,save?.residentMemories);
    hint.textContent=residents.length?'Drag to walk · Tap a resident or sign':'Drag to walk · Tap a sign to visit';
    for(const resident of residents)resident.draw=(c,a,b)=>drawResident(c,resident,a,b);
    last=0;animation=requestAnimationFrame(frame);
  }};
}
