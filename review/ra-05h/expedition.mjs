import {validateCheckpoint} from '../ra-03d/checkpoint.mjs';
import {ENEMIES} from '../ra-03d/enemies.mjs';
import {savesEqual} from '../ra-03f/storage.mjs';
import {createArena,restoreArena,stepWithSkills} from '../ra-05e/arena.mjs';
import {advanceSkills} from '../ra-05g/skills.mjs';

export const BATCH=30;
const blocked={mode:'blocked',valid:false,reason:'arena-invalid'};
const bossId='banyan-0';
// Root lash and Upheaval use the existing sector collision and telegraph kernel.
function bossPattern(n){
  const wide=n%3===2;
  return {pandanAttackRange:76,pandanSweepRange:wide?126:84,pandanArcRadians:wide?2*Math.PI:1.55,
    pandanTelegraphTicks:wide?66:48,pandanRecoveryTicks:54,pandanMoveSpeed:55,pandanDetectionDistance:420};
}
export function moveName(b){return b.id===bossId?(b.lashes%3===2?'Upheaval':'Root lash'):b.move}
export function simulate(s,input){
  const result=stepWithSkills(s,input,advanceSkills);
  const next=result.state;
  const b=next.enemies[0];
  if(b.id===bossId && s.enemies[0].ai==='attack'&&b.ai==='recover'){
    Object.assign(next.enemyTuning,bossPattern(++b.lashes));
    b.attack=b.lashes%3===2?Math.round(.78*ENEMIES.banyan.atk):ENEMIES.banyan.atk;
  }
  return result;
}

function initial(run,entry){
  const team=run.party.filter(p=>p.hp>0);
  const party=team.map((p,i)=>({...p,skillCost:2,x:150+(i-(team.length-1)/2)*56,y:200}));
  const kinds=run.stops[run.step][run.branch].enemies;
  const enemies=kinds.map((kind,i)=>({
    ...(kind==='banyan'?{...ENEMIES.banyan,id:bossId,kind:'pandan',radius:22}:{kind}),
    x:150+(i-(kinds.length-1)/2)*64,y:70,
  }));
  const boss=kinds[0]==='banyan';
  const a=createArena({party,enemies,seed:entry.id,startingFocus:team.map((_,i)=>entry.combatants[i].focus),
    tactics:run.arenaTactics,tuning:{arenaWidth:300,arenaHeight:260,walkSpeed:120,runSpeed:216},
    enemyTuning:boss?bossPattern(0):{}});
  if(boss)a.enemies[0].lashes=0;
  return a;
}

function project(run,entry,arena){
  const seq=arena.tick,{key,attempt}=entry.encounter;
  const stem=key+':a'+attempt;
  const cp={version:1,runId:run.id,encounter:entry.encounter,id:stem+':c'+seq,seq,
    phase:arena.outcome?'result':'turn',engine:'arena-v1',entry,arena,
    combatants:arena.party.map((p,slot)=>({side:'party',residentId:p.id,slot,hp:p.hp,down:!p.hp,focus:p.focus}))};
  if(arena.outcome){
    const outcome=arena.outcome==='victory'?'victory':'defeat';
    cp.result={resultId:stem+':r'+seq,committedAtSeq:seq,outcome,
      terminal:outcome==='defeat'||run.step===run.stops.length-1,party:cp.combatants};
  }
  return cp;
}

function validate(save){
  const run=save?.run,cp=run?.checkpoint;
  if(!cp)return validateCheckpoint(save);
  if(cp.version>1||cp.arena?.version>3)return {mode:'future',valid:false,reason:'future-arena'};
  try{
    if(cp.engine!=='arena-v1'||cp.entry.seq!==0||!run.pending)return blocked;
    const check=validateCheckpoint({...save,run:{...run,checkpoint:cp.entry}});
    if(!check.valid||check.mode!=='resume')return blocked;
    const a=restoreArena(cp.arena),base=initial(run,cp.entry);
    if(a.paused||!Number.isSafeInteger(a.tick))return blocked;
    if(a.tick===0&&!savesEqual(a,base))return blocked;
    if(!savesEqual(project(run,cp.entry,a),cp))return blocked;
    if(a.enemies[0].id===bossId){
      const n=a.enemies[0].lashes;
      if(!Number.isSafeInteger(n)||n<0||n>a.tick)return blocked;
      Object.assign(base.enemyTuning,bossPattern(n));
      if(n%3===2)base.enemies[0].attack=Math.round(.78*ENEMIES.banyan.atk);
    }
    for(const k of ['seed','enemyAi','companionAi','tuning','enemyTuning','aiTuning','tactics']){
      if(!savesEqual(a[k],base[k]))return blocked;
    }
    for(const group of ['party','enemies']){
      if(a[group].length!==base[group].length)return blocked;
      for(const [i,p] of a[group].entries()){
        const expected=base[group][i];
        for(const k of ['id','name','kind','species','maxHp','attack','defense','speed','radius','skillCost']){
          if(p[k]!==expected[k])return blocked;
        }
        const c=p.cast;
        if(c!==undefined&&(group!=='party'||!c||c.name!==({cat:'Flurry',otter:'Surge'})[p.species]||!['Flurry','Surge'].includes(c.name)||!Number.isInteger(c.age)||c.age<1||
          c.age>=(c.name==='Surge'?8:11)||!Array.isArray(c.hit)||!Number.isFinite(c.dx)||!Number.isFinite(c.dy)))return blocked;
      }
    }
    return {valid:true,mode:a.outcome?'settle':'resume'};
  }catch{return blocked}
}

export const expedition={
  validate,
  begin(run){run.checkpoint=project(run,run.checkpoint,initial(run,run.checkpoint))},
  batch(run,inputs){
    if(!Array.isArray(inputs)||!inputs.length||inputs.length>BATCH)throw Error('batch-size');
    const {entry,arena}=run.checkpoint;
    let state=arena;
    for(const input of inputs){
      if(state.outcome||state.paused)throw Error('arena-stopped');
      state=simulate(state,input).state;
    }
    run.checkpoint=project(run,entry,state);
  },
};
