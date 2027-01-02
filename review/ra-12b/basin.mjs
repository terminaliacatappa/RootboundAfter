import {clearLine} from './world.mjs';

// Playtest only. A loop branches off the upper path opposite the secret.
export function addBasin(layout) {
  const side=layout.rooms.find(r=>r.id==='secret').x<660?1:-1;
  const x=660+side*400,y=465;
  const room={x,y,id:'basin',name:'Spillway',floor:'court',w:394,h:294,
    left:x-197,right:x+197,top:y-147,bottom:y+147,
    lobes:[{x,y,rx:197,ry:147},{x:x-side*109,y:y+72,rx:90,ry:81}]};
  layout.rooms.push(room);
  const neighbours=layout.rooms.filter(r=>r.id==='lookout'||(['bunker','pump'].includes(r.id)&&(r.x-660)*side>0));
  for(const r of neighbours){
    const midX=(x+r.x)/2, midY=(y+r.y)/2;
    layout.halls.push({x:midX,y:midY,w:Math.abs(x-r.x),h:Math.abs(y-r.y),width:76,bend:0,
      points:[[r.x,r.y],[midX,midY+25],[x,y]]});
  }
  layout.hazards.push({id:'spill-west',x:x-64,y:y+33,r:38},{id:'spill-east',x:x+61,y:y-36,r:34});
  layout.encounters.push({id:'basin',room:'basin',variant:'mixed',enemies:[
    {id:'basin-0',kind:'pandan',variant:'charge',x:x-side*63,y:y-30},
    {id:'basin-1',kind:'fern',variant:'burrow',x:x+side*74,y:y+42},
    {id:'basin-2',kind:'mimosa',variant:'area',x,y:y+75}
  ]});
  layout.cache={x:x+side*15,y:y-72};
}

export const cleared=s=>s.groups.some(g=>g.id==='basin' && g.cleared);
export const wet=(s,a)=>s.layout.hazards.some(h=>Math.hypot(h.x-a.x,h.y-a.y)<h.r);
export function atCache(s){
  const p=s.party.find(a=>a.id===s.playerId);
  const c=s.layout.cache;
  return s.mode==='explore' && !s.choice && !s.cacheTaken && p?.hp>0 &&
    Math.hypot(p.x-c.x,p.y-c.y)<=45 && clearLine(p,c,s.layout.blocks);
}
export function cacheOptions(s){
  if(!cleared(s)||!atCache(s))return [];
  const options=[];
  for(const p of s.party){
    if(!p.hp)continue;
    const pack=s.packs.find(b=>b.id===p.id);
    if(pack.limit-pack.load>=2)options.push({id:p.id,label:'2 shells · '+p.name+' carries both'});
  }
  if(s.party.some(a=>a.hp>0 && a.hp<a.maxHp))options.push({id:'rest',label:'Rest · heal up to 8 HP each'});
  options.push({id:'focus',label:'Refocus · refill party Focus'});
  return options;
}
export function claimCache(run,id){
  if(run.result || !cacheOptions(run.field).some(o=>o.id===id))return {state:run,reason:'unavailable'};
  const field={...run.field,cacheTaken:id};
  if(id==='rest'||id==='focus'){
    field.party=field.party.map(a=>!a.hp?a:id==='rest'?{...a,hp:Math.min(a.maxHp,a.hp+8)}:{...a,focus:5});
  }else{
    const item={id:'spillway-shells',material:'shell',quantity:2,weight:2};
    field.packs=field.packs.map(k=>k.id!==id?k:{...k,load:k.load+2,cargo:[...k.cargo,item]});
  }
  return {state:{...run,seq:run.seq+1,field},events:[{type:'cache',id}]};
}

export function drawCache(g,s,x,y){
  const c=s.layout.cache;
  g.save();g.translate(Math.round(c.x)-x,Math.round(c.y)-y);
  g.fillStyle='#162c26aa';g.fillRect(-21,-4,42,10);
  g.fillStyle='#182b27';g.fillRect(-17,-15,34,17);
  g.fillStyle='#994d2d';g.fillRect(-15,-12,30,12);
  g.fillStyle='#dda051';g.fillRect(-15,-11,30,2);
  const top=s.cacheTaken?-31:-23;
  g.fillStyle='#192d29';g.fillRect(-18,top,36,11);
  g.fillStyle='#bc7340';g.fillRect(-16,top+2,32,7);
  for(const a of [-12,8]){
    g.fillStyle='#453634';g.fillRect(a,-14,4,14);g.fillRect(a,top,4,11);
    g.fillStyle='#ffdc86';g.fillRect(a+1,top+2,2,2);
  }
  if(!s.cacheTaken){
    g.fillStyle=cleared(s)?'#ffe591':'#b5ad90';g.fillRect(-4,-15,8,7);
    g.fillStyle='#332b21';g.fillRect(-1,-13,2,4);
    if(cleared(s)){
      g.fillStyle='#fff2ae';g.fillRect(-2,-40,4,13);g.fillRect(-6,-36,12,4);
    }
  }
  g.restore();
}
