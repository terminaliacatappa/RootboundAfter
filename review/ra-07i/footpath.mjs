import {dodgeStatus} from '../ra-07d/dodge.mjs';
// Isolated two-character playtest. No globals, browser startup or campaign imports.
import {FREDDIE,KAYA} from '../ra-05e/fixtures.mjs';
import {available,skillName,COST} from '../ra-05g/skills.mjs';
import {nearby} from '../ra-07a/world.mjs';
import {exits,runReport} from '../ra-07g/expedition.mjs';
import {createFieldSession} from '../ra-07h/session.mjs';

export function footpathDeparture(slot='first'){
  if(typeof slot!=='string'||!/^[a-zA-Z0-9_-]{1,48}$/.test(slot))throw new RangeError('Invalid playtest slot');
  return {
    runId:'footpath-duo-v1-'+slot,seed:'ra-07b',party:[{...FREDDIE},{...KAYA}],
    startingFocus:1,tactics:{hero:'balanced',kaya:'balanced'},
    stances:{hero:'passive',kaya:'passive'},capacity:{hero:3,kaya:3},
    nodes:[
      {id:'van-wood',x:660,y:1900,material:'wood',quantity:1,weight:1},
      {id:'shelter-fibre',x:628,y:1620,material:'fibre',quantity:1,weight:1},
      {id:'steps-seed',x:475,y:721,material:'seed',quantity:1,weight:1},
      {id:'harbour-shell',x:650,y:361,material:'shell',quantity:1,weight:1}
    ],
    emergencyItems:['demo-exit-1']
  };
}

export function createFootpath({slot,blocks,mapVersion,storage,locks}){
  return createFieldSession({config:footpathDeparture(slot),blocks,mapVersion,storage,locks});
}

// Project the renderer's state directly from a session response. Never tick here.
export function present(view){
  const {status,token,events,run}=view;
  const state=run?.field??null;
  const actor=state?.party.find(a=>a.id===state.playerId)??null;
  const playing=status==='playing'&&!!actor&&!run.result;
  const combat=playing&&state.mode==='combat';
  const exploring=playing&&state.mode==='explore';
  const attack=combat||exploring;
  const inspect=exploring?nearby(actor):-1;
  return {status,token,state,actor,events,report:run?.result?runReport(run):null,
    primary:attack?'attack':null,inspect,
    dodge:playing?dodgeStatus(state):null,skill:combat?{name:skillName(actor),cost:COST,enabled:available(state.arena,actor)}:null,
    switches:combat?state.party.filter(a=>a.hp>0&&a.id!==actor.id).map(a=>a.id):[],
    exitMarkers:exploring?exits:[],items:run?.items??[]};
}

// Continue a held attack only from an accepted tap on this actor and epoch.
const held=new WeakMap();

// One call per existing fixed tick. Retain the token from the rendered controls.
// Inspect is a UI action. It must never become an attack on a later tick.
export function controlTick(session,frame,input={}){
  const combat=frame.state?.mode==='combat';
  const prior=held.get(session);
  const continuing=prior&&prior.epoch===frame.token.epoch&&prior.seq===frame.token.seq&&
    prior.id===frame.actor?.id;
  const controls={
    moveX:input.moveX,moveY:input.moveY,aimX:input.aimX,aimY:input.aimY,
    run:input.run,attackPressed:frame.primary==='attack'&&input.attackPressed===true,
    attackHeld:!!continuing&&input.attackHeld===true,
    dodgePressed:frame.dodge?.ready===true&&input.dodgePressed===true,
    skillPressed:frame.skill?.enabled===true&&input.skillPressed===true,
    switchToId:frame.switches.includes(input.switchToId)?input.switchToId:null,
    switchCycle:combat?input.switchCycle:0
  };
  const response=session.tick(frame.token,controls);
  if(response.reason)return response;
  const after=response.run?.field;
  if(response.status==='playing'&&after.mode===frame.state.mode&&
     frame.actor.id===after.playerId&&(controls.attackPressed||controls.attackHeld)){
    held.set(session,{...response.token,id:frame.actor.id});
  }else held.delete(session);
  return response;
}
