(()=>{
'use strict';
const $=id=>document.getElementById(id);
const key='rootboundAfter.writer.v1',acts=['intro','victory','wake'];
const ending={intro:'Next · Tutorial battle',victory:'Next · Collapse and warm light',wake:'Next · Explore the park'};
const names={hero:'{player}',guest0:'Mochi',guest1:'Bean',guest2:'Soot',none:''};
const options=id=>Array.from($(id).options,o=>o.value);
function validate(data){
 if(data?.version!==1)throw Error('Expected a Rootbound After story file.');
 const story={version:1};
 for(const act of acts){
   if(!Array.isArray(data[act])||data[act].length>250)throw Error('Invalid section or more than 250 cards.');
   story[act]=data[act].map(({scene,portrait,title,text})=>{
     if(!options('scene').includes(scene)||!options('portrait').includes(portrait)
       ||typeof title!=='string'||title.length>48||typeof text!=='string'||text.length>480)
       throw Error('Unsupported card. Check the setting, portrait and text lengths.');
     return {scene,portrait,title,text}
   })
 }
 return story
}
let story=validate(openingStory),act='intro',index=0,ready=false,playing=false,editing=null,blocked=false;
const undo=[],redo=[],list=()=>story[act],current=()=>list()[index];
try{
 const saved=localStorage.getItem(key);
 if(saved)story=validate(JSON.parse(saved));
 $('status').textContent=saved?'Saved locally':'New draft'
}catch{blocked=true;$('status').textContent='Export to save'}
window.addEventListener('storage',event=>{
 if(event.key===key){blocked=true;$('status').textContent='Other tab edited · Export to save'}
});
function save(){
 try{
   if(blocked)return;
   localStorage.setItem(key,JSON.stringify(story));
   $('status').textContent='Saved locally'
 }catch{$('status').textContent='Export to save'}
}
const snapshot=()=>JSON.stringify({story,act,index});
function remember(){
 undo.push(snapshot());if(undo.length>60)undo.shift();
 redo.length=0
}
function restore(from,to){
 if(!from.length)return;
 to.push(snapshot());({story,act,index}=JSON.parse(from.pop()));
 save();render()
}
function change(fn){remember();fn();save();render()}
function preview(restart=false){
 if(ready)$('preview').contentWindow.postMessage({type:'card',card:current(),restart},location.origin)
}
function describe(button,card){
 button.children[1].textContent=card.title||'Narrator';
 button.children[2].textContent=card.text.trim()||'Empty line'
}
function update(){
 $('count').textContent=$('words').value.length+' / 480';
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
 if(current())describe($('cards').children[index],current());
 preview()
}
function render(){
 editing=null;
 const card=current(),n=list().length;
 $('act').value=act;$('end').textContent=ending[act];
 $('cards').replaceChildren();
 list().forEach((c,i)=>{
   const b=document.createElement('button');
   for(const tag of ['b','span','small'])b.append(document.createElement(tag));
   b.firstChild.textContent=String(i+1).padStart(2,'0');
   describe(b,c);b.setAttribute('aria-current',i===index);
   b.onclick=()=>{index=i;render()};
   $('cards').append(b)
 });
 const active=$('cards').children[index];
 if(active){
   const box=$('cards');
   box.scrollLeft=active.offsetLeft-box.offsetLeft-(box.clientWidth-active.offsetWidth)/2;
   box.scrollTop=active.offsetTop-box.offsetTop-(box.clientHeight-active.offsetHeight)/2
 }
 $('position').textContent=(n?index+1:0)+' / '+n;
 $('empty').hidden=!!card;$('empty').textContent='Add a card to write here. '+ending[act];
 $('form').disabled=$('remove').disabled=$('play').disabled=!card;
 $('duplicate').disabled=!card||n>=250;$('add').disabled=n>=250;
 $('up').disabled=!index;$('down').disabled=index>=n-1;
 $('scene').value=card?.scene||'peace';$('portrait').value=card?.portrait||'none';
 $('title').value=card?.title||'';$('words').value=card?.text||'';
 update()
}
$('act').onchange=e=>{act=e.target.value;index=0;render()};
function insert(card){
 change(()=>{index=list().length?index+1:0;list().splice(index,0,card)});
 $('words').focus()
}
$('add').onclick=()=>insert({scene:current()?.scene||({intro:'sky',victory:'attack',wake:'wake'})[act],portrait:'none',title:'',text:''});
$('duplicate').onclick=()=>insert({...current()});
$('remove').onclick=()=>change(()=>{list().splice(index,1);index=Math.max(0,Math.min(index,list().length-1))});
function move(delta){change(()=>{const [c]=list().splice(index,1);index+=delta;list().splice(index,0,c)})}
$('up').onclick=()=>move(-1);$('down').onclick=()=>move(1);
$('undo').onclick=()=>restore(undo,redo);$('redo').onclick=()=>restore(redo,undo);
for(const field of ['title','words','scene','portrait']){
 const el=$(field),prop=field==='words'?'text':field;
 el.onblur=()=>{editing=null};
 el.oninput=()=>{
   const c=current();
   if(editing!==field||el.tagName==='SELECT')remember();
   editing=field;
   if(field==='portrait'&&(!c.title||c.title===names[c.portrait]))$('title').value=c.title=names[el.value];
   c[prop]=el.value;
   save();update()
 }
}
$('name').onclick=()=>{
 const el=$('words');
 if(el.value.length-el.selectionEnd+el.selectionStart+8>480)return;
 el.setRangeText('{player}',el.selectionStart,el.selectionEnd,'end');el.oninput();el.focus()
};
function stop(){
 playing=false;document.body.classList.remove('playing');$('stop').hidden=true;
 $('form').disabled=false;$('stop').blur();render()
}
$('play').onclick=()=>{
 playing=true;document.body.classList.add('playing');$('stop').hidden=false;
 $('form').disabled=true;$('stop').focus();preview(true)
};
$('stop').onclick=stop;
window.addEventListener('keydown',e=>{if(playing&&e.key==='Escape')stop()});
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==$('preview').contentWindow)return;
 if(e.data?.type==='ready'){ready=true;preview()}
 if(e.data?.type==='advance'){
   if(index+1<list().length){index++;render();$('form').disabled=playing}
   else if(playing)stop()
 }
});
$('files').onclick=()=>$('drawer').showModal();
$('close').onclick=()=>$('drawer').close();
$('export').onclick=()=>{
 const blob=new Blob([JSON.stringify(story,null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);
 a.download='RootboundAfter-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
 $('drawer').append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
};
function replace(data){
 if(!confirm('Replace this draft? You can undo until you leave the editor.'))return;
 change(()=>{story=data;act='intro';index=0});$('drawer').close()
}
$('reset').onclick=()=>replace(validate(openingStory));
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 e.target.value='';
 try{
   if(file.size>4000000)throw Error('File exceeds 4 MB.');
   replace(validate(JSON.parse(await file.text())))
 }catch(error){alert('Cannot import this file. '+error.message)}
};
render();$('preview').src='../play/?preview';
})();
