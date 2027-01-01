/* Rootbound After: the park ledger and a five-stop expedition. */
(()=>{
'use strict';
const park=window.Park.image;
const KEY='rootboundAfter.camp.v1';
const homes={
 cat:{name:'Cat shelter',beds:2,price:{wood:5,fibre:4,shell:1}},
 pigeon:{name:'Pigeon roost',beds:1,price:{wood:3,fibre:2}},
 otter:{name:'Otter holt',beds:1,price:{wood:2,fibre:3}}
};
const materials={seed:'Seeds',wood:'Wood',fibre:'Fibre',shell:'Shells'};
const gear={
 claw:{name:'Shell claw',price:{wood:2,fibre:2,shell:1},effect:{attack:3},tip:'+3 attack'},
 bark:{name:'Bark guard',price:{wood:3,fibre:1},effect:{defense:1},tip:'+1 defence'},
 charm:{name:'Tide charm',price:{fibre:4,shell:2},effect:{speed:4},tip:'+4 speed'},
 vest:{name:'Woven vest',price:{wood:3,fibre:4,shell:1},effect:{maxHp:12},tip:'+12 health'},
 scarf:{name:'Coral scarf',price:{fibre:2},color:'#ed6149'},
 flower:{name:'Golden bloom',price:{seed:2,fibre:1},color:'#ffcd42'},
 bandana:{name:'Sea bandana',price:{shell:1,fibre:3},color:'#48d5cb'}
};
const guests={
 visitor:['Bird','bird',[25,8,1,18]],
 kaya:['Kaya','cat',[34,10,2,15],'Calico','#fff0cc','#322632','#ea782c','Round'],
 pip:['Pip','cat',[29,11,1,17],'Tuxedo','#312b39','#fff3da','#aaaaae','Kitten'],
 kopi:['Kopi','cat',[40,9,3,12],'Colourpoint','#f2dcb6','#584143','#885f51','Broad'],
 sage:['Sage','cat',[33,11,2,14],'Marbled','#a2a6b0','#414253','#edeacd','Lynx'],
 guava:['Guava','pigeon',[25,8,1,18]],
 fern:['Fern','pigeon',[28,8,1,17]],
 kelp:['Kelp','otter',[40,9,3,12]],
 pebble:['Pebble','otter',[36,10,3,12]]
};
const craftDesign=([name,species,stats,style,coat,ink,accent,face])=>species!=='cat'?null:{
 face,style,coat,ink,accent,eye:name==='Pip'?'#86cacc':'#e4bd40',mark:'#fff0cc',pattern:'Natural',
 head:50,floof:name==='Sage'?72:44,build:name==='Kopi'?72:45,fur:50,ears:50,angle:50,paws:50,
 tail:50,plume:50,curve:'Full',toes:'Soft',earType:'Pointed'
};
const enemyNames={mimosa:'Mimosa',pandan:'Pandan',fern:'Nest fern',pitcher:'Pitcher',banyan:'Banyan'};
const pick=arr=>arr[Math.floor(Math.random()*arr.length)];
const labels={camp:'Park ledger',roster:'Residents',homes:'Housing',craft:'Workshop',party:'Party',expedition:'Trailhead',unit:'Training',leave:'Return to camp',report:'Trail report'};
const esc=v=>String(v).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const pixels={
 seed:['....GGG.','...GgG..','..GGG...','..YB....','.YYyB...','.YyyB...','..BB....'],
 wood:['.....BB.','....BybB','...BybBB','..BybBB.','.BybBB..','BYYBB...','BYyB....','.BB.....'],
 fibre:['.....G.g','..g.GgG.','..gGgG..','.gGgG...','.YYYB...','..GG....','.ggG....','g.G.g...'],
 shell:['..www...','.wWpWw..','wWpWpWw.','wpWpWpw.','wpWpWpw.','.wpWpw..','..www...','..pWp...'],
 star:['...y....','..yYy...','..yYy...','yyYYYyy.','.yYYYy..','..yYy...','..y.y...','..y.y...'],
 paw:['..w.w...','..w.w...','w.....w.','w..w..w.','..www...','.wwwww..','.ww.ww..'],
 home:['...y....','..yYy...','.yYYYy..','yYYYYYy.','.wBBBw..','.wBBBw..','.wwwww..'],
 knife:['.....ww.','....wWw.','...wWw..','..wWw...','y.wW....','.yy.....','.Byy....','B..y....'],
 trail:['......w.','.....w..','....w...','..www...','.w......','..www...','....ww..','..wwww..'],
 pack:['..yyy...','.y...y..','yyyyyyy.','yBBBBBy.','yyyyyyy.','yBBYBBy.','yBBBBBy.','.yyyyy..']
};
const colors={G:'#589957',g:'#b9e683',B:'#784531',b:'#af7041',Y:'#ffdf82',y:'#e89c45',w:'#ffedcd',W:'#f8c09d',p:'#d27872'};
const icons=Object.fromEntries(Object.entries(pixels).map(([id,rows])=>[id,
 '<svg aria-hidden="true" class="cp-icon" viewBox="0 0 8 8" shape-rendering="crispEdges">'+
 rows.map((row,y)=>row.split('').map((c,x)=>c==='.'?'':'<rect x="'+x+'" y="'+y+'" width="1" height="1" fill="'+colors[c]+'"/>').join('')).join('')+'</svg>']));
function blank(){return {level:1,equipment:null,cosmetic:null,items:[],job:null}}
function initial(){return {wallet:{wood:3,fibre:3,seed:4,shell:0},homes:{cat:1,pigeon:0,otter:0},units:{hero:blank()},party:['hero'],run:null,count:0,wins:0,report:null}}
function load(){
 try{
   const s=JSON.parse(localStorage.getItem(KEY));
   if(s?.units?.hero&&Array.isArray(s.party)&&s.wallet&&s.homes)return s;
 }catch{}
 return initial()
}
function cloneSave(value){
 try{return value==null?value:JSON.parse(JSON.stringify(value))}catch{return null}
}
function isCampSave(value){
 return !!(value&&value.units&&value.units.hero&&Array.isArray(value.party)&&value.wallet&&value.homes)
}
function blockedDisplay(){
 return {wallet:{wood:0,fibre:0,seed:0,shell:0},homes:{cat:0,pigeon:0,otter:0},units:{hero:blank()},party:['hero'],run:null,count:0,wins:0,report:null}
}
function resolveRuntime(runtime,adapter){
 const bound=adapter||runtime||null;
 if(!bound)return null;
 if(typeof bound.getCommittedSnapshot!=='function'||typeof bound.buildHousing!=='function')
   throw Error('Camp runtime adapter is incomplete');
 return bound
}
function expeditionRuntimeReady(bound){
 return !!(bound
  &&typeof bound.depart==='function'
  &&typeof bound.visitRouteStop==='function'
  &&typeof bound.retreat==='function'
  &&typeof bound.dismissReport==='function'
  &&typeof bound.startBattle==='function'
  &&typeof bound.retryBattle==='function'
  &&typeof bound.acknowledgeResult==='function')
}
function resultIdentity(save){
 const run=save?.run,cp=run?.checkpoint,result=cp?.result;
 if(!run||!cp||!result)return null;
 if(run.id==null||run.step==null||run.branch==null||cp.encounter?.attempt==null||cp.id==null||result.resultId==null)return null;
 return {runId:run.id,step:run.step,branch:run.branch,attempt:cp.encounter.attempt,checkpointId:cp.id,resultId:result.resultId}
}
window.createCamp=function(options={}){
 const {root,hero,battle,refresh=()=>{},runtime,adapter,combat,startingFocus}=options;
 const bound=resolveRuntime(runtime,adapter);
 // A Focus policy alone cannot present an encounter.
 const expeditionBound=expeditionRuntimeReady(bound)&&typeof combat?.present==='function';
 const renderedFocus=new Map();
 let s,saveReadable=true,snapshotView=null,presentation=null,renderedGeneration,renderedRev;
 if(!bound)s=load();
 const lifetime=bound?new AbortController():null;
 let birdChoice=null,combatHandoff=null;
 let section='camp',selected='hero',source='roster',message='',saving=true,dead=false,busy=false,timer;
 root.classList.add('cp-overlay');root.hidden=true;
 const unlocked=id=>!!s.units[id];
 const away=id=>!!s.run?.party.some(u=>u.id===id);
 const joined=id=>s.party.includes(id);
 const species=id=>id==='hero'?'cat':guests[id][1];
 // Residents keep their jobs and belongings. An expedition already underway
 // keeps its own party snapshot through the return to camp.
 const eligible=id=>species(id)==='cat'||id==='visitor';
 if(bound)adoptSnapshot();
 else if(s.run==null)s.party=s.party.filter(eligible);
 const members=key=>Object.keys(guests).filter(id=>species(id)===key);
 const filled=key=>members(key).filter(unlocked).length;
 const capacity=key=>s.homes[key]*homes[key].beds;
 const can=price=>Object.entries(price).every(([k,n])=>s.wallet[k]>=n);
 const add=(to,qty)=>Object.entries(qty).forEach(([k,n])=>to[k]=(to[k]||0)+n);
 function pay(price){if(!can(price))return false;for(const k in price)s.wallet[k]-=price[k];return true}
 function unit(id){
   const isHero=id==='hero',info=guests[id],data=s.units[id]||blank(),l=data.level-1;
   const [hp,atk,def,spd]=isHero?[36,10,2,14]:info[2];
   const u={id,name:isHero?hero.name:info[0],species:species(id),design:isHero?hero.design:craftDesign(info),level:data.level,
     maxHp:hp+l*4,attack:atk+l,defense:def+Math.floor(l/3),speed:spd+Math.floor(l/2),equipment:data.equipment,
     cosmetic:data.cosmetic?{kind:data.cosmetic,color:gear[data.cosmetic].color}:null,job:data.job};
   if(id==='visitor'){u.plumage=data.plumage;u.name=data.name||'Bird'}
   if(data.equipment)add(u,gear[data.equipment].effect);
   u.hp=u.maxHp;
   return u
 }
 function save(){
   if(bound)return;
   try{localStorage.setItem(KEY,JSON.stringify(s));saving=true}catch{saving=false}
   refresh()
 }
 function adoptSnapshot(){
   if(!bound)return snapshotView;
   snapshotView=bound.getCommittedSnapshot();
   presentation=snapshotView.presentation||(typeof bound.getPresentation==='function'?bound.getPresentation():presentation);
   if(snapshotView.mode==='future'||snapshotView.mode==='blocked'){
     s=blockedDisplay();saveReadable=false
   }else if(isCampSave(snapshotView.save)){s=cloneSave(snapshotView.save);saveReadable=true}
   else if(snapshotView.status==='missing'||presentation?.screen==='first-camp'){
     s=typeof bound.createInitialCamp==='function'?cloneSave(bound.createInitialCamp()):initial();
     saveReadable=true
   }else{s=blockedDisplay();saveReadable=false}
   if(!unlocked(selected))selected='hero';
   if((section==='report'&&!s.report)||(section==='leave'&&!s.run))section='camp';
   saving=saveReadable&&!presentation?.reloadRequired&&!presentation?.pause;
   return snapshotView
 }
 function captureRenderTokens(){
   if(!bound)return;
   const snap=snapshotView;
   renderedGeneration=snap.generation;
   renderedRev=snap.rev==null?0:snap.rev;
   presentation=snap.presentation||presentation
 }
 function controlTokens(target){
   const gen=target?.dataset?.gen??target?.getAttribute?.('data-gen');
   const rev=target?.dataset?.rev??target?.getAttribute?.('data-rev');
   if(gen===undefined||gen===null||gen===''||rev===undefined||rev===null||rev==='')return null;
   const generation=Number(gen),revision=Number(rev);
   if(!Number.isFinite(generation)||!Number.isFinite(revision))return null;
   return {generation,rev:revision}
 }
 function canWrite(){
   if(!bound)return true;
   if(dead||!saveReadable)return false;
   if(presentation?.reloadRequired||presentation?.pause||presentation?.readOnly)return false;
   if(presentation?.screen==='suspended'||snapshotView?.suspended)return false;
   return presentation?.writable!==false
 }
 function canMutate(){
   if(!bound)return true;
   if(!canWrite()||s.run?.pending||['resume','retry','settle'].includes(snapshotView.mode))return false;
   return true
 }
 function actionName(act){return String(act||'').split(':')[0]}
 function expeditionWrite(act){
   const name=actionName(act);
   return name==='depart'||name==='route'||name==='retreat'||name==='again'||name==='retry'||name==='resume'||name==='ack'
 }
 function resolveStartingFocus(context){
   if(startingFocus===undefined||startingFocus===null)return undefined;
   let value=startingFocus;
   if(typeof startingFocus==='function'){
     try{value=startingFocus(context)}catch{return undefined}
   }
   if(value&&typeof value.then==='function'){value.then(()=>{},()=>{});return undefined}
   return value
 }
 function branchFocus(kind,branch){
   const key=kind+':'+branch;
   if(!renderedFocus.has(key)){
     const value=resolveStartingFocus({kind,branch,step:s.run.step,save:cloneSave(s),mode:snapshotView.mode});
     renderedFocus.set(key,value==null?undefined:cloneSave(value))
   }
   return renderedFocus.get(key)
 }
 function canDepart(){
   return expeditionBound&&canWrite()&&!s.run&&snapshotView?.mode!=='retry'&&snapshotView?.mode!=='resume'&&snapshotView?.mode!=='settle'
 }
 function canVisitRoute(){
   return expeditionBound&&canWrite()&&snapshotView?.mode==='route'&&s.run&&s.run.pending!==true
 }
 function canRetreat(){
   return expeditionBound&&canWrite()&&snapshotView?.mode==='route'&&s.run&&s.run.pending!==true
 }
 function canStartCombat(branch){
   return canVisitRoute()&&branchFocus('start',branch)!=null
 }
 function canRetryEncounter(branch){
   return expeditionBound&&canWrite()&&snapshotView?.mode==='retry'&&s.run?.pending===true&&branchFocus('retry',branch)!=null
 }
 function canResumeEncounter(){
   return expeditionBound&&canWrite()&&snapshotView?.mode==='resume'&&s.run?.checkpoint
 }
 function canAcknowledge(){
   return expeditionBound&&canWrite()&&snapshotView?.mode==='settle'&&!!resultIdentity(s)
 }
 function canDismissReport(){
   return expeditionBound&&canWrite()&&!!s.report&&!s.run
 }
 function expeditionControlLocked(act){
   if(!bound||!act)return false;
   const [name,a,b]=String(act).split(':');
   if(!expeditionBound)return expeditionWrite(act);
   if(name==='depart')return !canDepart();
   if(name==='route'){
     if(!canVisitRoute()||s.run.step!==+a)return true;
     const stop=s.run.stops?.[+a]?.[+b];
     if(!stop)return true;
     return stop.enemies?(!canStartCombat(+b)):false
   }
   if(name==='retreat'||(name==='go'&&a==='leave'))return !canRetreat();
   if(name==='again')return !canDismissReport();
   if(name==='retry')return !canRetryEncounter(+b);
   if(name==='resume')return !canResumeEncounter();
   if(name==='ack')return !canAcknowledge();
   return false
 }
 function economyWrite(act){
   const name=actionName(act);
   return name==='build'||name==='invite'||name==='party'||name==='train'||name==='job'||name==='collect'||name==='collectall'||name==='item'
 }
 function close(){
   root.hidden=true;clearInterval(timer);message='';refresh()
 }
 function open(key='camp',residentId){
   if(busy||dead)return;
   if(bound)adoptSnapshot();
   section=homes[key]||labels[key]?key:'camp';message='';
   if((section==='unit'||section==='craft')&&residentId!==undefined){
     if(Object.hasOwn(s.units,residentId)){selected=residentId;source='roster'}
     else section='roster'
   }
   if(section==='expedition'&&s.report)section='report';
   if(!bound&&section==='expedition'&&s.run?.pending){s.run.pending=false;message='Interrupted battle. Try this encounter again.'}
   else if(bound&&section==='expedition'&&s.run?.pending){
     message=snapshotView.mode==='settle'?'Battle result saved.':snapshotView.mode==='resume'?'Battle saved.':'Encounter interrupted.'
   }
   else if(bound&&presentation?.screen==='suspended')message='Session suspended.';
   else if(bound&&presentation?.readOnly)message='This ledger is read-only.';
   if(bound&&expeditionBound&&section==='expedition'&&snapshotView.mode==='settle'){
     handoffCombat('settle',{step:s.run?.step,branch:s.run?.branch})
   }
   root.hidden=false;display();
   clearInterval(timer);
   timer=setInterval(()=>{
     if(root.hidden||dead){clearInterval(timer);return}
     let ready=false;
     root.querySelectorAll('[data-clock]').forEach(el=>{
       const job=s.units[el.dataset.clock]?.job;
       if(job){el.textContent=wait(job);if(Date.now()>=job.ends)ready=true}
     });
     if(ready)display(true)
   },1000)
 }
 function wait(job){return Math.max(0,Math.ceil((job.ends-Date.now())/1000))+'s'}
 function btn(act,text,disabled=false,style=''){
   const locked=disabled||(bound&&act&&((economyWrite(act)&&!canMutate())||expeditionControlLocked(act)));
   const stamp=bound&&act?(' data-gen="'+esc(renderedGeneration)+'" data-rev="'+esc(renderedRev)+'"'):'';
   let identity='';
   if(bound&&actionName(act)==='ack'){
     const id=resultIdentity(s);
     if(id)identity=' data-run-id="'+esc(id.runId)+'" data-step="'+esc(id.step)+'" data-branch="'+esc(id.branch)+'" data-attempt="'+esc(id.attempt)+'" data-checkpoint-id="'+esc(id.checkpointId)+'" data-result-id="'+esc(id.resultId)+'"'
   }
   return '<button type="button" class="cp-btn '+style+'" data-cp="'+act+'"'+stamp+identity+(locked?' disabled':'')+'>'+text+'</button>'
 }
 function cost(price,check=true){return '<span class="cp-price">'+Object.entries(price).filter(([,n])=>n>0).map(([k,n])=>'<span title="'+materials[k]+'" aria-label="'+n+' '+materials[k]+'" class="'+(check&&s.wallet[k]<n?'cp-low':'')+'">'+icons[k]+n+'</span>').join('')+'</span>'}
 function portrait(id){return '<canvas class="cp-portrait" width="76" height="72" data-unit="'+id+'" aria-label="'+esc(unit(id).name)+'"></canvas>'}
 function heading(text){return '<div class="cp-label">'+text+'</div>'}
 function note(text){return '<div class="cp-note">'+text+'</div>'}
 function title(id){return '<strong>'+esc(unit(id).name)+'</strong>'}
 function card(left,right='',style=''){return '<div class="cp-card '+style+'"><div class="cp-main">'+left+'</div>'+right+'</div>'}
 function row(id,sub,control){return card(portrait(id)+'<div>'+title(id)+note(sub)+'</div>',control)}
 function stat(u){return '<div class="cp-stat">'+[['HP',u.maxHp],['ATK',u.attack],['DEF',u.defense],['SPD',u.speed]].map(([label,n])=>'<span>'+label+'<b>'+n+'</b></span>').join('')+'</div>'}
 function status(id){
   const u=unit(id),job=u.job;
   if(job)return Date.now()>=job.ends?'Ready to collect':materials[job.resource]+' · <span data-clock="'+id+'">'+wait(job)+'</span>';
   return 'Lv '+u.level+' · '+(away(id)?'On trail':joined(id)?'In party':'At camp')
 }
 function miniParty(team){
   return '<div class="cp-team">'+Array.from({length:4},(_,i)=>{
     const u=team[i];if(!u)return '<div class="cp-empty">+</div>';
     return '<div>'+portrait(u.id)+'<strong>'+esc(u.name)+'</strong><meter min="0" max="'+u.maxHp+'" value="'+u.hp+'"></meter><span>'+u.hp+' / '+u.maxHp+'</span></div>'
   }).join('')+'</div>'
 }
 function stepPrice(key){
   if(s.homes[key]===0)return homes[key].price;
   return key==='cat'?homes.cat.price:{wood:5,fibre:5,shell:2}
 }
 function trainCost(id){const lv=s.units[id].level;return {seed:lv+1,shell:lv-1}}
 function viewHome(key){
   const lodge=homes[key],level=s.homes[key],beds=capacity(key),full=filled(key)>=beds,price=stepPrice(key);
   return panel(key,lodge.name,level?'Level '+level+'   •   '+filled(key)+' / '+beds+' beds':'Unbuilt')+
    (level<2?card('<div>'+(level?'Expand':'Build')+' for '+lodge.beds+' more bed'+(lodge.beds>1?'s':'')+'<br>'+cost(price)+'</div>',btn('build:'+key,level?'Expand':'Build',!can(price),'cp-gold')):'')+
    heading(({cat:'Cats',pigeon:'Pink-necked green pigeons',otter:'Otters'})[key])+members(key).map(id=>{
      const u=unit(id),price={seed:key==='cat'?1:2};
      return unlocked(id)?row(id,status(id),btn('unit:'+id,'Manage')):row(id,'HP '+u.maxHp+' · ATK '+u.attack+'<br>DEF '+u.defense+' · SPD '+u.speed,full?btn('','No bed',true):btn('invite:'+id,'Invite '+cost(price),!can(price),'cp-gold'))
    }).join('')+note(key!=='cat'?'Park residents gather supplies and stay at camp.':s.run?'New residents wait at camp during an expedition.':'New residents join your party if a slot is open.')
 }
 function panel(icon,title,sub){
   return '<div class="cp-hero"><canvas data-scene="'+icon+'" width="304" height="72" aria-hidden="true"></canvas><div><strong>'+title+'</strong>'+note(sub)+'</div></div>'
 }
 function campsites(){
   return Object.keys(homes).map(key=>card(icons.home+'<div><strong>'+homes[key].name+'</strong>'+note((s.homes[key]?'Lv '+s.homes[key]+' · '+filled(key)+' / '+capacity(key)+' beds':'Unbuilt'))+'</div>',btn('go:'+key,s.homes[key]?'Visit':'Plan'))).join('')
 }
 function gathering(){
   const jobs=Object.keys(s.units).filter(id=>s.units[id].job);
   if(!jobs.length)return '';
   const ready=jobs.filter(id=>s.units[id].job.ends<=Date.now());
   const first=jobs.reduce((a,b)=>s.units[a].job.ends<s.units[b].job.ends?a:b);
   return card('<div><strong>Gathering</strong>'+note(ready.length?ready.length+' ready to collect':'Next return in <span data-clock="'+first+'">'+wait(s.units[first].job)+'</span>')+'</div>',
    ready.length?btn('collectall','Collect all',false,'cp-gold'):btn('go:roster','Residents'))
 }
 function overview(){
   const n=Object.keys(s.units).length-1;
   return panel('homes','Coastal park',n+' resident'+(n===1?'':'s')+' · '+s.wins+' trail'+(s.wins===1?'':'s')+' cleared')+gathering()+
    (Object.keys(s.units).length===1?card('<div><strong>Invite a companion</strong>'+note('Two beds are ready at the cat shelter.')+'</div>',btn('go:cat','Invite',false,'cp-gold')):'')+
    [['homes','home','Build homes and invite residents'],['roster','paw','Train or gather supplies'],['party','star',s.party.length+' of 4 on the team'],['craft','knife','Make gear and accessories'],['expedition','trail',s.run?'Continue your expedition':'Find shells on the coast']].map(([k,icon,tip])=>btn('go:'+k,icons[icon]+'<span>'+labels[k]+note(tip)+'</span><b>▸</b>',false,'cp-link')).join('')
 }
 function viewUnit(id){
   const data=s.units[id],u=unit(id),price=trainCost(id),job=data.job;
   let out=row(id,status(id),btn('craft:'+id,'Gear'))+stat(u);
   if(away(id))return out+note('Finish this expedition before changing your team.')+btn('go:expedition','Continue on the trail',false,'cp-wide cp-gold');
   if(job)return out+heading('Gathering')+row(id,status(id),btn('collect:'+id,'Collect '+cost({[job.resource]:2},false),job.ends>Date.now(),'cp-gold'));
   out+=heading('Training')+(u.level>=5?note('Maximum level reached.'):card('<div>+4 HP · +1 ATK'+(u.level%2===0?' · +1 SPD':'')+(u.level%3===0?' · +1 DEF':'')+'<br>'+cost(price)+'</div>',btn('train:'+id,'Train',!can(price),'cp-gold')));
   if(id==='hero')return out;
   return out+heading('Gather supplies')+note('A job takes one minute.'+(joined(id)?' Assigning a job removes this resident from the party.':''))+
    '<div class="cp-jobs">'+['wood','fibre','seed'].map(k=>btn('job:'+id+':'+k,icons[k]+' 2 '+materials[k])).join('')+'</div>'
 }
 function viewCraft(){
   const d=s.units[selected],locked=away(selected);
   return '<div class="cp-pick">'+Object.keys(s.units).map(id=>btn('craft:'+id,portrait(id)+'<span>'+esc(unit(id).name)+'</span>',false,selected===id?'cp-active':'')).join('')+'</div>'+
    stat(unit(selected))+note(locked?'Finish the expedition to change gear.':'Crafting equips the item. Each resident keeps one gear slot and one accessory slot.')+
    Object.keys(gear).map(k=>{
      const item=gear[k],has=d.items.includes(k),wearing=d[item.color?'cosmetic':'equipment']===k;
      return (k==='claw'?heading('Gear'):k==='scarf'?heading('Accessories'):'')+
       card((item.color?'<i style="--dye:'+item.color+'"></i>':icons.knife)+'<div>'+item.name+(item.tip?note(item.tip):'')+(has?'':cost(item.price))+'</div>',btn('item:'+k,wearing?'Remove':has?'Equip':'Craft',locked||!has&&!can(item.price),wearing?'':has?'cp-gold':''))
    }).join('')
 }
 function showParty(){
   return miniParty(s.run?.party||s.party.map(unit))+
    (s.run?btn('go:expedition','Resume expedition',false,'cp-wide cp-gold'):heading('Choose up to three companions')+
    Object.keys(s.units).filter(id=>id!=='hero'&&eligible(id)).map(id=>row(id,status(id),s.units[id].job?btn('unit:'+id,'Job'):btn('party:'+id,joined(id)?'Remove':'Add',!joined(id)&&s.party.length>=4,joined(id)?'':'cp-gold'))).join('')+
    btn('go:cat','Find companions',false,'cp-wide')+btn('go:expedition','To the trailhead',false,'cp-wide cp-gold'))
 }
 // The entire fork is rolled once, before combat starts. Reopening the trail
 // restores the same choices, party health, bonuses and unbanked rewards.
 function itinerary(n){
   const m=pick(['wood','fibre']),other=m==='wood'?'fibre':'wood';
   const guard=pick(['mimosa','pandan']);
   const easy=n===1?[guard]:n===2?['mimosa','pandan']:['mimosa',guard,'fern'];
   const hard=n===1?['pitcher']:n===2?['pitcher','fern']:['pitcher','mimosa','pandan'];
   const boss=n>3?['banyan','mimosa']:['banyan'];
   const pool=[
     {name:'Driftwood pile',loot:{wood:5,seed:2,shell:1}},
     {name:'Weaver’s hollow',loot:{fibre:5,seed:2,shell:1}},
     {name:'Sandbar',loot:{shell:2,seed:2}}
   ];
   const find=pick(pool);
   return [
     [{name:'Old footpath',enemies:n===1?['mimosa']:['mimosa',guard],loot:{seed:3,[m]:2,shell:1}},
      {name:'Sea wall',enemies:n===1?['pandan']:['pandan','mimosa'],loot:{seed:2,[other]:3,shell:1}}],
     [find,{name:'Wild figs',heal:.35,boost:'speed',amount:2,loot:{seed:2,shell:1}}],
     [{name:'Tidal creek',enemies:easy,loot:{[other]:3,seed:3,shell:1}},
      {name:'Flooded arcade',enemies:hard,loot:{[m]:3,seed:3,shell:2}}],
     [{name:'Freshwater spring',heal:1,loot:{fibre:1}},
      {name:'Salt garden',heal:.30,boost:pick(['attack','defense']),amount:2,loot:{shell:1}}],
     [{name:'Banyan court',enemies:boss,loot:{wood:3,fibre:3,seed:5,shell:3}}]
   ]
 }
 function routeBar(r){
   return '<div class="cp-route" aria-label="Stop '+(r.step+1)+' of 5">'+r.stops.map((fork,i)=>{
     const icon=i===4?'star':fork[0].enemies?'knife':i===1?'pack':'seed';
     return '<span class="'+(i===r.step?'cp-now':i<r.step?'cp-done':'')+'">'+icons[icon]+'</span>'
   }).join('')+'</div>'
 }
 function effect(o){
   if(o.enemies)return o.enemies.map(k=>enemyNames[k]).join(' + ');
   return (o.heal?'Recover '+Math.round(100*o.heal)+'% HP':'Gather supplies')+
     (o.boost?' · +'+o.amount+' '+({attack:'ATK',defense:'DEF',speed:'SPD'})[o.boost]+' this run':'')
 }
 function travel(){
   const r=s.run;
   if(!r)return panel('coast','The salt trail','Five stops · three battles')+
     heading('Travelling party')+miniParty(s.party.map(unit))+
     btn('go:party','Edit party',false,'cp-wide')+
     note('Choose a route at each fork. Health carries between battles. Rest to revive fallen companions.')+
     note('Clear the trail for the whole pack. Retreat keeps half of each material. Defeat keeps a quarter, rounded down.')+
     (s.party.length<3?card('<div>Bring three or more for the banyan.</div>',btn('go:cat','Invite')):'')+
     btn('depart','Set out',false,'cp-wide cp-gold');
   if(bound&&expeditionBound){
     if(snapshotView.mode==='retry')return retryEncounter(r);
     if(snapshotView.mode==='resume')return resumeEncounter(r);
     if(snapshotView.mode==='settle')return pendingSettlement(r)
   }
   const fork=r.stops[r.step];
   return panel('coast','The salt trail','Run '+s.count+' · stop '+(r.step+1)+' of 5')+
     routeBar(r)+miniParty(r.party)+
     '<div class="cp-pack">'+icons.pack+' Pack '+(Object.keys(r.bag||{}).length?cost(r.bag,false):'empty')+'</div>'+
     (r.bonus?.length?note(r.bonus.join(' · ')):'')+
     heading(fork.length===1?'Last crossing':'Choose a route')+
     fork.map((o,i)=>card('<div><strong>'+o.name+'</strong>'+note(effect(o))+cost(o.loot,false)+'</div>',btn('route:'+r.step+':'+i,o.enemies?'Battle':'Visit',false,'cp-gold'))).join('')+
     (expeditionBound&&fork.some((o,i)=>o.enemies&&branchFocus('start',i)==null)?note('Starting Focus must be supplied before a battle can begin.'):'')+
     btn('go:leave','Retreat',false,'cp-wide')
 }
 function retryEncounter(r){
   const fork=r.stops[r.step]||[];
   const legacy=!r.id;
   const choices=legacy?fork.map((o,i)=>[o,i]).filter(([o])=>o.enemies):[[fork[r.branch],r.branch]];
   return panel('coast','The salt trail','Run '+s.count+' · stop '+(r.step+1)+' of 5')+
     routeBar(r)+miniParty(r.party)+
     '<div class="cp-pack">'+icons.pack+' Pack '+(Object.keys(r.bag||{}).length?cost(r.bag,false):'empty')+'</div>'+
     (r.bonus?.length?note(r.bonus.join(' · ')):'')+
     heading('Encounter interrupted')+
     note(legacy?'Choose the interrupted route to retry this encounter.':'Try this battle again with the party you started with.')+
     (choices.every(([,i])=>branchFocus('retry',i)!=null)?'':note('Starting Focus must be supplied before a battle can begin.'))+
     choices.map(([o,i])=>o?card('<div><strong>'+esc(o.name)+'</strong>'+note(effect(o))+'</div>',btn('retry:'+r.step+':'+i,'Retry',false,'cp-gold')):'').join('')
 }
 // Entry HP stays in run.party until settlement. Only the meter uses live HP.
 function checkpointParty(r){
   const hp=new Map(r.checkpoint.combatants.filter(u=>u.side==='party').map(u=>[u.residentId,u.hp]));
   return miniParty(r.party.map(u=>({...u,hp:hp.get(u.id)??u.hp})))
 }
 function resumeEncounter(r){
   return panel('coast','The salt trail','Run '+s.count+' · stop '+(r.step+1)+' of 5')+
     routeBar(r)+checkpointParty(r)+
     heading('Battle saved')+
     note('Your party is ready to pick up where you left off.')+
     btn('resume','Resume encounter',false,'cp-wide cp-gold')
 }
 function pendingSettlement(r){
   const result=r.checkpoint?.result||{};
   const outcome=result.outcome==='victory'?'Victory':result.outcome==='defeat'?'Defeat':'Battle result';
   return panel('coast','The salt trail','Run '+s.count+' · stop '+(r.step+1)+' of 5')+
     routeBar(r)+checkpointParty(r)+
     heading(outcome)+
     note('Your result is saved. Confirm it to continue.')+
     btn('ack','Acknowledge result',false,'cp-wide cp-gold')
 }
 function reward(factor){
   return Object.fromEntries(Object.entries(s.run.bag).map(([k,n])=>[k,Math.floor(n*factor)]).filter(([,n])=>n))
 }
 function received(loot){return Object.keys(loot).length?cost(loot,false):'Nothing'}
 function finish(result){
   if(bound)return;
   const r=s.run,win=result==='Clear',loot=reward(win?1:(result==='Retreat'?0.5:0.25));
   add(s.wallet,loot);
   if(win)s.wins++;
   s.report={result,loot,steps:r.step};s.run=null;s.party=s.party.filter(eligible);section='report';
 }
 function advance(route){
   if(bound)return;
   const r=s.run;
   add(r.bag,route.loot);
   for(const u of r.party){
     if(route.heal)u.hp=Math.min(u.maxHp,u.hp+Math.ceil(u.maxHp*route.heal));
     if(route.boost)u[route.boost]+=route.amount
   }
   if(route.boost)r.bonus.push('+'+route.amount+' '+route.boost);
   r.step++;r.pending=false;
   if(r.step===r.stops.length)finish('Clear');
   else section='expedition'
 }
 function fight(route){
   if(bound){
     adoptSnapshot();
     display();
     return
   }
   const r=s.run;
   busy=true;r.pending=true;
   root.hidden=true;clearInterval(timer);save();
   function resolve({won,party}){
     if(dead||!busy||s.run!==r)return;
     busy=false;
     if(!won)finish('Defeat');
     else{
       for(const u of r.party){
         const v=party.find(member=>member.id===u.id);
         if(v)u.hp=Math.min(u.maxHp,Math.max(0,v.hp))
       }
       advance(route)
     }
     save();open('expedition')
   }
   try{
     battle({party:r.party.filter(u=>u.hp>0).map(u=>({...u})),enemies:route.enemies.slice(),onEnd:resolve})
   }catch(e){
     busy=false;r.pending=false;save();open('expedition');
     message='Battle unavailable. This route is still open.';display();console.error(e)
   }
 }
 function view(){
   if(bound&&!saveReadable)return note(!saving?'Save unavailable. Keep this tab open.':'');
   if(homes[section])return viewHome(section);
   switch(section){
     case 'unit':return viewUnit(selected);
     case 'party':return showParty();
     case 'craft':return viewCraft();
     case 'homes':return panel('homes','Park housing','A home for each species')+campsites();
     case 'roster':return Object.keys(s.units).map(id=>row(id,status(id),btn('unit:'+id,'Manage'))).join('')+btn('go:homes','Invite a resident',false,'cp-wide');
     case 'expedition':return travel();
     case 'leave':return panel('coast','Leave the trail?','This run will end.')+heading('Supplies kept')+
       card(received(reward(.5)))+note('The party returns in full health. To pause instead, close the ledger.')+
       btn('go:expedition','Stay on trail',false,'cp-wide cp-gold')+btn('retreat','End run',false,'cp-wide');
     case 'report':{
       const r=s.report;
       return panel('coast',r.result==='Clear'?'Trail cleared':r.result,r.steps+' / 5 stops cleared')+
        heading('Added to park stores')+card(received(r.loot))+
        note('Everyone has returned to camp in full health.')+
        btn('go:camp','Park ledger',false,'cp-wide cp-gold')+btn('again','Prepare another run',false,'cp-wide')
     }
     default:return overview()
   }
 }
 function navigate(act,a){
   if(act==='back'){
     section=section==='unit'?source:homes[section]?'homes':section==='leave'?'expedition':'camp';
     return true
   }
   if(act==='go'){
     if(a==='expedition'&&s.report)section='report';else section=a;
     return true
   }
   if(act==='unit'&&unlocked(a)){source=section;selected=a;section='unit';return true}
   if(act==='craft'&&unlocked(a)){selected=a;section='craft';return true}
   return false
 }
 async function commitEconomy(act,a,b,tokens){
   if(!tokens){adoptSnapshot();message='';display();return}
   const input={generation:tokens.generation,rev:tokens.rev};
   let result;
   if(act==='build')result=await bound.buildHousing({...input,key:a});
   else if(act==='invite')result=await bound.inviteResident({...input,id:a});
   else if(act==='party')result=await bound.togglePartyMember({...input,id:a});
   else if(act==='train')result=await bound.trainResident({...input,id:a});
   else if(act==='job')result=await bound.assignJob({...input,id:a,resource:b});
   else if(act==='collect')result=await bound.collectJob({...input,id:a});
   else if(act==='collectall')result=await bound.collectAllJobs(input);
   else if(act==='item')result=await bound.craftItem({...input,id:selected,item:a});
   else return;
   adoptSnapshot();
   if(result?.status==='ok'){
     if(act==='build')message='More beds are ready.';
     else if(act==='invite')message=guests[a][0]+' joined '+(joined(a)?'your party.':'the park.');
     else if(act==='train')message='Reached level '+s.units[a].level+'.';
     else if(act==='job')message='Gathering '+materials[b].toLowerCase()+'.';
     else if(act==='item'){
       const item=gear[a],slot=item.color?'cosmetic':'equipment';
       message=item.name+(s.units[selected][slot]?' equipped.':' removed.')
     }
     refresh()
   }else{
     message='';
     if(presentation?.reloadRequired||result?.status==='halted')saving=false;
     else if(presentation?.pause||result?.status==='paused')saving=false
   }
   return result
 }
 function mutationFailed(result){
   message='';
   if(presentation?.reloadRequired||result?.status==='halted')saving=false;
   else if(presentation?.pause||result?.status==='paused')saving=false
 }
 function restoreCommittedSection(){
   if(s.report)section='report';
   else if(s.run)section='expedition';
   else if(section==='leave'||section==='report')section='camp'
 }
 function handoffCombat(kind,extra={}){
   if(dead||!canWrite()||!expeditionBound)return null;
   const snap=bound.getCommittedSnapshot();
   if(snap.generation!==snapshotView.generation||snap.rev!==snapshotView.rev||
      snap.mode!==(kind==='settle'?'settle':'resume')||!snap.save?.run?.checkpoint)return null;
   const save=snap.save;
   combatHandoff={
     kind,
     generation:snap.generation,
     rev:snap.rev==null?0:snap.rev,
     mode:snap.mode,
     snapshot:cloneSave(snap),
     checkpoint:cloneSave(save?.run?.checkpoint||null),
     result:cloneSave(save?.run?.checkpoint?.result||null),
     identity:resultIdentity(save),
     focus:extra.focus===undefined?null:extra.focus,
     branch:extra.branch===undefined?(save?.run?.branch??null):extra.branch,
     step:extra.step===undefined?(save?.run?.step??null):extra.step
   };
   if(combat&&typeof combat.present==='function'){
     try{combat.present(cloneSave(combatHandoff))}catch(e){console.error(e)}
   }
   return combatHandoff
 }
 async function dismissReportThen(tokens,next){
   if(!s.report){next();return true}
   if(!expeditionBound||presentation?.readOnly){next();return true}
   if(!tokens||!canDismissReport()){adoptSnapshot();display();return false}
   const result=await bound.dismissReport({generation:tokens.generation,rev:tokens.rev});
   adoptSnapshot();
   if(result?.status==='ok'&&!s.report){next();refresh();return true}
   mutationFailed(result);
   display();
   return false
 }
 async function commitExpedition(act,a,b,tokens,target){
   if(!expeditionBound){adoptSnapshot();display();return}
   if(!tokens){adoptSnapshot();message='';display();return}
   const current=adoptSnapshot();
   if(tokens.generation!==current.generation||tokens.rev!==(current.rev??0)||!canWrite())return;
   const input={generation:tokens.generation,rev:tokens.rev};
   if(act==='depart'){
     if(!canDepart()){adoptSnapshot();display();return}
     const result=await bound.depart(input);
     adoptSnapshot();
     if(result?.status==='ok'&&s.run){section='expedition';refresh()}
     else mutationFailed(result);
     return result
   }
   if(act==='route'){
     const step=+a,branch=+b;
     if(!canVisitRoute()||s.run.step!==step){adoptSnapshot();display();return}
     const stop=s.run.stops?.[step]?.[branch];
     if(!stop){adoptSnapshot();display();return}
     if(stop.enemies)return startInjectedBattle(step,branch,input,'start');
     const result=await bound.visitRouteStop({...input,step,branch});
     adoptSnapshot();
     if(result?.status==='ok'){restoreCommittedSection();refresh()}
     else mutationFailed(result);
     return result
   }
   if(act==='retry'){
     const step=+a,branch=+b;
     if(!canRetryEncounter(+b)||s.run.step!==step){adoptSnapshot();display();return}
     return startInjectedBattle(step,branch,input,'retry')
   }
   if(act==='resume'){
     if(!canResumeEncounter()){adoptSnapshot();display();return}
     handoffCombat('resume',{step:s.run.step,branch:s.run.branch});
     restoreCommittedSection();
     return {status:'ok'}
   }
   if(act==='retreat'){
     if(!canRetreat()){adoptSnapshot();display();return}
     const result=await bound.retreat(input);
     adoptSnapshot();
     if(result?.status==='ok'&&s.report){section='report';refresh()}
     else mutationFailed(result);
     return result
   }
   if(act==='ack'){
     if(!canAcknowledge()){adoptSnapshot();display();return}
     const identity={
       runId:target?.dataset?.runId??target?.getAttribute?.('data-run-id'),
       step:Number(target?.dataset?.step??target?.getAttribute?.('data-step')),
       branch:Number(target?.dataset?.branch??target?.getAttribute?.('data-branch')),
       attempt:Number(target?.dataset?.attempt??target?.getAttribute?.('data-attempt')),
       checkpointId:target?.dataset?.checkpointId??target?.getAttribute?.('data-checkpoint-id'),
       resultId:target?.dataset?.resultId??target?.getAttribute?.('data-result-id')
     };
     if(!identity.runId||!identity.checkpointId||!identity.resultId||!Number.isFinite(identity.step)||!Number.isFinite(identity.branch)||!Number.isFinite(identity.attempt)){
       adoptSnapshot();display();return
     }
     const result=await bound.acknowledgeResult({...input,...identity});
     adoptSnapshot();
     if(result?.status==='ok'){restoreCommittedSection();refresh()}
     else mutationFailed(result);
     return result
   }
 }
 async function startInjectedBattle(step,branch,input,kind){
   const focus=branchFocus(kind,branch);
   if(focus==null){
     message='Starting Focus must be supplied before a battle can begin.';
     display();
     return
   }
   const payload={...input,step,branch,focus};
   const result=kind==='retry'?await bound.retryBattle(payload):await bound.startBattle(payload);
   adoptSnapshot();
   if(result?.status==='ok'&&snapshotView.mode==='resume'){
     section='expedition';
     handoffCombat(kind,{focus,step,branch});
     refresh()
   }else mutationFailed(result);
   return result
 }
 async function injectedClick(target,act,a,b){
   const was=section;message='';
   const tokens=controlTokens(target);
   if(act==='close'){
     if(section==='report'&&s.report){
       busy=true;
       try{await dismissReportThen(tokens,()=>close())}finally{busy=false}
       return
     }
     return close()
   }
   if(act==='retrysave'){
     if(!tokens){adoptSnapshot();display();return}
     busy=true;
     try{
       await bound.retrySave({generation:tokens.generation,rev:tokens.rev});
       adoptSnapshot();
       refresh();display()
     }finally{busy=false}
     return
   }
   if(act==='reloadsave'){
     busy=true;
     try{
       if(typeof bound.reload==='function')await bound.reload();
       else if(typeof bound.load==='function')await bound.load();
       adoptSnapshot();refresh();display()
     }finally{busy=false}
     return
   }
   if(act==='back'||act==='go'||act==='again'){
     const leavingReport=section==='report'&&s.report&&(
       act==='again'||act==='back'||(act==='go'&&a!=='expedition')
     );
     if(leavingReport){
       busy=true;
       try{
         await dismissReportThen(tokens,()=>{
           if(act==='again')section='expedition';
           else navigate(act,a);
           display()
         })
       }finally{busy=false}
       return
     }
     if(act==='again')return;
     if(navigate(act,a)){display(was===section);return}
   }
   if(expeditionWrite(act)){
     busy=true;
     try{
       await commitExpedition(act,a,b,tokens,target);
       display(was===section&&act!=='depart'&&act!=='route'&&act!=='retreat'&&act!=='ack')
     }finally{busy=false}
     return
   }
   if(navigate(act,a)){display(was===section);return}
   if(!economyWrite(act))return;
   if(!canMutate()){adoptSnapshot();display();return}
   busy=true;
   try{
     const before=cloneSave(s);
     const result=await commitEconomy(act,a,b,tokens);
     if(result?.status==='ok'&&act==='collect'){
       const resource=before.units[a]?.job?.resource;
       if(resource)message='Collected 2 '+materials[resource].toLowerCase()+'.'
     }
     if(result?.status==='ok'&&act==='collectall'){
       const collected={};
       for(const [id,data] of Object.entries(before.units)){
         if(data.job&&!s.units[id]?.job)add(collected,{[data.job.resource]:2})
       }
       message='Collected '+Object.entries(collected).map(([key,n])=>n+' '+materials[key].toLowerCase()).join(', ')+'.'
     }
     display(was===section)
   }finally{busy=false}
 }
 function click(e){
   const target=e.target.closest('[data-cp]');
   if(dead||busy||root.hidden||!target||!root.contains(target)||target.disabled)return;
   const raw=target.dataset.cp??target.getAttribute?.('data-cp')??'';
   const [act,a,b]=String(raw).split(':');
   if(bound){
     void injectedClick(target,act,a,b).finally(()=>{
       if(!dead)options.onCampAction?.()
     });
     return
   }
   const was=section;message='';
   if(act==='close'){if(section==='report'){s.report=null;save()}return close()}
   if(act==='back'){
     section=section==='unit'?source:homes[section]?'homes':section==='leave'?'expedition':'camp';
   }else if(act==='go'){
     if(a==='expedition'&&s.report)section='report';else section=a
   }else if(act==='unit'&&unlocked(a)){source=section;selected=a;section='unit'}
   else if(act==='craft'&&unlocked(a)){selected=a;section='craft'}
   else if(act==='build'&&s.homes[a]<2&&pay(stepPrice(a))){s.homes[a]++;message='More beds are ready.'}
   else if(act==='invite'&&!unlocked(a)&&filled(species(a))<capacity(species(a))&&pay({seed:species(a)==='cat'?1:2})){
     s.units[a]=blank();
     if(eligible(a)&&!s.run&&s.party.length<4)s.party.push(a);
     message=guests[a][0]+' joined '+(joined(a)?'your party.':'the park.')
   }else if(act==='party'&&eligible(a)&&!s.run&&a!=='hero'&&unlocked(a)&&!s.units[a].job){
     if(joined(a))s.party=s.party.filter(id=>id!==a);
     else if(s.party.length<4)s.party.push(a)
   }else if(act==='train'&&!away(a)&&!s.units[a].job&&s.units[a].level<5&&pay(trainCost(a))){
     s.units[a].level++;message='Reached level '+s.units[a].level+'.'
   }else if(act==='job'&&a!=='hero'&&!away(a)&&!s.units[a].job&&['wood','fibre','seed'].includes(b)){
     s.units[a].job={resource:b,ends:Date.now()+60000};
     s.party=s.party.filter(id=>id!==a);message='Gathering '+materials[b].toLowerCase()+'.'
   }else if(act==='collect'&&s.units[a].job?.ends<=Date.now()){
     const k=s.units[a].job.resource;s.units[a].job=null;s.wallet[k]+=2;message='Collected 2 '+materials[k].toLowerCase()+'.'
   }else if(act==='collectall'){
     const collected={};
     for(const data of Object.values(s.units)){
       if(data.job&&data.job.ends<=Date.now()){
         add(collected,{[data.job.resource]:2});
         data.job=null
       }
     }
     add(s.wallet,collected);
     message='Collected '+Object.entries(collected).map(([key,n])=>n+' '+materials[key].toLowerCase()).join(', ')+'.'
   }else if(act==='item'&&!away(selected)){
     const item=gear[a],data=s.units[selected],slot=item.color?'cosmetic':'equipment';
     if(!data.items.includes(a)){
       if(!pay(item.price))return;
       data.items.push(a)
     }
     data[slot]=data[slot]===a?null:a;message=item.name+(data[slot]?' equipped.':' removed.')
   }else if(act==='depart'&&!s.run){
     s.report=null;s.count++;
     s.run={step:0,stops:itinerary(s.party.length),party:s.party.map(unit),bag:{},bonus:[],pending:false}
   }else if(act==='route'&&s.run&&s.run.step===+a){
     const o=s.run.stops[+a][+b];
     if(o.enemies)return fight(o);
     advance(o)
   }else if(act==='retreat'&&s.run)finish('Retreat');
   else if(act==='again'){s.report=null;section='expedition'}
   else return;
   if(was==='report'&&section!=='report')s.report=null;
   save();display(was===section&&act!=='depart'&&act!=='route')
 }
 function display(keep=false){
   if(dead||root.hidden)return;
   if(bound){adoptSnapshot();captureRenderTokens();renderedFocus.clear()}
   const top=keep?root.querySelector('.cp-body')?.scrollTop||0:0;
   const left=keep?root.querySelector('.cp-pick')?.scrollLeft||0:0;
   const page=section==='camp';
   const wallet=Object.entries(materials).map(([k,n])=>'<div>'+icons[k]+'<span>'+n+'<b>'+s.wallet[k]+'</b></span></div>').join('');
   const recovery=bound&&presentation?.retrySaveAllowed?btn('retrysave','Retry save',false,'cp-gold')
     :bound&&presentation?.reloadRequired?btn('reloadsave','Reload',false,'cp-gold'):'';
   root.innerHTML='<div class="cp-book" role="dialog" aria-modal="true" aria-label="Park ledger">'+
     '<div class="cp-top">'+(page?icons.home:btn('back','<span aria-label="Back">←</span>'))+'<strong>'+esc(labels[section]||homes[section].name)+'</strong>'+btn('close','Close')+'</div>'+
     '<div class="cp-store" aria-label="Park supplies">'+wallet+'</div>'+
     (!saving||message||recovery?'<div class="cp-alert" role="status">'+esc(!saving?'Save unavailable. Keep this tab open.':message)+recovery+'</div>':'')+
     '<div class="cp-body" tabindex="0">'+view()+'</div></div>';
   const body=root.querySelector('.cp-body'),strip=root.querySelector('.cp-pick');
   if(body)body.scrollTop=top;
   if(strip){
     strip.scrollLeft=left;
     const active=strip.querySelector('.cp-active');
     if(active&&(active.offsetLeft<left||active.offsetLeft+active.offsetWidth>left+strip.clientWidth))
       strip.scrollLeft=Math.max(0,active.offsetLeft-24)
   }
   root.querySelectorAll('canvas[data-unit]').forEach(canvas=>{
     const ctx=canvas.getContext('2d'),u=unit(canvas.dataset.unit);
     ctx.imageSmoothingEnabled=false;
     window.drawHero(ctx,u,38,63,51,'Sit',0,1)
   });
   root.querySelectorAll('canvas[data-scene]').forEach(canvas=>{
     function paint(){
       if(!canvas.isConnected||dead)return;
       const key=canvas.dataset.scene;
       const c=canvas.getContext('2d');c.imageSmoothingEnabled=false;
       c.fillStyle='#2a5546';c.fillRect(0,0,304,72);
       if(park.width){
         const [x,y]=({coast:[196,128],homes:[0,119],cat:[24,130],pigeon:[45,6],otter:[196,152]})[key]||[100,110];
         c.drawImage(park,x,y,304,72,0,0,304,72)
       }
       if(homes[key]){
         const id=members(key).find(unlocked)||members(key)[0];
         window.drawHero(c,unit(id),254,68,52,'Sit',0,-1)
       }
     }
     paint()
   })
 }
 function back(e){
   if(dead||root.hidden||e.key!=='Escape')return;
   e.preventDefault();e.stopPropagation();
   const target=root.querySelector('[data-cp="back"]');
   if(target)target.click();else close()
 }
 root.addEventListener('click',click);window.addEventListener('keydown',back,true);
 return {
   open,close,
   // Call before the story encounter. Recruitment can happen later.
   async meetBird(){
     if(bound){
       adoptSnapshot();
       if(!s.birdForm){
         if(birdChoice)return birdChoice;
         if(!canMutate())throw Error('bird-choice-unavailable');
         const tokens={generation:snapshotView.generation,rev:snapshotView.rev??0};
         birdChoice=(async()=>{
           let result;
           if(typeof bound.chooseBirdAppearance==='function'){
             result=await bound.chooseBirdAppearance({...tokens,signal:lifetime.signal})
           }else{
             const plumage=await window.BirdChoice.choose();
             if(dead)throw Error('camp-destroyed');
             result=await bound.meetBird({...tokens,plumage})
           }
           if(dead)throw Error('camp-destroyed');
           adoptSnapshot();
           if(result?.status!=='ok'||!s.birdForm)throw Error(result?.reason||'bird-choice-failed');
           refresh();
           return {id:'visitor',species:'bird',plumage:s.birdForm}
         })();
         try{return await birdChoice}finally{birdChoice=null}
       }
       return {id:'visitor',species:'bird',plumage:s.birdForm}
     }
     if(!s.birdForm){s.birdForm=await BirdChoice.choose();save()}
     return {id:'visitor',species:'bird',plumage:s.birdForm}
   },
   recruitBird(name='Bird'){
     if(bound){
       return (async()=>{
         adoptSnapshot();
         if(!s.birdForm)throw Error('Choose a bird before recruitment');
         if(!unlocked('visitor')){
           if(!canMutate())throw Error('recruit-unavailable');
           const tokens={generation:snapshotView.generation,rev:snapshotView.rev==null?0:snapshotView.rev};
           const result=await bound.recruitBird({...tokens,name});
           adoptSnapshot();
           if(result?.status!=='ok'&&!unlocked('visitor'))throw Error(result?.reason||'recruit-failed');
           refresh()
         }
         return unit('visitor')
       })()
     }
     if(!s.birdForm)throw Error('Choose a bird before recruitment');
     if(!unlocked('visitor')){
       s.units.visitor={...blank(),name,plumage:s.birdForm};
       if(!s.run&&s.party.length<4)s.party.push('visitor');
       save()
     }
     return unit('visitor')
   },
   getHero:()=>{if(bound)adoptSnapshot();return unit('hero')},
   getResidents:()=>{if(bound)adoptSnapshot();return Object.keys(s.units).filter(k=>k!=='hero').map(unit)},
   getHomes:()=>{if(bound)adoptSnapshot();return {...s.homes}},
   hasRun:()=>{if(bound)adoptSnapshot();return !!s.run},
   getPresentation:()=>{if(bound)adoptSnapshot();return presentation},
   getCombatHandoff:()=>{
     if(!combatHandoff||dead)return null;
     const snap=bound.getCommittedSnapshot();
     return !snap.suspended&&snap.presentation?.writable!==false&&snap.generation===combatHandoff.generation&&snap.rev===combatHandoff.rev?cloneSave(combatHandoff):null
   },
   destroy(){
     dead=true;lifetime?.abort();clearInterval(timer);root.removeEventListener('click',click);window.removeEventListener('keydown',back,true);
     root.hidden=true;root.replaceChildren()
   }
 }
}
})();
