import {W,H,road,roadX,trails,sites,clamp} from './world.mjs';
const {sin,cos,round,floor,PI}=Math;
const ink='#132e2c',dark='#283d31',bark='#563831',sun='#f9d47c',rust='#b4532b';
function sheet(w,h){
 const a=document.createElement('canvas');a.width=w;a.height=h;
 return a;
}
export function landscape(){
 let seed=7207;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const r=n=>floor(rand()*n),pick=a=>a[r(a.length)];
 const base=sheet(W,H),items=[],blocks=[];
 let c=base.getContext('2d');
 function box(x,y,w,h,k){c.fillStyle=k;c.fillRect(round(x),round(y),round(w),round(h))}
 function line(x,y,u,v,k,w=1){
  const n=Math.ceil(Math.max(1,Math.abs(u-x),Math.abs(v-y)));
  c.fillStyle=k;
  for(let i=0;i<=n;i++)c.fillRect(round(x+(u-x)*i/n),round(y+(v-y)*i/n),w,w);
 }
 function oval(x,y,a,b,k){
  for(let j=-b;j<=b;j++){
   const d=round(a*Math.sqrt(1-j*j/(b+.4)**2));box(x-d,y+j,d*2+1,1,k);
  }
 }
 function surface(w,h,fn){
  const old=c,tile=sheet(w,h);c=tile.getContext('2d');fn();c=old;return tile;
 }
 function put(tile,x,y,foot,solid){
  items.push({tile,x,y,foot});
  if(solid)blocks.push([x,y,...solid]);
 }
 function shadow(x,y,size){
  oval(x-7,y+2,size+6,round(size*.3),'#102e2a4a');
  oval(x,y,size,round(size*.21),'#14272280');
 }
 const mask=sheet(W,H),m=mask.getContext('2d');
 function track(points,width){
  m.strokeStyle='white';m.lineJoin=m.lineCap='round';m.lineWidth=width;
  m.beginPath();for(const [x,y] of points)m.lineTo(x,y);m.stroke();
 }
 for(const path of trails)track(path,53);
 const onTrail=m.getImageData(0,0,W,H).data;
 const random=Float32Array.from({length:65536},()=>rand()-.5);
 function noise(x,y){
  const i=floor(x),j=floor(y),u=x-i,v=y-j,k=i+256*j;
  return (random[k&65535]*(1-u)+random[(k+1)&65535]*u)*(1-v)+(random[(k+256)&65535]*(1-u)+random[(k+257)&65535]*u)*v;
 }
 const colors=s=>s.split(' ').map(hex=>parseInt(hex,16));
 const lawn=colors('102f30 164136 23553b 316a3b 497d3b 628f39 81a73d 9ebd4a bccf58 d8d86d');
 const asphalt=colors('263636 344344 425052 525d59 666d62 747a6c 8b8b76 9c9b81 b6aa84 caba8d');
 const earth=colors('464536 625637 79633e 866c47 997d4e b49158 c6a062 d4b170 eac988 f4d997');
 const pix=c.createImageData(W,H);
 for(let y=0;y<H;y++){
  const center=roadX(y);
  for(let x=0;x<W;x++){
   const k=4*(y*W+x),d=Math.abs(x-center);
   const big=noise(x/106,y/63),small=noise(x/16,y/8),grain=noise(x/5,y/3);
   const light=big*5+noise(x/43,y/20)*3+small*2+grain+rand()*.94;
   const edge=d+small*20+big*20+grain*10;
   const verge=clamp((edge-48)/29,0,1);
   const path=onTrail[k+3]>0&&light>-1.8;
   const grass=3.9+light+1.5*(1-Math.min(d/300,1))-(path?0:1);
   const pave=edge<73&&y>279&&noise(x/32,y/22)+grain*.35>-.66+verge*.5;
   const paint=pave&&((Math.abs(d-54)<1.4)||(d<2&&y%53<21))&&grain>-.29&&rand()>.17;
   const palette=paint||(!pave&&path)?earth:pave?asphalt:lawn;
   const rgb=palette[clamp(floor(pave?4.1+light*.8+(paint?3:0):path?5+light:grass),0,9)];
   pix.data[k]=rgb>>16;pix.data[k+1]=rgb>>8;pix.data[k+2]=rgb;pix.data[k+3]=255;
  }
 }
 c.putImageData(pix,0,0);
 for(let i=0;i<49000;i++){
  const x=r(W),y=r(H);
  box(x,y,1+r(4),1,pick(['#fff7aa48','#182d2b42','#1735373d']));
 }
 for(let y=300;y<H;y+=12+r(20)){
  let x=roadX(y)+r(130)-65,v=y;
  for(let j=0;j<4+r(7);j++){
   const u=x+r(17)-8,w=v+r(8)-2;
   line(x,v+1,u,w+1,'#e8c58a63');line(x,v,u,w,'#16292ac4');
   if(r(3)===0)box(x-2,v-1,4,3,'#62853e');
   x=u;v=w;
  }
 }
 for(let i=0;i<3500;i++){
  const y=258+r(H-258),x=roadX(y)+(r(2)?1:-1)*(28+r(67));
  box(x,y,r(4)+1,2,pick(['#d2772a','#f2ba54','#94a43d','#693e2e','#e8d897','#416c3a']));
  box(x-1,y+2,3,1,'#142a2a73');
 }
 // Harbour below the ridge.
 for(let j=0;j<235;j++)box(0,j,W,1,['#75c6c6','#96d7cc','#b4e2cb','#f8e7b0','#73b3a2','#387e7c'][Math.min(5,floor(j/40))]);
 for(let i=0;i<70;i++)oval(r(W),65+r(58),20+r(52),3+r(9),'#fff6c9a0');
 for(let layer=0;layer<2;layer++)for(let x=0;x<W;x+=9+r(15)){
  const y=80+r(64)+layer*26,w=9+r(26);
  box(x,y,w,181-y,layer?'#59938e':'#82b4a3');
  box(x+w-5,y,5,175-y,'#f6ebba66');
  for(let j=y+4;j<172;j+=5)box(x+2,j,w-10,2,'#3b817741');
 }
 for(let i=0;i<18;i++){
  const x=i*79,y=132+r(25);
  line(x,180,x+4,y,'#435f5d',3);line(x+16,180,x+4,y,'#435f5d',2);
  line(x-6,y+2,x+40,y-16,'#6a5951',3);line(x-5,y+1,x+40,y-17,'#e0ad72');
  line(x+34,y-13,x+34,y+9,'#505951');
 }
 box(0,180,W,48,'#4b9f9a');
 for(let i=0;i<2300;i++)box(r(W),180+r(48),1+r(18),1,pick(['#a2d7b3','#d6eab5','#377e80','#529085']));
 for(let j=0;j<3;j++)for(let x=0;x<W;x+=9)oval(x,225+j*11,16,5+r(11),['#3c7860','#245846',ink][j]);
 for(let x=0;x<W;x+=32){box(x,238,31,16,'#525748');box(x,237,31,4,'#c9b684');box(x,241,2,13,'#282f2d')}
 const palettes=[
 ['#092832','#0d3a33','#15503b','#25663b','#468339','#7b9e38','#aed04e'],
 ['#102c30','#123e34','#1d5736','#467633','#689639','#a4b938','#e3db5a'],
 ['#0d3335','#145448','#236947','#37853f','#6aa744','#a3cb54','#e8e876']
 ];
 function bush(x,y,s,p=pick(palettes)){
  oval(x,y,s,round(s*.5),p[0]);
  for(let i=0;i<s*4;i++){
   const a=rand()*6.28,l=Math.sqrt(rand()),dx=cos(a)*l*s,dy=sin(a)*l*s*.55;
   const k=clamp(floor(2.6+(dx-dy*2)/s+r(3)-1),0,5);
   const u=x+dx,v=y+dy;
   box(u-2,v,5,3,p[k]);box(u-1,v-1,4,2,p[k+1]);box(u+2,v-2,2,1,p[k+1]);
  }
 }
 function fern(x,y,s){
  for(let j=0;j<16;j++){
   const dx=(rand()-.5)*s*2,h=s*(.3+rand()*.76),col=pick(['#4c8339','#99bd3b','#266038','#649d3a']);
   for(let k=0;k<18;k++){
    const t=k/17,u=x+dx*t,v=y-h*t*(1.9-t*1.3);
    box(u,v,k<12?3:2,3,ink);box(u+1,v,1,2,col);
   }
  }
 }
 function creeper(x,y,h){
  for(let i=0;i<h;i++){
   x+=r(3)-1;box(x,y+i,1,2,'#233f29');
   if(r(3)===0)box(x-2+r(4),y+i,3,2,pick(['#508332','#b1bd49','#396630']));
  }
 }
 const shrubs=Array.from({length:12},(_,i)=>surface(92,68,()=>{
  bush(46,43,18+r(19));fern(34,54,14+r(14));
  if(i%3===1)for(let j=0;j<13;j++)box(26+r(34),26+r(14),3,2,pick(['#ffb34c','#e45824','#f4db7d']));
 }));
 const trees=Array.from({length:5},(_,i)=>surface(240,216,()=>{
  for(let j=0;j<9;j++){
   const x=120+r(63)-32;
   line(x,190+r(6),117,155,bark,5);line(x+1,190,118,155,'#a17449',1);
  }
  for(let j=0;j<20;j++)line(110+j,189,102+j,61,[ink,'#402e27','#604232','#865438'][r(4)],2);
  for(let j=0;j<13;j++){
   const x=26+r(185),y=63+r(68);
   line(114,153,x,y,bark,6);line(114,152,x,y,'#795337',2);
   if(j%2)creeper(x,y,22+r(34));
  }
  for(let j=0;j<56;j++){
   const angle=rand()*PI*2,q=Math.sqrt(rand());
   bush(118+cos(angle)*q*84,85+sin(angle)*q*46,19+r(13),palettes[i%3]);
  }
  fern(129,194,21);
 }));
 const open=(x,y)=>Math.abs(x-roadX(y))<91||!!onTrail[(floor(y)*W+floor(x))*4+3]||
   sites.some(([u,v,,, ,w])=>Math.abs(u-x)<w+42&&Math.abs(y-v)<88);
 for(let i=0;i<5600;i++){
  const x=r(W),y=244+r(H-244);
  if(open(x,y)){
   if(Math.abs(x-roadX(y))>63&&r(7)===0)fern(x,y,8+r(12));
   continue;
  }
  if(i%3)c.drawImage(pick(shrubs),x-46,y-50);
  else fern(x,y,7+r(24));
 }
 for(let y=266;y<H+80;y+=89)for(let x=24;x<W;x+=102){
  const u=x+r(76)-38,v=y+r(65)-32;
  if(open(u,v)||open(u,v-36)||open(u-25,v)||open(u+25,v))continue;
  shadow(u,v,52);put(pick(trees),u,v,190,[12,7]);
 }
 const almond=surface(304,258,()=>drawKetapang(c,152,231,1.06,false));
 for(const [x,y] of [[496,2065],[850,1792],[396,1328],[895,1110],[803,617],[476,362],[868,350]]){
  shadow(x,y,74);put(almond,x,y,231,[14,8]);
 }
 function concrete(x,y,w,h){
  box(x,y,w,h,ink);box(x+2,y+1,w-4,h-3,'#79765b');box(x+2,y+1,w-4,3,'#c9b991');
  box(x+2,y+5,4,h-7,'#534f3c');
  for(let i=0;i<w*h/15;i++)box(x+2+r(w-5),y+2+r(h-4),1+r(3),1,pick(['#283d2d82','#faf0bc55']));
 }
 function sign(x,y,label){
  box(x-3,y-32,6,33,ink);box(x-2,y-32,3,31,'#ac6735');
  const w=label.length*6+13;
  box(x-w/2,y-36,w,17,ink);box(x-w/2+2,y-34,w-4,13,'#285a48');
  box(x-w/2+2,y-35,w-4,1,sun);
  c.fillStyle='#fff3bb';c.font='bold 9px monospace';c.textAlign='center';c.fillText(label,x,y-25);
 }
 function windowPane(x,y,w,h){
  box(x,y,w,h,ink);box(x+2,y+2,w-4,h-4,'#2e5151');
  for(let i=2;i<h-4;i++)box(x+2,y+i,w-4,1,'#47756a');
  for(let j=1;j<4;j++)line(x+3+j*3,y+h-5,x+11+j*3,y+3,'#c9ecbc78');
 }
 for(const [x,y,, ,kind,w,h] of sites){
  shadow(x,y,w);
  const tile=surface(276,194,()=>{
   c.translate(138,154);
   if(kind==='van'){
    for(const a of [-34,30]){
     oval(a,-6,12,12,ink);oval(a,-6,8,8,bark);oval(a,-6,4,4,'#98957e');
    }
    box(-54,-50,95,40,ink);box(-55,-36,111,26,ink);
    box(-52,-48,90,36,'#cd6534');box(-52,-33,105,19,rust);
    for(let i=0;i<15;i++)box(38,-48+i,2+i,1,'#df8c44');
    box(-50,-48,82,3,'#f0b86a');box(-52,-29,103,5,'#dfc17b');
    for(const u of [-48,-21,9])windowPane(u,-44,25,15);
    line(37,-43,44,-32,ink,3);box(4,-46,2,33,bark);
    box(22,-26,6,2,ink);box(48,-28,6,6,sun);box(-53,-25,4,6,'#ff642b');
    box(40,-15,18,4,'#899182');
    for(let i=0;i<65;i++)box(r(92)-50,-23+r(9),3,1,pick([bark,rust,'#f2964c']));
    bush(-28,-49,20);bush(-6,-47,11);creeper(-19,-47,31);creeper(4,-48,15);
    fern(-47,0,25);fern(24,3,14);
   }else if(kind==='lookout'){
    for(let i=-2;i<=2;i++)concrete(i*22-11,-12,22,14);
    sign(0,-6,'SERAPONG');
   }else if(kind==='shelter'){
    for(const i of [-56,0,56])concrete(i-4,-68,9,68);
    for(let i=0;i<3;i++)box(-48,-26+i*5,91,4,'#8d5538');
    for(const i of [-36,32])box(i,-14,4,14,ink);
    box(-50,-17,97,5,ink);box(-49,-17,95,2,'#dc9652');
    box(12,-59,36,32,ink);box(15,-56,30,26,'#e5c683');
    line(20,-52,30,-41,rust,2);line(30,-41,39,-51,rust,2);
    for(let i=0;i<8;i++)box(18,-39+i,4+r(15),1,'#8a724c');
    concrete(-73,-77,146,13);box(-71,-68,141,3,'#26665d');
    sign(-54,-19,'BUS');
   }else{
    const ht=kind==='bunker'?54:kind==='pump'?85:68;
    box(-w,-ht,w*2,ht,ink);
    for(let j=0;j<ht/8;j++)for(let i=0;i<11;i++)box(-w+i*18+j%2*4,-ht+j*8,17,7,pick(['#464f42','#535843','#61604c']));
    for(const a of [-w+3,w-17])concrete(a,-ht,14,ht);
    if(kind==='bunker'){
     concrete(-42,-45,84,45);box(-33,-38,66,37,'#122324');box(-24,-36,55,35,'#081919');
     for(let i=0;i<4;i++)concrete(-36-i*4,-5+i*5,72+i*8,6);
     box(50,-32,34,8,'#0c2021');fern(44,5,31);
    }else{
     for(const a of [-65,-20,26]){
      concrete(a-3,-ht+14,39,46);box(a,-ht+18,32,39,'#122325');oval(a+16,-ht+19,16,9,ink);
      box(a+22,-ht+21,3,34,'#637866');
      if(kind==='pump')for(let j=0;j<5;j++)box(a+j*6,-ht+18,2,39,'#72553d');
     }
     if(kind==='pump'){
      for(const [dy,k] of [[0,ink],[-3,'#8d472e'],[-8,'#ca6c35'],[-11,'#efb365']])box(-100,-7+dy,178,6,k);
      for(let i=-90;i<76;i+=38)box(i,-21,6,21,dark);
      oval(15,-14,12,12,ink);oval(15,-14,10,10,rust);oval(15,-14,7,7,dark);
      line(15,-24,15,-4,'#ee7641',2);line(5,-14,25,-14,'#ee7641',2);
     }else for(let j=0;j<5;j++)concrete(-50-j*5,-14+j*7,100+j*10,9);
    }
    concrete(-w-4,-ht-8,w*2+8,13);
    for(let i=0;i<14;i++)bush(r(w*2)-w,-ht-8,8+r(13));
    for(let i=0;i<15;i++)creeper(r(w*2)-w,-ht,10+r(39));
    fern(-w+8,5,32);fern(w-7,2,37);
   }
   if(kind==='shelter'){bush(36,-79,19);creeper(27,-75,30);fern(63,2,26)}
  });
  put(tile,x,y,154,[w,h]);
 }
 for(const [x,y,label] of [[550,1640,'< BUNKER'],[803,1317,'PUMP >'],[531,980,'< STEPS'],[730,804,'PORT ^'],[748,1968,'PORT ^']]){
  shadow(x,y,13);put(surface(80,44,()=>sign(40,41,label)),x,y,41,[4,4]);
 }
 for(let i=0;i<210;i++){
  const y=292+r(H-305),x=roadX(y)+(r(2)?1:-1)*(77+r(35));
  if(onTrail[(y*W+floor(x))*4+3]||sites.some(([u,v])=>Math.hypot(u-x,v-y)<96))continue;
  c.drawImage(pick(shrubs),round(x)-46,y-49);
 }
 items.sort((a,b)=>a.y-b.y);
 return {base,items,blocks};
}
