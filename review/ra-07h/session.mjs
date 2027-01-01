import {TACTIC_IDS,setCompanionTactic} from '../ra-05e/arena.mjs';
import {startRun,tickRun,changeStance,exitOptions,confirmExit} from '../ra-07g/expedition.mjs';
import {encodeRun,decodeRun} from '../ra-07g/checkpoint.mjs';
import {canonicalSave} from '../ra-03f/storage.mjs';

export const FIELD_PREFIX='rootboundAfter.playtest.footpath.v1.';
export const CHECKPOINT_TICKS=30;

// Freeze only newly constructed branches. Renderers can retain a view without
// being able to modify an authoritative checkpoint through the same reference.
function freeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}

export function createFieldSession({config,blocks,storage,locks,mapVersion}){
  if(typeof mapVersion!=='string'||!mapVersion.trim()||!Array.isArray(blocks))
    throw new TypeError('Stable map version and collision list required');
  const departure=JSON.parse(JSON.stringify(config));
  const first=startRun(departure);
  const key=FIELD_PREFIX+encodeURIComponent(first.runId);
  const identity=canonicalSave({departure,mapVersion});
  let status='closed',epoch=0,run=null,saved=null,raw=null,pending=null;
  let release=null,opening=null,lockTask=Promise.resolve(),detach=null;

  function view(events=[],reason=null){
    freeze(run);
    return {status,reason,epoch,run,savedSeq:saved?.seq??null,events,
      token:{epoch,seq:run?.seq??null,runId:first.runId}};
  }
  function valid(t){
    return t?.epoch===epoch&&t.runId===first.runId&&t.seq===(run?.seq??null);
  }
  function relinquish(){
    release?.();
    release=null;
  }
  function halt(code){
    status=code;
    run=saved;
    pending=null;
    relinquish();
    return view();
  }
  function read(access){
    try{raw=storage.getItem(key)}catch{return halt('inaccessible')}
    try{
      if(raw!==null){
        const record=JSON.parse(raw);
        if(record?.version>1||record?.run?.version>1)return halt('future');
        if(record?.version!==1||record.identity!==identity)return halt('incompatible');
        saved=decodeRun(JSON.stringify(record.run),departure,blocks);
      }
    }catch{return halt('invalid')}
    run=saved;
    status=access??(run?.result?'finished':run?'paused':'missing');
    if(run?.result)relinquish();
    return view();
  }

  // The ready promise resolves while the Web Lock callback is still pending.
  function open(){
    if(opening)return opening;
    if(release)return Promise.resolve(view());
    const id=++epoch;
    status='opening';
    run=saved=raw=pending=null;
    let done;
    const ready=new Promise(resolve=>{done=resolve});
    opening=ready;
    const finish=result=>{
      if(opening===ready)opening=null;
      done(result);
    };
    const previous=lockTask;
    lockTask=previous.then(async()=>{
      if(id!==epoch)return finish(view());
      if(!locks?.request)return finish(read('unsupported'));
      await locks.request(key+'.writer',{mode:'exclusive',ifAvailable:true},async lock=>{
        if(id!==epoch)return finish(view());
        if(!lock)return finish(read('busy'));
        const held=new Promise(resolve=>{release=resolve});
        finish(read(null));
        await held;
      });
    }).catch(()=>{
      if(id===epoch)halt('lock-error');
      finish(view());
    });
    return ready;
  }

  function commit(candidate,events=[],after='playing'){
    if(!release)return view([],'read-only');
    let next;
    try{
      const encoded=encodeRun(candidate);
      // Do not replace a working checkpoint with one the codec cannot restore.
      decodeRun(encoded,departure,blocks);
      next=JSON.stringify({version:1,identity,run:candidate});
    }catch{return halt('invalid-candidate')}
    try{
      if(storage.getItem(key)!==raw)return halt('conflict');
    }catch{return halt('inaccessible')}
    try{storage.setItem(key,next)}catch{
      // Read back even when the write throws. Its outcome may be ambiguous.
    }
    let observed;
    try{observed=storage.getItem(key)}catch{return halt('uncertain')}
    if(observed===raw&&observed!==next){
      epoch++;
      pending=candidate;
      status='failed';
      run=saved;
      return view();
    }
    if(observed!==next)return halt('uncertain');
    raw=next;
    saved=run=candidate;
    pending=null;
    status=run.result?'finished':after;
    if(run.result)relinquish();
    return view(events);
  }

  function begin(t){
    return valid(t)&&status==='missing'?commit(first):view([],'unavailable');
  }
  function resume(t){
    if(!valid(t)||status!=='paused'||!release)return view([],'unavailable');
    status='playing';
    return view();
  }
  function tick(t,input={}){
    if(!valid(t)||status!=='playing'||!release)return view([],'unavailable');
    const r=tickRun(run,input,blocks);
    if(r.events.length||r.state.result||r.state.seq-saved.seq>=CHECKPOINT_TICKS)
      return commit(r.state,r.events);
    run=r.state;
    return view();
  }
  function pause(){
    if(status!=='playing')return view();
    epoch++;
    if(run!==saved)return commit(run,[],'paused');
    status='paused';
    return view();
  }
  function options(){
    return status==='paused'?exitOptions(run,blocks).map(o=>({...o,epoch})):[];
  }
  function leave(choice){
    if(!valid(choice)||status!=='paused')return view([],'unavailable');
    const r=confirmExit(run,choice,blocks);
    return r.reason?view([],r.reason):commit(r.state,r.events);
  }
  function stance(t,id,value){
    if(!valid(t)||status!=='paused')return view([],'unavailable');
    return commit(changeStance(run,id,value),[],'paused');
  }
  function tactic(t,id,preset){
    if(!valid(t)||status!=='paused'||!TACTIC_IDS.includes(preset))return view([],'unavailable');
    const f=run.field;
    if(!f.party.some(a=>a.id===id&&a.hp>0&&id!==f.playerId))return view([],'unavailable');
    const arena=f.arena?setCompanionTactic(f.arena,id,preset):null;
    const field={...f,arena,party:arena?.party??f.party,tactics:{...f.tactics,[id]:preset}};
    return commit({...run,seq:run.seq+1,field},[],'paused');
  }
  function retry(t){
    if(!valid(t)||status!=='failed'||!pending)return view([],'unavailable');
    return commit(pending,[],'paused');
  }
  function suspend(){
    pause();
    epoch++;
    opening=null;
    relinquish();
    if(!['failed','uncertain','conflict','invalid-candidate'].includes(status))status='suspended';
    pending=null;
    return view();
  }
  function attach(doc,win,notify){
    if(detach)return detach;
    let active=true;
    const hide=()=>notify(suspend());
    const show=async()=>{
      if(doc.hidden)return;
      const snapshot=await open();
      if(active&&snapshot.epoch===epoch&&!doc.hidden)notify(view());
    };
    const visibility=()=>doc.hidden?hide():show();
    doc.addEventListener('visibilitychange',visibility);
    win.addEventListener('pagehide',hide);
    win.addEventListener('pageshow',show);
    detach=()=>{
      if(!active)return;
      active=false;
      doc.removeEventListener('visibilitychange',visibility);
      win.removeEventListener('pagehide',hide);
      win.removeEventListener('pageshow',show);
      detach=null;
      suspend();
    };
    return detach;
  }
  return {key,open,begin,resume,tick,pause,options,leave,stance,tactic,retry,suspend,attach,getState:()=>view()};
}
