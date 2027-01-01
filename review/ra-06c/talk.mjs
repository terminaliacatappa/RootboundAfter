import {conversation} from './dialogue.mjs';

export function makeTalk(openPage){
  const css=document.createElement('link');
  css.rel='stylesheet';css.href=new URL('../ra-06c/talk.css',import.meta.url).href;
  document.head.append(css);
  const box=document.createElement('dialog');
  box.id='resident-talk';
  box.setAttribute('aria-labelledby','resident-name');
  box.innerHTML=`<header><canvas width="88" height="72" aria-hidden="true"></canvas>
    <div><strong id="resident-name"></strong><small></small></div>
    <button aria-label="Close conversation" data-talk="close">×</button></header>
    <p aria-live="polite"></p><section hidden aria-label="Resident memories"></section>
    <nav><button data-talk="memories" aria-expanded="false">Memories</button><button data-talk="more">Keep talking ›</button></nav>
    <footer><button data-talk="unit"></button><button data-talk="craft">Gear</button><button data-talk="party">Party</button></footer>`;
  document.body.append(box);
  const get=q=>box.querySelector(q);
  const visits=new Map();
  let timer;
  box.onclose=()=>clearTimeout(timer);
  function show(actor,save){
    if(box.open)return;
    const unit=actor.unit;
    const last=visits.get(unit.id);
    const milestone=JSON.stringify(save?.residentMemories?.[unit.id]);
    const count=last&&last.milestone===milestone?last.count:0;
    visits.set(unit.id,{milestone,count:count+1});
    let info=conversation(actor,save,Date.now(),count);
    const history=get('section'),toggle=get('[data-talk=memories]');
    const {trait,rows,trips,clears}=info.memory;
    history.replaceChildren();
    for(const row of [trips+(trips===1?' trip':' trips')+' · '+clears+(clears===1?' clear':' clears'),...rows]){
      const item=document.createElement('div');
      item.textContent=row;history.append(item);
    }
    if(!rows.length)history.textContent='New memories will appear here as we live and explore together.';
    function showHistory(visible){
      history.hidden=!visible;
      get('p').hidden=visible;
      get('[data-talk=more]').hidden=visible;
      toggle.textContent=visible?'‹ Back to chat':'Memories';
      toggle.setAttribute('aria-expanded',String(visible));
    }
    showHistory(false);
    get('strong').textContent=unit.name;
    get('small').textContent=trait+' · '+info.status;
    get('[data-talk=party]').hidden=!info.party;
    get('[data-talk=unit]').textContent=info.manage;
    const c=get('canvas').getContext('2d');
    c.imageSmoothingEnabled=false;c.clearRect(0,0,88,72);
    drawHero(c,unit,44,unit.species==='cat'?65:63,56,'Sit',0,1);
    let line=0;
    get('p').textContent=info.speech[0];
    box.onclick=e=>{
      const page=e.target.closest('button')?.dataset.talk;
      if(!page)return;
      if(page==='memories'){showHistory(history.hidden);return}
      if(page==='more'){
        line=(line+1)%info.speech.length;
        get('p').textContent=info.speech[line];
        return;
      }
      box.close();
      if(page!=='close')openPage(page,unit.id);
    };
    box.showModal();
    const remaining=unit.job?.ends-Date.now();
    if(remaining>0){
      timer=setTimeout(()=>{
        if(!box.open)return;
        info=conversation(actor,save,Date.now(),count);
        get('small').textContent=trait+' · '+info.status;
        get('[data-talk=unit]').textContent=info.manage;
        if(!line)get('p').textContent=info.speech[0];
      },remaining+50);
    }
  }
  return {show,close:()=>box.close(),get open(){return box.open}};
}
