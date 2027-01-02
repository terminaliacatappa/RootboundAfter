import {carryStrike} from '../ra-07d/strike.mjs';
// Encounter simulation only. The caller supplies the landscape's collision list.
import {W,H,move,spawn} from '../ra-07a/world.mjs';
import {locomotionSpeed} from '../ra-05a/tuning.mjs';
import {createArena,readArenaInput,TICK_DT} from '../ra-05e/arena.mjs';
import {simulate} from '../ra-05h/expedition.mjs';

const tuning={arenaWidth:W,arenaHeight:H,walkSpeed:120,runSpeed:216};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const point=({x,y})=>({x,y});
const living=a=>a.hp>0;
const leader=s=>s.party.find(a=>a.id===s.playerId);
const sites=[
  ['bend',[['mimosa',719,1395]]],
  ['bunker',[['pandan',273,1314]]],
  ['pipeline',[['pitcher',1036,1150],['fern',1062,1074]]]
];

export function createTrail({party,startingFocus,seed,tactics}){
  if(seed==null)throw new TypeError('Trail seed required');
  const team=party.map((a,i)=>({...a,x:spawn.x-i*4,y:spawn.y+i*30,skillCost:2}));
  const groups=sites.map(([id,actors])=>({id,cleared:false,
    enemies:actors.map(([kind,x,y],i)=>({kind,x,y,id:id+'-'+i}))}));
  const initial=createArena({party:team,startingFocus,seed,tactics,tuning,enemies:groups[0].enemies});
  if(initial.outcome)throw new RangeError('A living party member is required');
  return {seed,groups,tactics,party:initial.party,playerId:initial.playerId,mode:'explore',
    trail:initial.party.filter(living).map(point),arena:null,active:null};
}

// Keep the last turns in the leader's path so followers can round a trunk.
export function travel(s,input,blocks){
  const party=s.party.map(a=>({...a}));
  const p=leader({...s,party});
  const {moveX,moveY}=readArenaInput(input);
  const magnitude=Math.hypot(moveX,moveY);
  if(magnitude){
    const d=TICK_DT*locomotionSpeed(magnitude,tuning.walkSpeed,tuning.runSpeed)/magnitude;
    const x=p.x,y=p.y;
    move(p,moveX*d,moveY*d,blocks);
    const len=Math.hypot(p.x-x,p.y-y);
    if(len){p.facingX=(p.x-x)/len;p.facingY=(p.y-y)/len}
  }
  const trail=s.trail.slice();
  if(distance(p,trail[0])>=4)trail.unshift(point(p));
  let index=0;
  let preceding=p;
  for(const a of party){
    if(!living(a)||a===p)continue;
    let gap=0;
    while(index+1<trail.length && gap<29){
      gap+=distance(trail[index],trail[index+1]);
      index++;
    }
    const target=trail[index];
    const separation=distance(a,preceding);
    preceding=a;
    const ratio=Math.min(1,Math.min(240*TICK_DT,Math.max(0,separation-29))/(distance(a,target)||1));
    move(a,(target.x-a.x)*ratio,(target.y-a.y)*ratio,blocks);
  }
  return {...s,party,trail:trail.slice(0,32)};
}

function visible(p,e,blocks){
  if(distance(p,e)>106)return false;
  const probe=point(p);
  move(probe,e.x-p.x,e.y-p.y,blocks);
  return distance(probe,e)<1;
}

function explore(s,input,blocks){
  const next=travel(s,input,blocks);
  const p=leader(next);
  const group=s.groups.find(g=>!g.cleared&&g.enemies.some(e=>e.hp!==0&&visible(p,e,blocks)));
  if(!group)return {state:next,events:[]};
  return engage(next,group);
}

export function engage(s,group){
  const arena=createArena({party:s.party,playerId:s.playerId,tactics:s.tactics,
    startingFocus:s.party.map(a=>a.focus),seed:s.seed+'/'+group.id,
    enemies:group.enemies,tuning});
  if(s.swing)carryStrike(leader(arena),s.swing);
  return {state:{...s,swing:null,mode:'combat',active:group.id,party:arena.party,arena},
    events:[{type:'engaged',group:group.id}]};
}

function constrain(actors,previous,blocks){
  for(const [i,a] of actors.entries()){
    const pos=point(previous[i]);
    move(pos,a.x-pos.x,a.y-pos.y,blocks);
    Object.assign(a,pos);
  }
}

export function stepTrail(s,input={},blocks=[],resolve=simulate){
  if(s.mode==='defeat')return {state:s,events:[]};
  if(s.mode==='explore')return explore(s,input,blocks);
  const {state:arena,events}=resolve(s.arena,input);
  constrain(arena.party,s.arena.party,blocks);
  constrain(arena.enemies,s.arena.enemies,blocks);
  const next={...s,arena,party:arena.party,playerId:arena.playerId};
  if(arena.outcome&&arena.outcome!=='victory')return {state:{...next,mode:'defeat'},events};

  const home=s.groups.find(g=>g.id===s.active);
  const p=leader(next);
  const cleared=arena.outcome==='victory';
  // Pull back only after breaking contact, never during a pending strike.
  const escaped=home.enemies.every(e=>distance(p,e)>240)&&
    arena.projectiles.length===0&&arena.enemies.filter(living).every(e=>
      !e.telegraph&&e.ai!=='attack'&&distance(p,e)>130);
  if(!cleared&&!escaped)return {state:next,events};

  const groups=s.groups.map(g=>g!==home?g:{...g,cleared,
    enemies:g.enemies.map((e,i)=>({...e,hp:arena.enemies[i].hp}))});
  const tactics=Object.fromEntries(arena.party.map(a=>[a.id,arena.partyAi[a.id].preset]));
  return {state:{...next,groups,tactics,mode:'explore',active:null,arena:null,trail:[point(p)]},
    events:[...events,{type:cleared?'cleared':'escaped',group:home.id}]};
}
