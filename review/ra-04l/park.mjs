// The park is a view of committed camp data. All mutations stay inside camp.
const seats = [[192,277],[308,270],[154,323],[369,289],[209,364],[351,377],[255,344],[133,409],[284,327]];
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
export function createPark(root,camp,buffer,sync) {
  const field = root.querySelector('canvas'), ctx = field.getContext('2d');
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 120;
  const cat = Freddie(sprite,buffer);
  const action = root.querySelector('#park-action'), hint = root.querySelector('#park-hint');
  const stick = root.querySelector('#park-stick');
  let {x,y} = Park.spawn, cameraX=x, cameraY=y, yaw=-35;
  let animation, running=false, homes, player, residents, last=0, time=0, pointer, dx=0, dy=0, path=[];
  const keys=new Set();
  function reset(){
    pointer=null; dx=dy=0; keys.clear(); path=[]; stick.hidden=true;
  }
  function nearby(){return Park.stations.find(s=>Math.hypot(s.x-x,s.y-y)<=46)}
  function visit(){
    const station=nearby();
    if(!running || !station)return;
    reset(); camp.open(station.id); sync();
  }
  action.onclick=visit;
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
    dx=a/length;dy=b/length;
    stick.firstElementChild.style.transform='translate('+dx*28+'px,'+dy*28+'px)';
  };
  field.onlostpointercapture=e=>{if(pointer?.pointerId===e.pointerId)reset()};
  window.addEventListener('blur',reset);
  window.addEventListener('keydown',e=>{
    if(!running)return;
    if(e.code==='KeyE' || (e.code==='Enter' && e.target===document.body))return visit();
    if(/^(Arrow(Left|Right|Up|Down)|Key[WASD])$/.test(e.code)){
      e.preventDefault();path=[];keys.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  const down=(a,b)=>Number(keys.has(a)||keys.has(b));
  function frame(now){
    if(!running)return;
    animation=requestAnimationFrame(frame);
    if(now-last<32)return;
    const dt=Math.min(.08,(now-last)/1000); last=now;
    let u=dx||down('ArrowRight','KeyD')-down('ArrowLeft','KeyA');
    let v=dy||down('ArrowDown','KeyS')-down('ArrowUp','KeyW');
    let step=dt*112;
    if(path.length){
      u=path[0].x-x; v=path[0].y-y;
      step=Math.min(step,Math.hypot(u,v));
    }
    const mag=Math.hypot(u,v), moving=mag>.06;
    if(moving){
      const prevX=x, prevY=y;
      const distance=step/Math.max(1,mag);
      ({x,y}=Park.move(x,y,u*distance,v*distance));
      if(path.length && Math.hypot(x-prevX,y-prevY)<.01)path=[];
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
    cameraX+=(x-cameraX)*(1-Math.exp(-dt*7));cameraY+=(y-cameraY)*(1-Math.exp(-dt*7));
    const left=clamp(Math.round(cameraX-w/2),0,500-w);
    const top=clamp(Math.round(cameraY-h*.48),0,500-Math.ceil(h*.72));
    const visible=Math.min(h,500-top);
    time+=dt*(moving?1.7:1);
    cat.draw({clip:moving?'Walk':'Sit',time,yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:1.34,headLift:16});
    Park.draw(ctx,left,top,w,visible,now/1000,[...residents,{x,y,draw(c,a,b){
      c.drawImage(sprite,a-49,b-61,98,98);
      const turn=-Math.sin(yaw*Math.PI/180);
      wear(c,player.cosmetic,a+6*turn,b-14,35,turn<0?-1:1);
    }}],{homes});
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
    action.hidden=!station||!!path.length;
    if(station && action.textContent!==station.label)action.textContent=station.label;
    hint.hidden=!!station||moving||!!pointer;
  }
  return {show(visible){
    if(running===visible)return;
    running=visible;reset();cancelAnimationFrame(animation);
    if(!visible)return;
    homes=camp.getHomes();player=camp.getHero();
    cat.update({...catDefault,...player.design});
    residents=camp.getResidents().map((unit,i)=>{
      const [x,y]=seats[i%seats.length];
      return {x,y,draw(c,a,b){drawHero(c,unit,a,b,32,'Sit',time+i*.6,x<249?1:-1)}};
    });
    last=0;animation=requestAnimationFrame(frame);
  }};
}
