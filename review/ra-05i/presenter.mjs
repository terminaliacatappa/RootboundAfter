import {expedition} from '../ra-05h/expedition.mjs';

// The action slice has a separate storage and writer namespace.
export function actionSlice(storage,locks){
  const key='rootboundAfter.playtest.action.v1';
  return {
    backend:{getItem:()=>storage.getItem(key),setItem:(_,value)=>storage.setItem(key,value)},
    locks:locks&&{request:(_,options,callback)=>locks.request(key+'.writer',options,callback)},
    arena:expedition,createPresenter
  };
}

function createPresenter({runtime,root,onResult,onFailure}){
  let frame=null,destroyed=false;
  function close(){
    frame?.remove();
    frame=null;
    root.hidden=true;
  }
  function present(payload){
    const snap=runtime.getCommittedSnapshot();
    if(destroyed||frame||snap.generation!==payload.generation||snap.rev!==payload.rev||snap.mode!=='resume')return;
    const run=snap.save.run;
    const el=document.createElement('iframe');
    frame=el;
    el.title=run.stops[run.step][run.branch].name;
    el.style.cssText='width:100%;height:100%;display:block;border:none;background:#102d29';
    let current=snap;
    let queue=Promise.resolve();
    function fail(){
      if(frame!==el)return;
      close();onFailure();
    }
    el.expedition={
      name:el.title,
      team:run.party.filter(p=>p.hp>0),
      state:run.checkpoint.arena,
      fail,
      commit(inputs){
        const batch=JSON.parse(JSON.stringify(inputs));
        queue=queue.then(async()=>{
          if(frame!==el)return;
          const cp=current.save.run.checkpoint;
          const result=await runtime.commitArena({inputs:batch,checkpointId:cp.id,seq:cp.seq,
            generation:current.generation,rev:current.rev});
          if(frame!==el)return;
          if(result.status!=='ok')return fail();
          current=result;
          if(result.mode==='settle'){
            close();
            onResult(result.save.run.checkpoint.result);
          }
        }).catch(fail);
      }
    };
    el.src=new URL('../ra-05f/?expedition=1',import.meta.url).href;
    root.replaceChildren(el);root.hidden=false;
  }
  return {present,getState:()=>({destroyed,rendered:frame?true:null}),syncLifecycle:close,
    destroy(){destroyed=true;close()}};
}
