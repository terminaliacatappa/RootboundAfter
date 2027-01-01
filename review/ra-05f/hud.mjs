import {TACTIC_IDS} from '../ra-05e/arena.mjs';
const $=id=>document.getElementById(id);
const help={
  balanced:'Balance attacking with staying out of danger.',
  aggressive:'Pursue enemies farther and take more risks.',
  defensive:'Stay close and prioritise enemies threatening the leader.',
  support:'Stay near allies and wait for safer attacks. Switch to Guava for Balm.'
};
export function cards(team,select){
  const rows=team.map((member,i)=>{
    const card=document.createElement('button');
    card.className='member';
    card.innerHTML='<canvas width="60" height="42"></canvas><span></span><meter min="0"></meter><b></b><small></small>';
    const [icon,name,hp,focus,value]=card.children;
    name.textContent=member.name;
    hp.max=member.maxHp;
    const ctx=icon.getContext('2d');
    drawHero(ctx,member,30,member.design?48:39,member.design?46:34,'Sit',0,1);
    for(let n=0;n<5;n++)focus.append(document.createElement('i'));
    card.onclick=()=>select(member.id);
    let last;
    return {card,update(a,active){
      const key=[active,a.hp,a.focus].join('/');
      if(last===key)return;
      last=key;
      card.setAttribute('aria-pressed',String(active));
      card.disabled=!a.hp;
      card.setAttribute('aria-label',member.name+', '+a.hp+' health, '+a.focus+' Focus');
      hp.value=a.hp;
      value.textContent=a.hp||'Out';
      Array.from(focus.children).forEach((pip,n)=>pip.classList.toggle('on',n<a.focus));
    }};
  });
  let count=0;
  return state=>{
    if(count!==state.party.length){
      count=state.party.length;
      $('team').replaceChildren(...rows.slice(0,count).map(r=>r.card));
    }
    state.party.forEach((a,i)=>rows[i].update(a,a.id===state.playerId));
  };
}

export function edit(state,change){
  const editor=$('editor');
  $('roles').replaceChildren();
  $('guide').textContent=help[state.partyAi[state.playerId].preset];
  for(const a of state.party){
    const row=document.createElement('label');
    row.textContent=a.name;
    const menu=document.createElement('select');
    for(const id of TACTIC_IDS)menu.add(new Option(id[0].toUpperCase()+id.slice(1),id));
    menu.value=state.partyAi[a.id].preset;
    menu.onchange=()=>{change(a.id,menu.value);$('guide').textContent=help[menu.value]};
    menu.onfocus=()=>{$('guide').textContent=help[menu.value]};
    row.append(menu);$('roles').append(row);
  }
  $('done').onclick=()=>editor.close();
  editor.showModal();
}
