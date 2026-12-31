(()=>{
'use strict';
const {list,draw}=BirdArt;
function landscape(g,w,h){
 g.imageSmoothingEnabled=false;
 g.drawImage(estate(),30,96,440,220,0,0,w,h)
}
function choose(initial='pigeon'){
 return new Promise(resolve=>{
   const box=document.createElement('dialog');
   box.className='plumage';box.setAttribute('aria-label','Choose a bird');
   box.innerHTML=`<header>◆　 A new companion 　◆</header>
   <canvas class="bc-stage" width="240" height="120"></canvas>
   <div class="bc-caption"><button aria-label="Previous bird">‹</button>
   <div aria-live="polite"><strong></strong><small></small></div>
   <button aria-label="Next bird">›</button></div>
   <div class="bc-grid"></div>
   <p>Appearance only. The same companion, skills and equipment.</p>
   <button class="bc-confirm">Choose this bird</button>`;
   const find=q=>box.querySelector(q),grid=find('.bc-grid'),g=find('canvas').getContext('2d');
   let i=Math.max(0,list.findIndex(b=>b.id===initial)),timer;
   function paint(){
     landscape(g,240,120);
     draw(g,{plumage:list[i].id},120,103,81,'Sit',performance.now()/1000,1)
   }
   function select(index){
     i=(index+list.length)%list.length;
     find('strong').textContent=list[i].name;
     find('small').textContent=list[i].latin;
     Array.from(grid.children).forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
     paint()
   }
   list.forEach((b,j)=>{
     const tile=document.createElement('button'),icon=document.createElement('canvas');
     icon.width=76;icon.height=56;
     icon.getContext('2d').drawImage(BirdArt.sprite(b.id),0,0);
     tile.setAttribute('aria-label',b.name);tile.title=b.name;
     tile.onclick=()=>select(j);tile.append(icon);grid.append(tile)
   });
   find('.bc-caption button').onclick=()=>select(i-1);
   find('.bc-caption button:last-child').onclick=()=>select(i+1);
   box.onkeydown=e=>{
     if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
       e.preventDefault();select(i+(e.key==='ArrowRight'?1:-1));grid.children[i].focus()
     }
     e.stopPropagation()
   };
   box.oncancel=e=>e.preventDefault();
   find('.bc-confirm').onclick=()=>{
     clearInterval(timer);box.close();box.remove();resolve(list[i].id)
   };
   document.body.append(box);select(i);box.showModal();
   timer=setInterval(paint,125)
 })
}
window.BirdChoice={choose,landscape};
})();
