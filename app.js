const $=s=>document.querySelector(s),canvas=$('canvas'),base={style:'Original',face:'Freddie',floof:50,ink:'#39262b',accent:'#e67b31',build:50,head:50,fur:50,ears:50,angle:50,paws:50,tail:50,plume:50,curve:'Full',toes:'Soft',earType:'Pointed',coat:'#c99d62',mark:'#fff0cc',eye:'#dcba2c',pattern:'Natural'};
let d={...base},page='Body',F,yaw=-39,time=0,playing=true,zoom=1,last=0,timer;
const icon=(path,box=24)=>'<svg aria-hidden="true" viewBox="0 0 '+box+' '+box+'"><path d="'+path+'"/></svg>';
const paths={Face:'M3 6L8 8H16L21 6V15L17 20H7L3 15ZM8 12V13M16 12V13M11 16H13',Pattern:'M3 4H21V20H3ZM9 4L3 12M16 4L4 20M21 7L11 20M21 15L17 20',Body:'M5 18Q1 16 3 9L3 3L8 6Q12 5 15 6L20 3V10Q22 16 17 18Q11 22 5 18ZM7 11V12M16 11V12M10 15Q12 17 14 15',Coat:'M4 20Q3 3 21 3Q21 18 8 18M3 21L16 8M9 15V10M12 12H17',Ears:'M2 18Q3 8 5 3Q9 4 12 10Q15 4 19 3Q22 9 22 18M6 14L7 9L9 12M15 12L17 9L18 14',Tail:'M4 20C19 23 24 7 17 4C10 1 7 12 12 12C15 12 13 8 15 9Q17 15 5 15Z',Paws:'M6 20Q2 18 8 13Q12 7 16 13Q22 18 18 20Q16 21 12 19Q8 21 6 20ZM3 8a1.7 2.5 0 1 0 .1 0M9 3a1.7 2.5 0 1 0 .1 0M15 3a1.7 2.5 0 1 0 .1 0M21 8a1.7 2.5 0 1 0 .1 0',
left:'M9 4L2 10L9 16M3 10H14Q22 10 21 16Q20 20 13 20',right:'M15 4L22 10L15 16M21 10H10Q2 10 3 16Q4 20 11 20',pause:'M8 5V19M16 5V19',zoom:'M16 16L22 22M10 2a8 8 0 1 0 .1 0M6 10H14M10 6V14',photo:'M2 7H7L9 4H15L17 7H22V20H2ZM12 9a4 4 0 1 0 .1 0',reset:'M3 4V10H9M3 10A9 9 0 1 1 5 18',load:'M2 5H9L12 8H22V20H2Z',random:'M3 3H21V21H3ZM7 7h1v1H7ZM16 16h1v1h-1ZM12 12h.5v.5H12ZM16 7h1v1h-1ZM7 16h1v1H7Z',save:'M3 12L10 19L21 5'};
for(let id in paths)if($('#'+id))$('#'+id).innerHTML=icon(paths[id])+({random:'Randomize',save:'Save cat'}[id]||'');
function note(t){clearTimeout(timer);$('#msg').textContent=t;timer=setTimeout(()=>$('#msg').textContent='',2400)}
function update(){F?.update(d);draw()}
function draw(){if(!F)return;let clip=$('#pose').value;F.draw({clip,time,yaw,pitch:13,scale:(clip==='Sit'?146:136)*zoom,headScale:1.34+(d.head-50)*.005,headLift:12,headTurn:Math.max(-30,Math.min(30,yaw))*Math.min(1,(180-Math.abs(yaw))/55),cx:0,cy:.79/zoom,shadow:true,whiskers:true})}
function frame(now){if(now-last>65){if(playing){time+=Math.min(.12,(now-last)*.001);draw()}last=now}requestAnimationFrame(frame)}
fetch('freddie.glb').then(r=>r.arrayBuffer()).then(b=>{F=Freddie(canvas,b);for(let n in F.clips)$('#pose').add(new Option(n,n));update();requestAnimationFrame(frame)}).catch(e=>{$('#msg').textContent=e.message;console.error(e)})
function turn(v){yaw=((yaw+v+540)%360)-180;draw()}
let drag;canvas.onpointerdown=e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(drag!=null){turn((drag-e.clientX)*.65);drag=e.clientX}};canvas.onlostpointercapture=()=>drag=null;
$('#left').onclick=()=>turn(-45);$('#right').onclick=()=>turn(45);
$('#pose').onchange=()=>{time=0;draw()};$('#pause').onclick=e=>{playing=!playing;e.currentTarget.innerHTML=icon(playing?paths.pause:'M6 4L20 12L6 20Z');e.currentTarget.title=playing?'Pause animation':'Play animation'};
$('#zoom').onclick=()=>{zoom=zoom===1?1.35:zoom>1?.73:1;draw()};
$('#photo').onclick=()=>{draw();let a=document.createElement('a');a.download=($('#name').value||'Cat')+'.png';a.href=canvas.toDataURL();a.click()};
const styles={
 Original:['#c99d62','#33201b','#f0b960'], Solid:['#919ba8','#423031','#c58142'],
 Calico:['#fff0cc','#322632','#ea782c'],Tabby:['#df9148','#693326','#ba6632'],
 Bengal:['#efaf63','#46252a','#bb6127'],Tortie:['#3b2b31','#dc702e','#f5be75'],
 Tuxedo:['#302b37','#fff8e8','#aaaabe'],Colourpoint:['#f2dcb6','#584143','#885f51'],
 Spotted:['#ccac91','#49343a','#864a2b'],Harlequin:['#fff1da','#4a4249','#cb7235'],
 Marbled:['#a2a6b0','#414253','#edeacd']
};
function chip(key,v){
 const el=document.createElement('canvas');el.width=24;el.height=16;let g=el.getContext('2d');
 if(key==='style'){
 const [coat,ink,accent]=styles[v],paint=makePaint({...base,style:v==='Original'?'Tabby':v,coat,ink,accent});
 for(let i=0;i<24;i++)for(let j=0;j<16;j++){
 let rgb=paint(.27,1-j*.065,(i-12)*.055);g.fillStyle='rgb('+rgb.join(',')+')';g.fillRect(i,j,1,1)}
 }else{
 let [w,h,t,q]=faces[v];g.fillStyle='#463127';
 for(let j=0;j<16;j++)for(let i=0;i<24;i++){
 let x=Math.abs(i-11.5),y=(j-8)/h;
 if(x<8*(w+q*y/6)*Math.sqrt(Math.max(0,1-y*y/39))+(1-t)*Math.max(0,3-Math.abs(y-2)*1.6)||j<6&&x<8&&x>7-j)g.fillRect(i,j,1,1)}
 g.fillStyle='#fee1a0';for(let x of [7,15])g.fillRect(x,7,2,2);g.fillRect(11,10,2,1)
 }
 return el
}
let groups={Body:[['type','Body shape','Lean','Classic','Stocky'],['build','Body width'],['head','Head size'],['fur','Fur length']],Face:[['face','Face shape',...Object.keys(faces)],['floof','Floof'],['eye','Eye colour']],Pattern:[['style','Coat pattern',...Object.keys(styles)]],Ears:[['earType','Ear shape','Pointed','Round','Folded'],['ears','Ear height'],['angle','Outward tilt']],Tail:[['curve','Tail shape','Full','Hook','Bob'],['tail','Length'],['plume','Thickness']],Paws:[['toes','Paw shape','Soft','Wide','Long'],['paws','Paw size']],Coat:[['pattern','Markings','Natural','Socks','Bib','Points','Bands'],['coat','Base coat'],['ink','Pattern colour'],['accent','Third colour'],['mark','Marking colour']]};
let colors=['#c99d62','#d26e32','#804435','#38323c','#828898','#fff0cc','#e59e98','#8ba088'];
function cat(i){let x=8-i*4;return icon('M17 29Q11 27 12 19L12 6L24 12Q31 10 37 12L48 6L48 19Q50 26 44 29Q32 36 17 29ZM21 20v2M39 20v2M28 25q2 3 4 0M17 30Q'+x+' 49 15 55H45Q'+(60-x)+' 48 43 30M24 42V55M36 42V55M30 51V55M47 51C62 49 55 35 52 39',60)}
function render(){
 $('nav').innerHTML=Object.keys(groups).map(n=>'<button class="'+(page===n?'on':'')+'">'+icon(paths[n])+n+'</button>').join('');
 for(let el of $('nav').children)el.onclick=()=>{page=el.textContent;render()};
 let fields=$('#fields');
 const scroll=fields.dataset.tab===page?fields.scrollTop:0;
 fields.dataset.tab=page;fields.replaceChildren();
 if(page==='Pattern'){
 let txt=document.createElement('div');txt.className='hint';txt.textContent='Choose a pattern, then edit colours and markings in Coat.';fields.append(txt)
 }
 for(let [key,label,...opts] of groups[page]){
 if(key==='ink'&&['Solid','Original'].includes(d.style)||key==='accent'&&!['Calico','Tortie','Bengal'].includes(d.style))continue;
 let g=document.createElement('div');g.className='group';fields.append(g);g.innerHTML='<label for="'+key+'">'+label+'</label>';
 if(opts.length){
 let wrap=document.createElement('div');wrap.className='choices '+(key==='type'?'types':'');if(key==='face'||key==='style')wrap.classList.add(key);g.append(wrap);
 opts.forEach((v,i)=>{let b=document.createElement('button');wrap.append(b);b.innerHTML=(key==='type'?cat(i):'')+v;
 if(key==='face'||key==='style')b.prepend(chip(key,v));
 if(key==='type'?i===(d.build<34?0:d.build>66?2:1):d[key]===v)b.className='on';
 b.onclick=()=>{if(key==='type'){d.build=[15,50,90][i];d.head=[36,50,62][i]}else if(key==='style'){
 if(d.style!==v){d.style=v;[d.coat,d.ink,d.accent]=styles[v]}
 }else d[key]=v;render();update()}})
 }else if(typeof d[key]==='number'){
 g.innerHTML='<div class=row>'+g.innerHTML+'<output>'+d[key]+'</output></div><input type=range id='+key+' value='+d[key]+' style="--p:'+d[key]+'%">';
 g.lastChild.oninput=e=>{let v=d[key]=+e.target.value;g.querySelector('output').value=v;e.target.style.setProperty('--p',v+'%');if(key==='build')fields.querySelectorAll('.types button').forEach((b,i)=>b.classList.toggle('on',i===(v<34?0:v>66?2:1)));update()}
 }else{
 let wrap=document.createElement('div');wrap.className='palette';g.append(wrap);
 for(let v of key==='eye'?['#dcba2c','#ef7b39','#a8d769','#49c7a8','#8ddafa','#617ae1','#d4a2fa','#fa9494']:colors){let b=document.createElement('button');b.style.background=v;b.title=label+' '+v;if(v===d[key])b.className='on';wrap.append(b);b.onclick=()=>{d[key]=v;if(key==='mark'&&d.pattern==='Natural')d.pattern='Socks';update();render()}}
 let picker=document.createElement('input');picker.type='color';picker.value=d[key];picker.id=key;wrap.append(picker);picker.oninput=()=>{d[key]=picker.value;if(key==='mark'&&d.pattern==='Natural')d.pattern='Socks';update()};picker.onchange=render
 }
 }
 fields.scrollTop=scroll;
}
$('#reset').onclick=()=>{d={...base};$('#name').value='Freddie';yaw=-39;zoom=1;$('#pose').value='Sit';time=0;update();render()};
const pick=a=>a[Math.floor(Math.random()*a.length)];
$('#random').onclick=()=>{for(let k in d)if(typeof d[k]==='number')d[k]=Math.floor(Math.random()*101);for(let l of Object.values(groups))for(let [k,,...a] of l)if(a.length&&k!=='type')d[k]=pick(a);d.coat=pick(colors);d.mark=pick(colors.filter(c=>c!==d.coat));if(!['Original','Solid'].includes(d.style))[d.coat,d.ink,d.accent]=styles[d.style];d.eye=pick(['#dcba2c','#98d78f','#8ddafa']);render();update()};
function cats(){return JSON.parse(localStorage.getItem('grove-cats')||'[]')}
$('#save').onclick=()=>{try{let a=cats(),name=$('#name').value.trim()||'Unnamed';a.unshift({name,d});localStorage.setItem('grove-cats',JSON.stringify(a));note(name+' saved on this device')}catch{note('Browser storage unavailable')}};
$('#load').onclick=()=>{let a;try{a=cats()}catch{return note('Browser storage unavailable')}let box=$('#slots');box.textContent=a.length?'':'Save a cat to keep it in this browser.';a.forEach(({name,d:data},i)=>{let r=document.createElement('div');r.className='row';r.innerHTML='<b></b><button>Load</button><button>Delete</button>';r.firstChild.textContent=name;r.children[1].onclick=()=>{d={...base,...data};$('#name').value=name;update();render();$('dialog').close()};r.lastChild.onclick=()=>{if(confirm('Delete '+name+'?')){a.splice(i,1);localStorage.setItem('grove-cats',JSON.stringify(a));$('#load').click()}};box.append(r)});$('dialog').showModal()};$('#close').onclick=()=>$('dialog').close();render()

