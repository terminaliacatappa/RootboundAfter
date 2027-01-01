import {MATERIALS as materials} from '../ra-03c/settlement.mjs';
import {sites,move} from '../ra-07a/world.mjs';
import {engage} from '../ra-07c/encounters.mjs';
import {createScout,stepScout,clearLine} from '../ra-07d/awareness.mjs';

export const STANCES=Object.freeze(['passive','defensive','opportunistic','aggressive']);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const validId=id=>typeof id==='string'&&id.trim().length>0;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const known=(map,id,fallback)=>map&&Object.hasOwn(map,id)?map[id]:fallback;
const point=(x,y,id)=>({x,y,id});
const landmarks=sites.map(([x,y,,,kind,,h])=>point(x,y+h+23,'site/'+kind));

export function createPatrol(config){
  const state=createScout(config);
  const seen=new Set(landmarks.map(l=>l.id));
  const nodes=(config.nodes??[]).map(({id,x,y,material,quantity,weight})=>{
    const p={x,y};
    move(p,0,0,[]);
    if(!validId(id)||seen.has(id)||!Number.isFinite(x)||!Number.isFinite(y)||
       x!==p.x||y!==p.y||!materials.includes(material)||!positive(quantity)||
       !positive(weight)||!positive(quantity*weight))throw new RangeError('Invalid trail pickup');
    seen.add(id);
    return {id,x,y,material,quantity,weight};
  });
  const packs=state.party.map(({id})=>{
    const limit=known(config.capacity,id,0);
    const stance=known(config.stances,id,'passive');
    if(!STANCES.includes(stance)||!Number.isSafeInteger(limit)||limit<0)
      throw new RangeError('Invalid exploration settings');
    return {id,stance,limit,load:0,cargo:[],task:null};
  });
  return {...state,nodes,packs,investigated:[]};
}

export function setStance(s,id,stance){
  if(!STANCES.includes(stance)||!s.packs.some(p=>p.id===id))
    throw new RangeError('Unknown traveller or stance');
  return {...s,packs:s.packs.map(p=>p.id===id?{...p,stance,task:null}:p)};
}

function enemies(s){
  return s.groups.flatMap(g=>g.cleared?[]:g.enemies.filter(e=>e.hp!==0)
    .map(e=>({...e,group:g.id})));
}

// Use the traveller's collision footprint as well as the centre sight line.
function accessible(a,b,blocks){
  if(!clearLine(a,b,blocks))return false;
  const p=point(a.x,a.y);
  move(p,b.x-a.x,b.y-a.y,blocks);
  return dist(p,b)<0.01;
}

function willing(pack,a,e,p,s){
  const d=dist(p,e);
  switch(pack.stance){
    case 'aggressive':return d<118;
    case 'opportunistic':return d<88&&a.hp*2>=a.maxHp&&
      s.groups.find(g=>g.id===e.group).enemies.filter(b=>b.hp!==0).length===1;
    case 'defensive':return d<68&&s.awareness.some(c=>c.id===e.id&&c.alert>=.5);
    default:return false;
  }
}

function resetTasks(s){
  return {...s,packs:s.packs.map(p=>p.task?{...p,task:null}:p)};
}

export function stepPatrol(s,input={},blocks=[],resolve){
  const result=stepScout(s,input,blocks,resolve);
  if(s.mode!=='explore'||result.state.mode!=='explore'){
    if(s.mode==='explore')result.state=resetTasks(result.state);
    return result;
  }
  const {state:n,events}=result;
  const p=n.party.find(a=>a.id===n.playerId);
  const foes=enemies(n);
  const reserved=new Set();
  n.packs=s.packs.map(pack=>({...pack,task:null}));
  for(const [i,a] of s.party.entries()){
    if(!a.hp||a.id===p.id||dist(a,p)>130)continue;
    const pack=n.packs[i];
    const old=s.packs[i].task;
    const foe=foes.filter(e=>dist(a,e)<105&&willing(pack,a,e,p,n))
      .sort((u,v)=>dist(a,u)-dist(a,v)).find(e=>clearLine(a,e,blocks));
    if(foe){
      const r=engage(n,n.groups.find(g=>g.id===foe.group));
      return {state:resetTasks({...r.state,awareness:[],opener:'companion'}),
        events:[...events,...r.events,{type:'companion-engaged',actorId:a.id,targetId:foe.id}]};
    }

    // Leave a threatened area together. Never let a gathering task pull the
    // player into combat or pre-empt a player's deliberate opening strike.
    if(n.awareness.length||foes.some(e=>dist(a,e)<95))continue;
    const options=[...n.nodes,...landmarks.filter(l=>!n.investigated.includes(l.id))]
      .filter(t=>!reserved.has(t.id)&&dist(t,p)<105&&dist(t,a)<90&&
        (!t.material||t.quantity*t.weight<=pack.limit-pack.load)&&
        !foes.some(e=>dist(e,t)<110));
    const score=t=>t.id===old?.id?-1:dist(t,a);
    const target=options.sort((u,v)=>score(u)-score(v)).find(t=>accessible(a,t,blocks));
    if(!target)continue;
    reserved.add(target.id);
    const actor=n.party[i];
    actor.x=a.x;actor.y=a.y;
    const d=dist(actor,target);
    const factor=Math.min(1,2/Math.max(d,1));
    move(actor,(target.x-a.x)*factor,(target.y-a.y)*factor,blocks);
    const kind=target.material?'gather':'inspect';
    const ticks=dist(actor,target)<=10?(old?.id===target.id?old.ticks:0)+1:0;
    if(ticks<18){
      pack.task={kind,id:target.id,x:target.x,y:target.y,ticks};
      continue;
    }
    if(target.material){
      pack.load+=target.quantity*target.weight;
      pack.cargo=[...pack.cargo,target];
      n.nodes=n.nodes.filter(t=>t.id!==target.id);
      events.push({type:'gathered',actorId:a.id,nodeId:target.id,
        material:target.material,quantity:target.quantity});
    }else{
      n.investigated=[...n.investigated,target.id];
      events.push({type:'investigated',actorId:a.id,siteId:target.id});
    }
  }
  return result;
}
