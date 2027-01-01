// Opt-in run layer. All commands return state and one-shot events. No payouts.
import {spawn,sites} from '../ra-07a/world.mjs';
import {createPatrol,setStance} from '../ra-07e/companions.mjs';
import {stepField} from '../ra-07f/terrain.mjs';
import {clearLine} from '../ra-07d/awareness.mjs';

const [x,y]=sites.find(s=>s[4]==='lookout');
export const exits=Object.freeze([
  Object.freeze({id:'trailhead',...spawn}),
  Object.freeze({id:'lookout',x,y:y+40})
]);
const identifier=v=>typeof v==='string'&&v.trim().length>0;
const idle=state=>({state,events:[]});

export function startRun(config){
  const {runId,emergencyItems=[]}=config;
  if(!identifier(runId)||!Array.isArray(emergencyItems)||!emergencyItems.every(identifier)||
    new Set(emergencyItems).size!==emergencyItems.length)throw new RangeError('Invalid departure');
  return {version:1,runId,seq:0,field:createPatrol(config),items:[...emergencyItems],result:null};
}

function finish(s,kind,id){
  const seq=s.seq+1;
  const result={id:s.runId+'/'+seq,kind,exitId:kind==='extract'?id:null,
    spentId:kind==='emergency'?id:null};
  return {state:{...s,seq,result,items:kind==='emergency'?s.items.filter(i=>i!==id):s.items},
    events:[{type:'run-ended',...result}]};
}

export function tickRun(s,input={},blocks=[]){
  if(s.result)return idle(s);
  const {state:field,events}=stepField(s.field,input,blocks);
  if(field.mode==='defeat'){
    const end=finish({...s,field},'defeat');
    return {state:end.state,events:events.concat(end.events)};
  }
  return {state:{...s,seq:s.seq+1,field},events};
}

export function changeStance(s,id,stance){
  if(s.result)return s;
  return {...s,seq:s.seq+1,field:setStance(s.field,id,stance)};
}

// Pause the frame loop while confirming. Recompute authority at confirmation.
export function exitOptions(s,blocks=[]){
  if(s.result)return [];
  const f=s.field,p=f.party.find(a=>a.id===f.playerId);
  if(!p?.hp)return [];
  const token={runId:s.runId,seq:s.seq};
  const choices=[];
  if(f.mode==='explore'){
    for(const e of exits){
      if(Math.hypot(e.x-p.x,e.y-p.y)<=38&&clearLine(p,e,blocks))
        choices.push({...token,kind:'extract',id:e.id});
    }
  }
  for(const id of s.items)choices.push({...token,kind:'emergency',id});
  return choices;
}

export function confirmExit(s,choice,blocks=[]){
  const match=exitOptions(s,blocks).find(o=>o.runId===choice?.runId&&o.seq===choice.seq&&
    o.kind===choice.kind&&o.id===choice.id);
  if(!match)return {...idle(s),reason:'unavailable'};
  return finish(s,match.kind,match.id);
}

export function runReport(s){
  if(!s.result)return null;
  return {...s.result,runId:s.runId,cleared:s.field.groups.filter(g=>g.cleared).map(g=>g.id),
    investigated:[...s.field.investigated],
    travellers:s.field.party.map((a,i)=>({id:a.id,hp:a.hp,focus:a.focus,
      carried:s.field.packs[i].cargo.map(({id,material,quantity,weight})=>({id,material,quantity,weight}))}))};
}
