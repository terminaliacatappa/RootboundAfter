/* Rootbound After / Unrooted encounters. No global input handlers. */
(()=>{
'use strict';
const enemies={
  mimosa:['Mimosa',16,7,0,17,'Thorn'],
  pandan:['Pandan',27,8,3,10,'Blade'],
  pitcher:['Pitcher',25,8,1,13,'Drain'],
  fern:['Nest fern',21,6,1,15,'Spore'],
  banyan:['Banyan',90,13,2,13,'Root lash']
};
const guests=[
 ['Mochi','Tuxedo','#28243a','#fff4d5','Round',16],
 ['Bean','Tabby','#e09a4a','#8c4129','Kitten',13],
 ['Soot','Solid','#8193a4','#353954','Wedge',11]
];
window.tutorialGuests=()=>guests.map(([name,style,coat,ink,face,speed],i)=>({
 id:'guest'+i,name,species:'cat',level:1,hp:30,maxHp:30,attack:9,defense:2,speed,
 design:{face,style,coat,ink,accent:'#e57233',eye:i===0?'#a9ec9c':'#ffcd5b',mark:'#fff0cc',pattern:'Natural',
  head:50,floof:40,build:45,fur:50,ears:50,angle:50,paws:50,tail:50,plume:50,curve:'Full',toes:'Soft',earType:'Pointed'}
}));

// Paint one 64-pixel sprite for each of eight poses per species.
// The stems bend above the root collar, while the rootlets step in alternation.
const atlas=new Map();
function plant(kind,frame){
 const key=kind+frame;
 if(atlas.has(key))return atlas.get(key);
 const c=document.createElement('canvas');c.width=c.height=64;
 const g=c.getContext('2d'),wave=Math.sin(frame*Math.PI/4),bob=Math.round(wave*1.6);
 function dot(x,y,col,w=1,h=1){g.fillStyle=col;g.fillRect(Math.round(x),Math.round(y),w,h)}
 function line(x,y,X,Y,col,w=1){
   const n=Math.max(1,Math.ceil(Math.max(Math.abs(X-x),Math.abs(Y-y))));
   for(let i=0;i<=n;i++)dot(x+(X-x)*i/n-(w>>1),y+(Y-y)*i/n-(w>>1),col,w,w)
 }
 function ellipse(x,y,a,b,col){
   for(let j=-b;j<=b;j++){const r=Math.round(a*Math.sqrt(1-j*j/(b*b)));dot(x-r,y+j,col,1+r*2)}
 }
 const dark='#302839',wood='#764335',oak='#bc7950',leaf='#23644b',mint='#8ec152',lime='#d2e36b',pine='#174539';
 let seed=1958;
 function rand(n){seed=seed*16807%2147483647;return seed%n}
 function limb(x,y,X,Y,w){
   line(x,y,X,Y,dark,w+2);line(x,y,X,Y,wood,w);
   if(w>=2)line(x-1,y,X-1,Y,oak,Math.max(1,w-2))
 }
 const boss=kind==='banyan';
 const off=boss?0:kind==='pandan'?-6:2;
 for(let i=-3;i<=3;i++){
   const X=32+i*5,bend=42+rand(8)+bob;
   const Y=58+rand(4)-Math.max(0,Math.sign(i)*bob);
   limb(32,40+off,X,bend,3);
   limb(X,bend,X+i,Y-3,2);
   line(X+i,Y-3,X+i+Math.sign(i)*3,Y,oak,2)
 }
 limb(32,49,31+bob,32+off,boss?12:6);
 if(kind==='mimosa'){
   // Paired leaflets on forked pinnae and round pink flower heads.
   for(const [u,v] of [[8,22],[54,34],[11,37],[48,20],[33,10]]){
     const x=u+wave*2,y=v+bob;
     line(32,41,x,y,pine,3);line(32,41,x,y,mint);
     for(const side of [-1,1]){
       const X=x+side*7,Y=y+6;
       for(let j=0;j<8;j++){
         const xx=X+side*j,yy=Y+j*1.5;
         line(xx,yy,xx+side*3,yy-2,leaf,2);
         line(xx,yy,xx-side*3,yy+1,mint,2)
       }
       line(x,y+4,X,Y,pine);line(X,Y,X+side*7,Y+11,leaf)
     }
   }
   for(const [u,v] of [[14,21],[45,18],[28,10],[39,30]]){
     const x=u+wave,y=v+bob;
     ellipse(x,y,6,5,'#933666');ellipse(x-1,y-1,5,4,'#ea6aa7');
     for(let n=0;n<14;n++){
       const a=n*2.4;line(x,y,x+Math.cos(a)*6,y+Math.sin(a)*6,'#ff9fca');
       dot(x+Math.cos(a)*6,y+Math.sin(a)*6,'#fff2dd')
     }
   }
 }
 if(kind==='pandan'||kind==='fern'){
   const fern=kind==='fern';
   for(let i=-7;i<=7;i++){
     const x=32+Math.sign(i)*(Math.abs(i)*3.7)+wave*2;
     const y=5+Math.abs(i)*3+rand(6)+bob;
     const bend=fern?6:1;
     for(let k=0;k<29;k++){
       const t=k/28,X=32+(x-32)*t*t+Math.sin(t*6)*1.5,Y=41+(y-41)*t-Math.sin(t*Math.PI)*bend;
       const w=fern?Math.round(1+Math.sin(t*Math.PI)*4):Math.round(4.5*(1-t));
       line(X-w,Y,X+w,Y,i%2?pine:leaf,2);line(X-w+1,Y,X,Y,i%2?'#4b993f':mint);
       dot(X-w,Y,fern?lime:'#a4c963');dot(X,Y,fern?'#472e25':mint)
     }
   }
   if(!fern){
     ellipse(43,35,7,8,'#a44529');
     for(let y=0;y<4;y++)for(let x=0;x<3;x++){
       dot(38+x*4+(y%2),29+y*3,y<2?'#ffd05d':'#ff8a3f',3,2)
     }
   }
 }
 if(kind==='pitcher'){
   for(const [X,Y] of [[22,19],[48,9],[38,24]]){
     const x=X+wave*2,y=Y+bob;
     line(31,42,x+6,y-2,leaf,3);
     ellipse(x-3,y+20,8,9,'#a03b45');
     line(x,y+3,x-3,y+20,'#bc4546',11);
     line(x-4,y+5,x-7,y+21,'#f79555',3);
     for(let j=0;j<13;j++)dot(x+rand(7)-4,y+5+rand(19),j%2?'#ffca6c':'#792644',2,1);
     ellipse(x,y+3,8,4,'#ffb153');ellipse(x,y+3,6,2,dark);
     line(x+6,y+2,x+6,y-4,wood,2);ellipse(x+2,y-4,5,2,'#cf5050');
     dot(x-3,y-5,'#ffab6c',6)
   }
 }
 if(boss){
   // Rounded banyan crown, paired figs and suspended aerial roots.
   for(let i=-2;i<=2;i++){
     const x=32+i*11;
     limb(32,42,x,19,5);
     for(let j=0;j<4;j++){
       const u=x+rand(7)-3,v=30+rand(26);
       line(u,16,u+wave*2,v,j%2?wood:oak,j===1?3:1);
       if(j===1)limb(u+wave*2,v,u+2+wave*2,56,2)
     }
   }
   for(let j=0;j<40;j++){
     const x=8+rand(48),y=7+rand(14)+Math.abs(x-32)*.21+wave;
     ellipse(x,y,7,5,pine);ellipse(x-1,y-2,6,4,leaf);
     for(let k=0;k<5;k++)dot(x+rand(10)-6,y-5+rand(5),k===1?lime:mint,3,2);
     if(j%5===0){dot(x-1,y+3,'#ef6250',2,2);dot(x+2,y+2,'#ff9d44',2,2)}
   }
 }
 ellipse(30,41+off+bob,7,4,dark);
 for(const x of [25,32]){
   dot(x,39+off+bob,'#fb5139',4,3);dot(x,40+off+bob,'#ffdb75',3,2)
 }
 const pixels=g.getImageData(0,0,64,64),d=pixels.data;
 for(let i=65;i<4031;i++){
   const a=i*4+3;
   if(d[a]===0&&(d[a-4]===255||d[a+4]===255||d[a-256]===255||d[a+256]===255)){
     d[a]=254;d[a-3]=29;d[a-2]=27;d[a-1]=28
   }
 }
 g.putImageData(pixels,0,0);
 atlas.set(key,c);return c
}
window.drawUnrooted=function(ctx,id,x,y,size,time=0,dir=-1){
 const frame=plant(id,Math.floor(time*6)%8);
 ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));ctx.scale(dir===1?-1:1,1);
 ctx.fillStyle='#20392566';ctx.beginPath();ctx.ellipse(0,0,size*.39,size*.1,0,0,Math.PI*2);ctx.fill();
 ctx.drawImage(frame,-size*.5,-size*.96,size,size);ctx.restore()
};
const actions={
 cat:['Flurry','Hit all foes'],
 pigeon:['Balm','Heal all allies'],
 otter:['Surge','Pierce armour']
};
function actionIcon(i){
 const paths=['M13 1H15V5H13V7H11V9H9V11H7V9H5V7H7V5H9V3H13ZM2 6H4V8H6V10H8V12H10V14H7V12H5V14H3V16H0V13H2V11H4V9H2Z',
 'M7 0H9V4H11V6H15V8H11V10H9V15H7V10H5V8H1V6H5V4H7ZM12 1H14V3H12ZM2 11H4V13H2Z',
 'M6 1H10V2H13V3H15V9H13V11H11V13H9V15H7V13H5V11H3V9H1V3H3V2H6ZM7 4V7H4V9H7V12H9V9H12V7H9V4Z'];
 return '<svg viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><path fill-rule="evenodd" fill="currentColor" d="'+paths[i]+'"/></svg>'
}
const alive=u=>u.hp>0;
const hit=(atk,def)=>Math.max(1,Math.round(atk)-def);
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const short=s=>String(s).slice(0,14);
function order(units,count){
 const list=units.filter(alive).map(u=>({u,t:u.at})),queue=[];
 while(list.length&&queue.length<count){
   list.sort((a,b)=>a.t-b.t||b.u.speed-a.u.speed||a.u.slot-b.u.slot);
   queue.push(list[0].u);list[0].t+=100/list[0].u.speed
 }
 return queue
}
function paint(ctx,u,x,y,size,pose,t){
 if(u.foe)window.drawUnrooted(ctx,u.kind,x,y,size,t,-1);
 else window.drawHero(ctx,u,x,y,size,pose,t,1)
}
function partyMember(u,i){return {...u,hp:clamp(u.hp??u.maxHp,0,u.maxHp),slot:i,at:100/u.speed,guard:false,turns:0}}
function makePlant(kind,i){
 const [name,hp,attack,defense,speed,move]=enemies[kind];
 return {name,kind,id:'root-'+i,foe:true,hp,maxHp:hp,attack,defense,speed,move,slot:i+4,at:100/speed,turns:0}
}
function chooseTarget(actor,team,tutorial){
 if(tutorial&&actor.slot===4&&actor.turns===0&&alive(team[0]))return team[0];
 const options=team.filter(alive);
 const guarding=options.find(u=>u.guard);
 return guarding||options[(actor.turns+actor.slot)%options.length]
}
function intent(u){
 if(u.kind==='banyan'&&u.turns%3===2)return 'Upheaval';
 if(u.kind==='fern'&&u.turns%2===0)return 'Regrow';
 return u.move
}
window.startBattle=function({root,party,enemies:enemyIds,background,tutorial=false,onEnd}){
 let original=party.slice(0,4);
 if(tutorial&&original.length<4)original=original.concat(window.tutorialGuests().slice(original.length-1));
 const team=original.map(partyMember),foes=enemyIds.map(makePlant),units=team.concat(foes);
 if(tutorial){team[0].at=0;foes[0].at=1}
 const labels=new Map();
 let active,target=foes[0],charge=0,orders=0,locked=true,closed=false,finished=false,frame=0,last=-Infinity,flash=null;
 root.classList.add('ra-battle');root.hidden=false;
 root.innerHTML=`
 <div class="bt-field">
   <canvas class="bt-bg" width="256" height="256"></canvas>
   <div class="bt-strip">
     <div class="bt-caption">Turn order</div>
     <div class="bt-order" aria-label="Upcoming turns"></div>
   </div>
   <div class="bt-stage"><canvas class="bt-sprites" aria-hidden="true"></canvas></div>
 </div>
 <div class="bt-command">
   <div class="bt-status"><div class="bt-gold bt-step"></div><div class="bt-msg" aria-live="polite"></div></div>
   <div class="bt-actor">
     <canvas width="56" height="50" class="bt-icon"></canvas>
     <div class="bt-name"></div>
     <div class="bt-power"><span>Focus</span><div></div></div>
   </div>
   <div class="bt-menu"></div>
 </div>`;
 const $=name=>root.querySelector('.bt-'+name);
 const stage=$('stage'),canvas=$('sprites'),ctx=canvas.getContext('2d');
 if(background){
   const img=new Image();
   img.onload=()=>{if(!closed)$('bg').getContext('2d').drawImage(img,0,0,256,256)};
   img.src=background
 }
 const say=(heading,text)=>{
   $('step').textContent=heading;$('msg').textContent=text
 };

 function unitTitle(u){
   return u.name+'  '+u.hp+'/'+u.maxHp+' HP'
 }
 function targetTitle(){
   return 'Target / '+unitTitle(target)
 }
 const mark=new Map();
 for(const u of units){
   const el=document.createElement(u.foe?'button':'div');el.className='bt-unit'+(u.foe?' bt-foe':'');
   el.innerHTML='<i></i><span></span><div><b></b></div>';
   if(u.foe){
     el.type='button';
     el.addEventListener('click',()=>{
       if(locked||!alive(u))return;
       target=u;showTurn()
     })
   }
   stage.appendChild(el);mark.set(u,el)
 }
 function indicators(){
   for(const u of units){
     const el=mark.get(u);
     el.hidden=!alive(u);
     el.classList.toggle('bt-now',u===active);
     el.classList.toggle('bt-selected',u===target&&!locked);
     el.classList.toggle('bt-guard',!!u.guard);
     el.setAttribute('aria-label',unitTitle(u));
     if(u.foe)el.disabled=locked;
     el.querySelector('b').style.width=(u.hp/u.maxHp*100)+'%';
     el.querySelector('span').textContent=(u.guard?'Guard ':u.foe&&intent(u)==='Upheaval'?'! ':'')+u.hp
   }
 }
 function portrait(c,u){
   const g=c.getContext('2d');g.imageSmoothingEnabled=false;g.clearRect(0,0,c.width,c.height);
   paint(g,u,c.width*.5,c.height*.88,c.height*.78,'Sit',0)
 }
 function queue(){
   const el=$('order');
   el.replaceChildren();
   for(const u of order(units,7)){
     const c=document.createElement('canvas');c.width=52;c.height=44;
     c.setAttribute('aria-label',u.name);c.title=unitTitle(u)+' / '+u.speed+' SPD';
     c.className=u.foe?'bt-bad':'bt-good';portrait(c,u);el.appendChild(c)
   }
 }
 function buttons(unit=active){
   const menu=$('menu');menu.replaceChildren();
   const [skill,hint]=actions[unit.species]||actions.cat;
   const opts=[['Strike',hit(unit.attack,target.defense)+' dmg  +1'],[skill,hint],['Guard','Heal 5  +1']];
   opts.forEach(([name,note],i)=>{
     const b=document.createElement('button');b.type='button';b.className='bt-action';
     b.innerHTML=actionIcon(i)+'<strong>'+name+'</strong><small>'+note+'</small>';
     b.disabled=i===1&&charge<2;
     if(i===1)b.title='Costs 2 focus';
     if(tutorial&&(orders===0&&i===0||orders===1&&i===1||orders===2&&i===2))b.classList.add('bt-hint');
     b.onclick=()=>{if(!locked&&!(i===1&&charge<2))perform(i)};
     menu.appendChild(b)
   })
 }
 function focus(){
   const box=$('power').querySelector('div');
   box.innerHTML=Array.from({length:4},(_,i)=>'<b class="'+(i<charge?'bt-lit':'')+'"></b>').join('');
   box.setAttribute('aria-label',charge+' of 4 focus')
 }
 function showTurn(){
   indicators();buttons();focus();
   if(tutorial&&orders===0)say('1 of 4 / Aim at '+target.name,'Tap a plant to aim. Strike it to gain 1 focus.');
   else if(tutorial&&orders===1)say('2 of 4 / Shared focus','Spend 2 of your shared focus on Flurry to hit every plant.');
   else if(tutorial&&orders===2)say('3 of 4 / Guard','Guard heals 5 HP. Draw attacks at half damage for one turn.');
   else if(tutorial&&orders===3)say('4 of 4 / Turn order','First portrait acts now. Faster fighters act more often.');
   else if(foes.some(u=>alive(u)&&intent(u)==='Upheaval'))say(targetTitle(),'Banyan will hit everyone next turn. Guard or finish it now.');
   else say(targetTitle(),charge<2?'Strike or Guard to gain 1 focus. A special move costs 2.':'Special ready / '+(active.species==='pigeon'?'Heal the party for 9 HP.':active.species==='otter'?'Deal double attack, ignoring armour.':'Strike all foes for 120% attack.'))
 }
 function enter(){
   if(closed)return;
   if(!team.some(alive)||!foes.some(alive)){finish(team.some(alive));return}
   active=order(units,1)[0];active.guard=false;
   if(!alive(target))target=foes.find(alive);
   portrait($('icon'),active);
   $('name').textContent=unitTitle(active);
   queue();focus();indicators();
   if(active.foe){
     locked=true;
     if(!$('menu').children.length){
       buttons(order(team,1)[0]);
       for(const b of $('menu').children)b.disabled=true
     }
     const victim=chooseTarget(active,team,tutorial),move=intent(active);
     say('Unrooted / '+active.name,move==='Regrow'?'Regrow / Healing the Unrooted':move==='Upheaval'?'Upheaval / All allies targeted':move+' → '+victim.name);
     later(()=>perform(0,victim),400)
   }else{locked=false;showTurn()}
 }
 function later(fn,ms){
   setTimeout(()=>{if(!closed)fn()},ms)
 }
 function perform(choice,victim){
   locked=true;
   for(const b of $('menu').children)b.disabled=true;
   indicators();
   const foe=active.foe;
   const move=foe?intent(active):choice===1?(actions[active.species]||actions.cat)[0]:choice===2?'Guard':'Strike';
   const heal=move==='Regrow'||move==='Balm'||move==='Guard';
   const defenders=foe?team:foes;
   const destinations=(move==='Regrow'?foes:move==='Balm'?team:move==='Guard'?[active]:move==='Flurry'||move==='Upheaval'?defenders:[foe?victim:target]).filter(alive);
   const result=[];
   if(!foe){orders++;charge=choice===1?charge-2:Math.min(4,charge+1);focus()}
   flash={start:performance.now(),actor:active,heal,destinations,result};
   say((foe?'Unrooted':'Party')+' / '+active.name,move+'!');
   later(()=>{
     if(move==='Guard')active.guard=true;
     for(const u of destinations){
       if(heal){
         const amount=Math.min(u.maxHp-u.hp,move==='Balm'?9:5);u.hp+=amount;
         result.push({u,value:'+'+amount,good:true})
       }else{
         const raw=move==='Surge'?active.attack*2:hit(active.attack*(move==='Flurry'?1.2:move==='Upheaval'?.78:1),u.defense);
         const damage=Math.min(u.hp,u.guard?Math.ceil(raw*.5):raw);
         u.hp-=damage;
         result.push({u,value:'-'+damage});
         if(move==='Drain'){
           const amount=Math.min(active.maxHp-active.hp,Math.ceil(damage/2));
           active.hp+=amount;if(amount)result.push({u:active,value:'+'+amount,good:true})
         }
       }
     }
     indicators();
     $('name').textContent=unitTitle(active);
     const struck=result.filter(r=>!r.good);
     const fell=destinations.every(u=>!u.hp);
     if(struck.length===1)say(active.name+' / '+move,short(destinations[0].name)+(fell?' fell.':' lost '+struck[0].value.slice(1)+' HP.'));
     if(foe&&tutorial&&active.slot===4&&active.turns===0&&charge<2){charge=2;focus();say('Hit / +1 focus','The first hit stings. Your companions rally.')}
   },215);
   later(()=>{
     flash=null;active.at+=100/active.speed;active.turns++;enter()
   },800)
 }
 function finish(won){
   locked=finished=true;indicators();
   say(won?'Victory':'Defeat',won?(tutorial?'The Unrooted retreat. Your leg aches.':'The path ahead is clear.'):'Your party can no longer fight.');
   $('actor').hidden=true;
   $('menu').innerHTML='<button type="button" class="bt-finish">'+(won?'Continue':tutorial?'Try again':'Return to park')+' ▸</button>';
   $('menu').firstChild.onclick=()=>{
     if(closed)return;
     closed=true;cancelAnimationFrame(frame);root.replaceChildren();root.classList.remove('ra-battle');root.hidden=true;
     if(!won&&tutorial){window.startBattle({root,party,enemies:enemyIds,background,tutorial,onEnd});return}
     onEnd({won,party:party.map((u,i)=>({...u,hp:team[i].hp}))})
   }
 }
 // The playfield is laid out in CSS pixels so touch targets and sprites stay aligned.
 let lastW=0,lastH=0;
 function layout(w,h){
   canvas.width=lastW=w;canvas.height=lastH=h;ctx.imageSmoothingEnabled=false;
   const wide=w/h>1.5;
   const height=Math.floor(Math.min(w*.18,h*(wide?.24:.174),108));
   const group=(list,foe)=>list.forEach((u,i)=>{
     const n=list.length,p=i-(n-1)/2;
     const size=height*(u.kind==='banyan'?1.55:1);
     const col=n===1?.29:(i%2===0?.32:.145);
     const x=w*(foe?1-col:col),y=h*(.59+p*(wide?.143:.168)+(n===1?.09:0));
     labels.set(u,{x,y,size});
     const el=mark.get(u);
     el.style.left=x+'px';el.style.top=y+'px';
     el.style.width=Math.round(clamp(size,44,w*.24))+'px';
     el.style.height=Math.round(Math.max(38,size))+'px'
   });
   group(team,false);group(foes,true)
 }
 function render(now){
   if(closed)return;
   frame=requestAnimationFrame(render);
   if(now-last<(flash?29:85))return;
   last=now;
   const w=stage.clientWidth,h=stage.clientHeight;
   if(!w||!h)return;
   if(w!==lastW||h!==lastH)layout(w,h);
   ctx.clearRect(0,0,w,h);
   const t=now*.001,age=flash?(now-flash.start)*.001:0;
   const phase=Math.min(1,age/.47),lunging=flash&&!flash.heal;
   const source=flash?.actor;
   const order=[...units].sort((a,b)=>labels.get(a).y-labels.get(b).y);
   for(const u of order){
     const pos=labels.get(u),struck=flash?.destinations.includes(u);
     if(!alive(u)&&(!struck||age>.5))continue;
     ctx.save();
     let {x,y,size}=pos;
     const acting=source===u,dir=u.foe?-1:1;
     if(acting&&lunging){
       const end=labels.get(flash.destinations[0]);
       const dash=Math.sin(Math.PI*phase);
       x+=dash*(end.x-x-dir*size*.86)*.87;
       y+=dash*(end.y-y)-dash*size*.12
     }
     if(struck&&age>.21&&age<.47&&!flash.heal)x+=Math.sin(age*94)*4;
     if(!alive(u))ctx.globalAlpha=clamp(1-(age-.21)*3.5,0,1);
     if(!finished&&u===active){
       ctx.beginPath();ctx.ellipse(x,y,size*.6,size*.155,0,0,Math.PI*2);
       ctx.fillStyle=u.foe?'#eb493f8c':'#ffdb7882';ctx.fill();
       ctx.lineWidth=2;ctx.strokeStyle=u.foe?'#ffb39a':'#ffeda1';ctx.stroke()
     }
     const pose=acting&&lunging?'Swat':'Sit';
     paint(ctx,u,x,y,size,pose,pose==='Swat'?Math.min(.69,age):t+u.slot*.44);
     if(struck&&age>.2&&age<.51){
       for(let i=0;i<13;i++){
         const f=(age-.2)/.31,a=i*2.4,d=size*(.18+.53*f);
         ctx.fillStyle=i%2?'#fff4b7':flash.heal?'#73ebac':'#f18141';
         ctx.fillRect(Math.round(x+Math.cos(a)*d),Math.round(y-size*.48+Math.sin(a)*d),5-Math.floor(f*4),5-Math.floor(f*4))
       }
     }
     ctx.restore()
   }
   if(flash){
     ctx.font='24px "Grove Pixel",monospace';ctx.textAlign='center';
     for(const r of flash.result){
       const {x,y,size}=labels.get(r.u),py=Math.max(24,y-size*.9-28*(age-.2));
       ctx.fillStyle='#231e24';ctx.fillText(r.value,x+2,py+2);
       ctx.fillStyle=r.good?'#a7ffc2':'#fff5c5';ctx.fillText(r.value,x,py)
     }
   }
 }
 enter();frame=requestAnimationFrame(render)
};
})();