// Render the clearing on a matching low-resolution grid.
const grove=new Image();grove.onload=()=>{
 let bg=document.createElement('canvas');bg.width=bg.height=172;const g=bg.getContext('2d');
 g.drawImage(grove,0,0,172,172);
 // Keep the pixel grid intact. Roll off the bright sunlight and mute the cyan cast.
 const frame=g.getImageData(0,0,172,172),p=frame.data;
 for(let i=0;i<p.length;i+=4){
   const l=.24*p[i]+.65*p[i+1]+.11*p[i+2];
   const high=Math.max(0,l-95);
   const tone=9+.93*l-.0021*high*high;
   const chroma=.83-.0014*high;
   p[i]=tone+chroma*(p[i]-l)+.04*l;
   p[i+1]=tone+chroma*(p[i+1]-l);
   p[i+2]=tone+chroma*(p[i+2]-l)+3-.032*l;
 }
 g.putImageData(frame,0,0);
 document.querySelector('section').style.setProperty('--grove','url('+bg.toDataURL()+')')
};grove.src='grove.png';

// Keep the current design when returning from the field, without changing saved cats.
$('#sandbox').onclick=$('#walk').onclick=()=>{
 try{sessionStorage.setItem('walkCat',JSON.stringify({d,name:$('#name').value.trim()||'Freddie'}))}catch{}
};
try{
 const selected=JSON.parse(sessionStorage.getItem('walkCat')||localStorage.getItem('rootboundAfter.profile.v1'));
 if(selected?.d){d={...base,...selected.d};$('#name').value=selected.name;render();update()}
}catch{}
