(()=>{
const $=q=>document.querySelector(q),g=$('#stage').getContext('2d');
$('#bg').getContext('2d').drawImage(estate(),0,0);
const visitor={species:'bird',plumage:'pigeon'},hero={species:'cat',design:catDefault};
let until=0,interval;
fetch('../freddie.glb').then(r=>r.arrayBuffer()).then(prepareActors).catch(()=>{$('#info').textContent='Freddie could not load. Reload to compare sizes.'});
function paint(){
 const now=performance.now(),t=now/1000;
 BirdChoice.landscape(g,240,120);
 drawHero(g,hero,77,92,52,'Sit',t,1);
 const leap=Math.sin(Math.PI*Math.max(0,until-now)/420);
 drawHero(g,visitor,166-leap*30,92-leap*11,48,leap>0?'Swat':'Sit',t,-1)
}
async function choose(){
 clearInterval(interval);$('main').hidden=true;
 visitor.plumage=await BirdChoice.choose(visitor.plumage);
 const bird=BirdArt.list.find(b=>b.id===visitor.plumage);
 $('h1').textContent=bird.name;$('main p').textContent=bird.mark;
 $('main').hidden=false;paint();interval=setInterval(paint,50)
}
$('#again').onclick=choose;
$('#strike').onclick=()=>until=performance.now()+420;
$('#scarf').onclick=e=>{
 visitor.cosmetic=visitor.cosmetic?null:{kind:'scarf',color:'#ed6149'};
 e.target.textContent=visitor.cosmetic?'Remove scarf':'Try scarf';paint()
};
choose()
})();
