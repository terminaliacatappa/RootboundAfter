import {personality} from '../ra-06d/memories.mjs';
// A view of camp life. Positions and animation phases never enter the save.
const homes={
  kaya:[191,281],pip:[311,275],kopi:[173,327],sage:[297,338],
  guava:[133,376],fern:[174,391],visitor:[250,305],kelp:[359,272],pebble:[343,313]
};
const paths={
  cat:[[213,252],[272,278],[319,305],[282,354],[214,372],[166,312]],
  otter:[[350,276],[318,303],[275,332],[304,392],[355,380]],
  pigeon:[[140,364],[191,384],[236,344],[301,309],[244,272],[166,315]]
};
const jobs={wood:[316,305],fibre:[181,348],seed:[241,280]};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function hash(id){
  let n=0;
  for(const c of id)n=(n*31+c.charCodeAt(0))>>>0;
  return n;
}

export function residentsAtHome(units,run){
  const away=new Set(run?.party?.map(p=>p.id));
  return units.filter(u=>u.id!=='hero'&&!away.has(u.id));
}

export function createResidents(move){
  let actors=[];
  function sync(units,run,memories){
    const old=new Map(actors.map(a=>[a.unit.id,a]));
    const slots={wood:0,fibre:0,seed:0};
    actors=residentsAtHome(units,run).map((unit,i)=>{
      const n=hash(unit.id);
      const [x,y]=homes[unit.id]??[170+38*(i%5),320+40*Math.floor(i/5)];
      const a=old.get(unit.id)??{x,y,dir:x<249?1:-1,n,phase:n%11,index:n%5,
        mode:'idle',wait:.5+(n%17)*.12,turn:0,greet:0,near:false,label:0};
      a.unit=unit;
      a.traits=personality(unit.id,memories?.[unit.id]);
      const resource=unit.job?.resource;
      if(Object.hasOwn(jobs,resource)){
        const [cx,cy]=jobs[resource],slot=slots[resource]++;
        const tx=cx+[0,-38,38][slot%3],ty=cy+(cy>320?-1:1)*Math.floor(slot/3)*35;
        if(a.work!==resource||a.tx!==tx||a.ty!==ty){
          a.work=resource;a.travel=0;a.greet=0;a.tx=tx;a.ty=ty;a.mode='walk';
        }
      }else if(a.work){
        a.work=null;a.mode='idle';a.wait=.6;
      }
      return a;
    });
    return actors;
  }

  function step(dt,player,now,approach=null){
    for(const a of actors){
      a.phase+=dt;
      a.label=Math.max(0,a.label-dt);
      const d=distance(a,player);
      if(!a.near&&d<48&&!a.work){a.greet=a.traits.greeting;a.near=true}
      if(d>68)a.near=false;
      a.greet=Math.max(0,a.greet-dt);
      if(a.greet>0&&!a.work){
        a.dir=player.x<a.x?-1:1;
        continue;
      }
      if(a===approach||a.chatting)continue;
      if(a.mode==='walk'){
        const dx=a.tx-a.x,dy=a.ty-a.y,len=Math.hypot(dx,dy);
        const speed=a.traits.speed;
        const k=Math.min(1,dt*speed/(len||1));
        let u=dx*k,v=dy*k;
        // Yield to traffic without changing the player's movement.
        for(const other of [player,...actors]){
          if(other===a)continue;
          const gap=distance(a,other);
          if(gap>31||gap<.01)continue;
          const push=(31-gap)*dt*1.8/gap;
          u+=(a.x-other.x)*push;v+=(a.y-other.y)*push;
        }
        if(Math.abs(u)>.08)a.dir=Math.sign(u);
        Object.assign(a,move(a.x,a.y,u,v));
        a.travel=(a.travel||0)+dt;
        if(len<3||a.travel>10){
          a.travel=0;a.turn++;
          a.mode=a.work?'work':(a.turn+a.n)%a.traits.restEvery===0?'rest':'idle';
          a.wait=(a.mode==='rest'?5:1.6)+(a.turn*7+a.n)%13*.19;
          a.dir=a.x<249?1:-1;
        }
      }else if(!a.work){
        a.wait-=dt;
        if(a.wait<=0){
          const route=paths[a.unit.species]??paths.pigeon;
          for(let i=0;i<route.length;i++){
            a.index=(a.index+1)%route.length;
            const [x,y]=route[a.index];
            a.tx=x+(a.n%23)-11;a.ty=y+((a.n>>>3)%17)-8;
            if(Math.hypot(a.tx-a.x,a.ty-a.y)>32&&
              !actors.some(b=>b!==a&&Math.hypot(b.x-a.tx,b.y-a.ty)<30))break;
          }
          a.mode='walk';a.travel=0;
        }
      }
      if(a.work){
        a.seconds=Math.max(0,Math.ceil((a.unit.job.ends-now)/1000));
        if(a.mode!=='walk')a.mode=a.seconds?'work':'ready';
      }
    }
  }
  return {sync,step};
}

