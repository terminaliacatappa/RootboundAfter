/* Shared pixel actors for the clearing, portraits and combat. */
(()=>{
const defaults={style:'Original',face:'Freddie',floof:50,ink:'#39262b',accent:'#e67b31',build:50,head:50,fur:50,ears:50,angle:50,paws:50,tail:50,plume:50,curve:'Full',toes:'Soft',earType:'Pointed',coat:'#c99d62',mark:'#fff0cc',eye:'#dcba2c',pattern:'Natural'};
const cloth=(g,item,x,y,s,dir)=>{
 if(!item)return;
 g.save();g.translate(Math.round(x),Math.round(y));g.scale(dir*s/32,s/32);
 const box=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
 if(item.kind==='flower'){
   g.translate(0,-11);
   for(const [x,y] of [[0,-3],[0,3],[3,0],[-3,0]]){
     box('#70452b',x-2,y-2,5,5);box(item.color,x-1,y-1,3,3)
   }
   box('#da662c',-1,-1,3,3);box('#fff7c0',-1,-1,2,1)
 }else{
   box('#38232b',-7,-2,15,5);box(item.color,-6,-1,13,3);
   if(item.kind==='scarf'){
     box('#5c2930',-10,0,7,4);box(item.color,-11,1,7,2);
     box('#5c2930',-8,2,4,5);box(item.color,-7,2,2,4)
   }else{
     box(item.color,-2,2,8,2);box(item.color,0,4,4,2);box('#fff3b5',1,3,2,1)
   }
   box('#ffe8c0',-4,-1,6,1)
 }
 g.restore()
};
const birds=[
'                 kkkkk   ',
'                kgGGGGk  ',
'               kgGGGGGGk ',
'               kgGGkYGGkk',
'              kggGGGGGkKK',
'              kppPPPPPk  ',
'             kpPPPPPPk   ',
'           kkkpPPPrRRk   ',
'        kkkGGGkrrrRRRk   ',
'      kkGGgggggkOOOOk    ',
'     kgGGgGGgggkgGGGk    ',
'   kkGgggGGgggkgGGGk     ',
' kkggyyYYggggkgGGGk      ',
'kkKKKKKKkkkkgggggk       ',
' kkkkkkk    kkkkk        ',
'            r   r        ',
'           rr  rr        '];
const otters=[
'               kk kkkk    ',
'              kBbBbbbbk   ',
'              kbBBBkBBBkk ',
'              kBBBCcCCckk ',
'             kbBbcCCCCCk  ',
'           kkbBBbcCCkkk   ',
'          kbBBbbbcCCk     ',
'         kbBBBbbbcCCk     ',
'        kbBBbbbbbkCCk     ',
'       kbBBbbbbbkbCCk     ',
'       kbbbbbkkbkbcck     ',
'     kkkbbbkbbkkbbbck     ',
'  kkkbbkbbbbkkbbbbbck    ',
'kkbbbkkkbbbbbbkkkkkk     ',
'kkkkk   kkbbkk  kbbkk    ',
'          kkkk   kkkk    '];
const colors={k:'#211d23',K:'#44404d',G:'#a2c960',g:'#568648',p:'#a66087',P:'#e6a2bb',r:'#ae5248',R:'#e07744',O:'#f49738',Y:'#fff1b3',y:'#e3bf4d',b:'#734835',B:'#a76d42',C:'#ffdfa6',c:'#d7a877'};
function wild(g,u,x,y,h,pose,t,dir){
 const bird=u.species==='pigeon',art=bird?birds:otters,f=bird?.83:.92;
 g.save();g.translate(x,y);g.scale(dir*h*f/art.length,h*f/art.length);
 g.fillStyle='#263b344d';g.beginPath();g.ellipse(0,0,9,2,0,0,7);g.fill();
 g.translate(-13,-art.length-Math.round(Math.sin(t*(pose==='Sit'?3:12))*(pose==='Sit'?.6:2)));
 art.forEach((line,j)=>{
   for(let i=0;i<line.length;i++){
     const color=colors[line[i]];
     if(color){g.fillStyle=color;g.fillRect(i,j,1.03,1.03)}
   }
 });
 cloth(g,u.cosmetic,17,6,16,1);g.restore()
}
const cache=new Map();
let painter,surface,current='';
window.prepareActors=buffer=>{
 surface=document.createElement('canvas');surface.width=surface.height=600;
 painter=Freddie(surface,buffer)
};
window.catDefault=defaults;
window.wear=cloth;
window.drawHero=function(g,u,x,y,h,pose='Sit',t=0,dir=1){
 if(u.species&&u.species!=='cat')return wild(g,u,x,y,h,pose,t,dir);
 if(!painter)return;
 const d={...defaults,...u.design},signature=JSON.stringify(d);
 if(!Object.hasOwn(painter.clips,pose))pose='Sit';
 const frame=pose==='Sit'?(Math.floor(t*2)%6===1?1:0):Math.floor((t%painter.clips[pose].dur)*12);
 const id=signature+pose+frame;
 let icon=cache.get(id);
 if(!icon){
   if(signature!==current){painter.update(d);current=signature}
   painter.draw({clip:pose,time:pose==='Sit'?frame*1.2:frame/12,yaw:-53,pitch:22,scale:135,cx:0,cy:.65,headScale:1.34+(d.head-50)*.005,headLift:16,headTurn:20});
   icon=document.createElement('canvas');icon.width=icon.height=120;
   const c=icon.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(surface,0,0,120,120);
   if(cache.size>=96)cache.delete(cache.keys().next().value);
   cache.set(id,icon)
 }
 g.save();g.imageSmoothingEnabled=false;g.translate(Math.round(x),Math.round(y));g.scale(dir,1);
 const size=Math.round(h*2.68);
 g.drawImage(icon,-Math.round(size/2),-Math.round(size*.64),size,size);
 cloth(g,u.cosmetic,h*.17,-h*.38,h,1);g.restore()
};
})();