function supplies(c,kind,x,y){
  c.save();c.translate(x,y);
  function rect(color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
  rect('#1a28229a',-8,0,17,3);
  if(kind==='wood'){
    for(const [x,y] of [[-7,-4],[0,-4],[-4,-8]]){
      rect('#55351e',x,y,10,5);rect('#ac6437',x+1,y+1,8,3);
      rect('#ffd28a',x+1,y+1,3,3);rect('#ae6137',x+2,y+2,1,1);
    }
  }else if(kind==='fibre'){
    for(let i=-2;i<=2;i++){
      rect('#315239',i*3,-10+Math.abs(i),3,10-Math.abs(i));
      rect('#b1d86f',i*3,-10+Math.abs(i),2,7-Math.abs(i));
    }
    rect('#eeb861',-6,-4,15,2);
  }else{
    rect('#714128',-6,-5,13,6);rect('#d68d4a',-5,-4,11,3);
    for(let i=0;i<5;i++)rect('#ffdd7d',i*3-6,-7+(i%2)*2,2,2);
  }
  c.restore();
}

export function drawResident(c,a,x,y){
  if(x< -42||x>c.canvas.width+42||y< -12||y>c.canvas.height+56)return;
  const {unit,dir,phase:t,mode}=a;
  const walking=mode==='walk'&&!a.greet&&!a.chatting,working=mode==='work';
  const bird=unit.species==='pigeon'||unit.species==='bird';
  const beat=t%(a.work==='wood'?1.6:1.2);
  const strike=working&&beat<.65;
  const pose=a.greet?'Sit':walking?'Walk':mode==='rest'?'Rest':strike?'Swat':'Sit';
  const lift=bird&&walking?Math.abs(Math.sin(t*8))*4:walking&&unit.species==='otter'?Math.abs(Math.sin(t*6))*2:0;
  const lean=strike?Math.sin(beat*Math.PI/.65):0;
  if(a.work&&!walking)supplies(c,a.work,x+dir*18,y);
  drawHero(c,unit,x+dir*Math.round(lean*3),y-Math.round(lift)+Math.round(lean*2),32,pose,strike?beat:t,dir);
  if(strike&&beat>.26){
    const p=(beat-.26)/.39;
    c.fillStyle=a.work==='fibre'?'#caff90':'#ffdb82';
    for(let i=0;i<3;i++)c.fillRect(x+dir*(16+Math.round(p*i*5)),y-8-Math.round(Math.sin(p*Math.PI)*(6+i*3)),2,2);
  }
  const caption=a.work?unit.name+' · '+a.work+' '+(a.seconds?a.seconds+'s':'✓'):unit.name;
  const label=a.label>0?caption:a.say?a.say:mode==='ready'?'✓':a.greet?'♥':mode==='rest'?'z Z':'';
  if(label){
    c.save();c.font='bold 10px sans-serif';c.textAlign='center';
    const w=Math.min(c.canvas.width-4,Math.ceil(c.measureText(label).width)+10);
    const center=Math.max(w/2+2,Math.min(c.canvas.width-w/2-2,x));
    c.fillStyle='#102c28';c.fillRect(Math.round(center-w/2),y-52,w,15);
    c.fillRect(x-2,y-37,5,2);c.fillRect(x-1,y-35,3,1);
    c.fillStyle=mode==='ready'?'#affca7':a.greet?'#ffa78d':'#ffe5a4';
    c.fillText(label,center,y-41,w-6);c.restore();
  }
}
