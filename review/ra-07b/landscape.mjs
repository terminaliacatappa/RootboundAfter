import {W,H,road,roadX,trails,sites,clamp,inClearing} from './world.mjs';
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
 const hex=s=>s.split(' ').map(v=>parseInt(v,16));
 // Park-matched lawn, weathered asphalt and packed earth. Channels are masked
 // because ImageData clamps values above 255 and would otherwise paint cyan.
 const lawn=hex('163c32 1e4c36 275c38 34703a 45803c 5a8e3c 74a03e 8eb044 a8c048 c0cc58');
 const asphalt=hex('2a3330 343c38 3e4742 4a5248 585e50 676c58 787866 8a8770 9c9578 b0a684');
 const earth=hex('4a4330 5c5234 6e5e38 7d6840 8d7546 a1844e b49458 c4a462 d4b56e e4c67c');
 const pix=c.createImageData(W,H);
 for(let y=0;y<H;y++){
  const center=roadX(y);
  for(let x=0;x<W;x++){
   const k=4*(y*W+x),d=Math.abs(x-center);
   const big=noise(x/106,y/63),small=noise(x/16,y/8),grain=noise(x/5,y/3);
   const light=big*5+noise(x/43,y/20)*3+small*2+grain+rand()*.7;
   const edge=d+small*16+big*14+grain*8;
   const verge=clamp((edge-50)/26,0,1);
   const path=onTrail[k+3]>0&&light>-1.6;
   const grass=4.4+light+1.2*(1-Math.min(d/320,1))-(path?0:.6)+(inClearing(x,y)?1.1:0);
   const pave=edge<70&&y>268&&noise(x/32,y/22)+grain*.35>-.62+verge*.45;
   const paint=pave&&((Math.abs(d-52)<1.3)||(d<1.6&&y%56<18))&&grain>-.2&&rand()>.22;
   const worn=pave&&!paint&&rand()>.965;
   const palette=paint||(!pave&&path)?earth:pave?asphalt:lawn;
   const idx=clamp(floor(pave?4.4+light*.7+(paint?3.2:0)-(worn?1.4:0):path?5.1+light:grass),0,9);
   const rgb=palette[idx];
   pix.data[k]=rgb>>16;pix.data[k+1]=(rgb>>8)&255;pix.data[k+2]=rgb&255;pix.data[k+3]=255;
  }
 }
 c.putImageData(pix,0,0);
 // Cooler harbour haze in the north, warmer shade in the south canopy.
 for(let y=250;y<H;y++){
  const north=clamp((720-y)/470,0,1);
  const south=clamp((y-1500)/760,0,1);
  if(north>0){
   c.fillStyle=`rgba(126,176,168,${(north*0.16).toFixed(3)})`;
   c.fillRect(0,y,W,1);
  }
  if(south>0){
   c.fillStyle=`rgba(18,42,34,${(south*0.10).toFixed(3)})`;
   c.fillRect(0,y,W,1);
  }
 }
 for(let i=0;i<9000;i++){
  const x=r(W),y=250+r(H-250);
  if(Math.abs(x-roadX(y))<58)continue;
  box(x,y,1+r(3),1,pick(['#d8e27a33','#17352a38','#1a3d2c32']));
 }
 for(let y=310;y<H;y+=18+r(22)){
  let x=roadX(y)+r(90)-45,v=y;
  for(let j=0;j<3+r(5);j++){
   const u=x+r(13)-6,w=v+r(7)-2;
   line(x,v+1,u,w+1,'#cbb27a55');line(x,v,u,w,'#1a2c2aa8');
   if(r(4)===0)box(x-1,v-1,3,2,'#5d7d3c');
   x=u;v=w;
  }
 }
 for(let i=0;i<1800;i++){
  const y=270+r(H-270),x=roadX(y)+(r(2)?1:-1)*(30+r(58));
  box(x,y,r(3)+1,2,pick(['#c46a2a','#d8a84a','#8a9a3c','#5c3a2c','#d8cc90','#3d6840']));
  box(x-1,y+2,3,1,'#142a2a55');
 }
 paintHarbour();
 const palettes=[
  ['#0b2a28','#12382c','#1b4e32','#2d6a38','#4a8638','#7aa03a','#b4cc4c'],
  ['#102c28','#164032','#245c34','#3f7834','#649438','#9cb43a','#d6d45a'],
  ['#0e322c','#185040','#276844','#3c8440','#6aa444','#a4c850','#e0e070']
 ];
 function bush(x,y,s,p=pick(palettes)){
  oval(x,y+1,s,round(s*.48),p[0]);
  for(let i=0;i<s*5;i++){
   const a=rand()*6.28,l=Math.sqrt(rand()),dx=cos(a)*l*s,dy=sin(a)*l*s*.52;
   const k=clamp(floor(2.4+(dx-dy*2.1)/s+r(3)-1),0,5);
   const u=x+dx,v=y+dy;
   box(u-2,v,5,3,p[k]);box(u-1,v-1,4,2,p[k+1]);box(u+2,v-2,2,1,p[Math.min(6,k+2)]);
  }
 }
 function fern(x,y,s){
  for(let j=0;j<14;j++){
   const dx=(rand()-.5)*s*2,h=s*(.34+rand()*.7),col=pick(['#4c8339','#99bd3b','#266038','#649d3a']);
   for(let k=0;k<16;k++){
    const t=k/15,u=x+dx*t,v=y-h*t*(1.85-t*1.25);
    box(u,v,k<11?3:2,3,ink);box(u+1,v,1,2,col);
    if(k%3===1)box(u+(dx<0?-2:2),v,2,1,col);
   }
  }
 }
 function creeper(x,y,h){
  for(let i=0;i<h;i++){
   x+=r(3)-1;box(x,y+i,1,2,'#233f29');
   if(r(3)===0)box(x-2+r(4),y+i,3,2,pick(['#508332','#b1bd49','#396630']));
  }
 }
 function blade(x,y,dx,dy,bow,w,light,greens){
  const length=Math.ceil((Math.abs(dx)+Math.abs(dy)+bow)*1.4);
  for(let j=0;j<=length;j++){
   const t=j/length,X=x+dx*t,Y=y+dy*t-4*bow*t*(1-t);
   const angle=Math.atan2(dy+4*bow*(2*t-1),dx);
   const rad=Math.max(0,round(w*(1-t*t)));
   const b=clamp(light+floor(2*sin(t*PI))-(t<.2?1:0),0,greens.length-1);
   for(let k=-rad;k<=rad;k++){
    const col=Math.abs(k)===rad?ink:greens[clamp(b+(k===0?1:k>0?0:-1),0,greens.length-1)];
    box(X-k*sin(angle),Y+k*cos(angle),1,1,col);
   }
  }
 }
 const shrubs=Array.from({length:10},(_,i)=>surface(92,68,()=>{
  bush(46,43,16+r(16),palettes[i%3]);fern(34,54,12+r(12));
  if(i%3===1)for(let j=0;j<9;j++)box(28+r(30),28+r(12),3,2,pick(['#e8a044','#d45a28','#ead27a']));
 }));
 function rainTree(seedOff,wide){
  return surface(wide?268:228,wide?236:210,()=>{
   const cx=wide?134:114,foot=wide?214:190;
   for(let j=0;j<8;j++){
    const x=cx+r(54)-27;
    line(x,foot+r(5),cx-2,foot-36,bark,5);line(x+1,foot,cx-1,foot-36,'#a17449',1);
   }
   for(let j=0;j<18;j++)line(cx-10+j,foot-1,cx-16+j,foot-118,[ink,'#402e27','#604232','#865438'][r(4)],2);
   box(cx-8,foot-120,16,8,'#3a2a24');
   for(let j=0;j<11;j++){
    const x=22+r(wide?220:180),y=48+r(62);
    line(cx,foot-78,x,y,bark,5);line(cx,foot-79,x,y,'#795337',2);
    if(j%2)creeper(x,y,18+r(28));
   }
   const p=palettes[seedOff%3];
   for(let j=0;j<48;j++){
    const angle=rand()*PI*2,q=Math.sqrt(rand());
    bush(cx+cos(angle)*q*(wide?92:78),72+sin(angle)*q*(wide?50:42),16+r(12),p);
   }
   fern(cx+8,foot+2,18);
  });
 }
 function palmTree(){
  return surface(168,214,()=>{
   const greens=['#0e3525','#1a4a2c','#2d6a34','#45843a','#6aa044','#97b83e','#c3d45c'];
   for(let i=0;i<18;i++)box(62+r(40),196+r(8),10+r(12),2,'#163f29');
   for(let y=198;y>78;y--){
    const lean=round((198-y)*.08);
    box(80+lean,y,9,1,ink);box(81+lean,y,6,1,y%4?'#7a5234':'#4a3428');box(86+lean,y,2,1,'#c49252');
   }
   const crownX=90,crownY=78;
   for(const [dx,dy,b] of [[-52,-8,3],[48,-10,4],[-38,-28,2],[36,-30,3],[-18,-40,2],[16,-42,4],[-58,10,5],[54,8,5],[-8,-18,3],[10,6,4]]){
    blade(crownX,crownY,dx,dy,10+r(8),3,b,greens);
   }
   oval(crownX,crownY+8,7,5,'#6a3a22');oval(crownX+2,crownY+10,4,3,'#c45a22');
  });
 }
 function understory(){
  return surface(150,128,()=>{
   for(let j=0;j<5;j++)line(70+r(16)-8,118,74,86,bark,3);
   for(let j=0;j<22;j++){
    const angle=rand()*PI*2,q=Math.sqrt(rand());
    bush(74+cos(angle)*q*48,58+sin(angle)*q*28,12+r(10),palettes[r(3)]);
   }
   fern(78,120,16);
  });
 }
 const trees=[rainTree(0,false),rainTree(1,true),rainTree(2,false),rainTree(0,true),palmTree(),understory(),rainTree(1,false)];
 const almond=surface(304,258,()=>drawKetapang(c,152,231,1.06,false));
 const posts=[[719,1395],[273,1314],[1036,1150],[1062,1074]];
 const open=(x,y)=>Math.abs(x-roadX(y))<96||!!onTrail[(floor(y)*W+floor(x))*4+3]||
   sites.some(([u,v,,, ,w])=>Math.abs(u-x)<w+48&&Math.abs(y-v)<92)||inClearing(x,y,18)||
   posts.some(([u,v])=>Math.hypot(u-x,v-y)<78);
 // Clustered undergrowth, kept off the road, trails, landmarks and combat ground.
 for(let i=0;i<5200;i++){
  const x=r(W),y=250+r(H-250);
  if(open(x,y)){
   if(Math.abs(x-roadX(y))>68&&r(8)===0)fern(x,y,7+r(10));
   continue;
  }
  if(i%5===0)fern(x,y,8+r(18));
  else if(i%5===1)c.drawImage(trees[5],x-75,y-118);
  else c.drawImage(pick(shrubs),x-46,y-50);
 }
 const plantings=[
  [118,1988,0],[214,1864,1],[96,1720,5],[188,1548,2],[132,1396,6],[210,1244,1],
  [148,1088,0],[96,940,5],[174,812,2],[118,668,1],[206,524,6],[154,392,0],
  [1188,2012,1],[1094,1860,0],[1210,1704,5],[1126,1540,2],[1198,1388,6],[1088,1228,1],
  [1204,1072,0],[1136,910,5],[1218,754,2],[1102,598,1],[1186,448,6],[1090,332,3],
  [318,1944,5],[404,1768,2],[286,1610,0],[372,1452,6],[338,1136,5],
  [292,980,2],[368,836,0],[248,692,6],[354,548,1],[276,410,5],
  [980,1960,2],[904,1796,6],[1018,1644,0],[936,1488,5],[888,1180,2],
  [972,1020,6],[910,868,0],[996,712,5],[868,556,1],[948,418,3],
  [428,1888,6],[508,1712,0],[438,1564,5],[492,1410,2],[456,1256,6],
  [820,1884,5],[786,1708,1],[844,1544,0],[808,1380,6],[832,1216,2],
  [548,980,5],[760,960,6],[430,860,1],[790,860,0],
  [390,560,3],[860,500,4],[520,430,4],[790,390,3],[430,340,4],[900,318,4],
  [160,1880,2],[250,1688,6],[140,1480,1],[170,1160,6],[250,1004,2],
  [150,860,1],[230,700,0],[180,540,6],[250,400,3],
  [1160,1920,6],[1040,1760,2],[1170,1600,1],[1050,1440,0],[1164,1280,6],
  [1178,960,1],[1056,800,0],[1160,640,6],[1044,500,3],[980,360,4],[360,300,4],
  [300,1860,5],[340,1540,5],[318,1248,5],[280,900,5],[330,620,5],
  [1020,1880,5],[980,1560,5],[1010,1260,5],[960,940,5],[1000,680,5]
 ];
 for(const [x,y,kind] of plantings){
  // Keep the walking trails open. Understory on the path hid the party.
  if(onTrail[(floor(y)*W+floor(x))*4+3])continue;
  if(open(x,y)&&kind<5)continue;
  const tile=kind===4?trees[4]:kind===5?trees[5]:kind===3?trees[3]:trees[kind%3];
  const foot=kind===4?198:kind===5?118:kind===3?214:190;
  shadow(x,y,kind===5?28:kind===4?36:52);
  put(tile,x,y,foot,kind===5?[8,5]:kind===4?[8,6]:[12,7]);
 }
 // The south ketapang sits west of the van. At 496,2065 its crown covered the
 // inspect approach and hid the landmark the party had walked up to read.
 for(const [x,y] of [[392,2096],[850,1792],[396,1328],[895,1110],[803,617],[476,362],[868,350]]){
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
 function paw(x,y){
  box(x,y,3,2,'#3a3428aa');box(x-2,y-2,2,2,'#3a342888');box(x+3,y-2,2,2,'#3a342888');
  box(x,y-3,2,2,'#3a342888');
 }
 for(const [x,y,, ,kind,w,h] of sites){
  shadow(x,y,w);
  const tile=surface(kind==='lookout'?320:276,kind==='lookout'?220:194,()=>{
   c.translate(kind==='lookout'?160:138,kind==='lookout'?176:154);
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
    oval(8,4,18,4,'#1a3330aa');
   }else if(kind==='lookout'){
    // Weathered terrace: irregular slabs, broken parapet, moss and a rail.
    oval(0,6,118,16,'#1a3330aa');
    for(let i=0;i<18;i++){
     const sx=-108+i*12+r(5),sy=-6-r(4);
     box(sx,sy,11+r(8),7+r(3),ink);
     box(sx+1,sy+1,10+r(6),5+r(2),pick(['#8a8464','#7a7658','#96906c','#6e6c52']));
     box(sx+1,sy+1,8,1,'#d2c48c');
     if(r(3)===0)box(sx+3,sy+3,5,1,'#3f5a38');
    }
    for(let i=0;i<11;i++){
     const sx=-100+i*18+r(6),sy=-22-r(8);
     box(sx,sy,14+r(7),8,ink);
     box(sx+1,sy+1,12+r(5),6,pick(['#847e60','#757258']));
     box(sx+2,sy+1,8,1,'#c8ba84');
    }
    concrete(-112,-58,46,22);concrete(-58,-62,38,26);concrete(-12,-56,28,20);
    concrete(24,-61,42,25);concrete(74,-57,40,21);
    box(-108,-60,38,3,'#c9b991');box(28,-63,34,3,'#c9b991');
    for(const px of [-96,-48,0,48,96]){
     box(px-2,-84,5,28,ink);box(px-1,-84,3,26,'#5c5a46');box(px-1,-84,1,24,'#b8a878');
    }
    box(-108,-86,216,4,ink);box(-106,-85,212,2,'#d0be86');
    box(-20,-50,40,10,'#243f34');
    sign(0,-16,'SERAPONG');
    concrete(-86,-24,30,9);concrete(58,-22,28,8);
    box(-78,-20,22,3,'#8d5538');box(64,-18,20,3,'#8d5538');
    bush(-108,-36,18);bush(110,-32,16);fern(-118,-4,24);fern(116,-2,22);
    creeper(-78,-58,26);creeper(82,-56,22);creeper(-20,-54,14);
    for(let i=0;i<10;i++)box(-70+r(140),-18+r(16),3,2,pick(['#4c8339','#8aaa3c','#2d5a30']));
   }else if(kind==='shelter'){
    for(const i of [-56,0,56])concrete(i-4,-68,9,68);
    for(let i=0;i<3;i++)box(-48,-26+i*5,91,4,'#8d5538');
    for(const i of [-36,32])box(i,-14,4,14,ink);
    box(-50,-17,97,5,ink);box(-49,-17,95,2,'#dc9652');
    box(12,-59,36,32,ink);box(15,-56,30,26,'#e5c683');
    line(20,-52,30,-41,rust,2);line(30,-41,39,-51,rust,2);
    for(let i=0;i<8;i++)box(18,-39+i,4+r(15),1,'#8a724c');
    oval(28,-34,7,4,'#6a5438');oval(30,-36,4,3,'#c4b07a');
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
     for(let i=0;i<8;i++)box(-20+i*6,-8,2,6,'#1a3a38');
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
      oval(-40,6,22,5,'#2a5558aa');oval(48,8,16,4,'#2a555888');
     }else{
      for(let j=0;j<5;j++)concrete(-50-j*5,-14+j*7,100+j*10,9);
      for(let i=0;i<11;i++)paw(-36+i*8,10+(i%3)*3);
     }
    }
    concrete(-w-4,-ht-8,w*2+8,13);
    for(let i=0;i<14;i++)bush(r(w*2)-w,-ht-8,8+r(13));
    for(let i=0;i<15;i++)creeper(r(w*2)-w,-ht,10+r(39));
    fern(-w+8,5,32);fern(w-7,2,37);
   }
   if(kind==='shelter'){bush(36,-79,19);creeper(27,-75,30);fern(63,2,26)}
  });
  put(tile,x,y,kind==='lookout'?176:154,kind==='lookout'?[58,16]:[w,h]);
 }
 for(const [x,y,label] of [[550,1640,'< BUNKER'],[803,1317,'PUMP >'],[531,980,'< STEPS'],[730,804,'PORT ^'],[748,1968,'PORT ^']]){
  shadow(x,y,13);put(surface(80,44,()=>sign(40,41,label)),x,y,41,[4,4]);
 }
 // Hand-placed tropical litter, roots and wet stone, kept off combat ground.
 for(let i=0;i<640;i++){
  const y=320+r(H-380),side=r(2)?1:-1;
  const x=roadX(y)+side*(62+r(36));
  if(inClearing(x,y,8)||sites.some(([u,v])=>Math.hypot(u-x,v-y)<70))continue;
  if(r(3)===0){
   box(x,y,5+r(4),2,'#3a2a22');box(x+2,y-1,3,1,'#6a4a32');
  }else if(r(3)===1){
   box(x,y,3,2,pick(['#c46a2a','#d8a84a','#8a9a3c']));box(x+3,y+1,2,1,'#5c3a2c');
  }else{
   box(x,y,2,4,'#2a4a30');box(x-1,y+3,4,1,'#1a3328');
  }
 }
 for(const [x,y] of [[1018,1088],[1068,1104],[1032,1136],[990,1018]]){
  oval(x,y,10+r(6),3,'#2a555888');oval(x+2,y,6,2,'#68c8b766');
 }
 for(const [x,y] of [[700,1760],[640,1488],[590,980],[700,520]]){
  box(x,y,18,2,'#3a3428aa');box(x+4,y-2,8,2,'#5c5340');
 }
 // Landmark dressing kept beside the inspect tiles, never on combat ground.
 for(const [x,y,w,h,k] of [
  [548,1936,14,3,'#8a4a2a'],[582,1948,9,2,'#c46a2a'],[612,1928,11,2,'#6a3a22'],
  [708,1648,7,2,'#c4b07a'],[724,1656,5,2,'#8a724c'],[752,1642,6,2,'#6a5438'],
  [214,1188,16,3,'#2d5a38'],[228,1196,12,2,'#4c8339'],[268,1174,10,2,'#1a3a38'],
  [1008,1004,18,3,'#8d472e'],[1036,1012,10,2,'#ca6c35'],[1112,996,14,3,'#72553d'],
  [430,690,8,2,'#c4a462'],[468,702,6,2,'#8d7546'],[512,688,7,2,'#6e5e38'],
  [640,348,10,2,'#c9b684'],[688,352,8,2,'#8a8770']
 ]){
  if(inClearing(x,y,4))continue;
  box(x,y,w,h,k);
 }
 // Readable landmark props: crates by the van, a wet bench at the shelter,
 // sandbags at the bunker, spare pipe at the pump, and a rail crate at the lookout.
 for(const [x,y,draw] of [
  [612,1968,()=>{box(0,0,16,10,'#132e2c');box(1,1,14,8,'#8a4a2a');box(1,1,14,2,'#c46a2a');box(6,3,3,5,'#6a3a22')}],
  [768,1668,()=>{box(0,6,22,4,'#132e2c');box(1,7,20,2,'#8d5538');box(2,2,3,6,'#563831');box(17,2,3,6,'#563831');box(0,0,22,3,'#dc9652')}],
  [198,1218,()=>{for(let i=0;i<3;i++){box(i*9,i%2,10,6,'#132e2c');box(i*9+1,i%2+1,8,4,'#8a8464');box(i*9+2,i%2+1,6,1,'#c9b991')}}],
  [1148,1018,()=>{box(0,4,28,6,'#132e2c');box(1,5,26,4,'#8d472e');box(1,5,26,1,'#efb365');box(12,0,5,12,'#72553d')}],
  [612,368,()=>{box(0,4,14,8,'#132e2c');box(1,5,12,6,'#5c5a46');box(1,5,12,1,'#d0be86');box(5,0,4,6,'#3a5554')}]
 ]){
  if(inClearing(x,y,8)||sites.some(([u,v])=>Math.hypot(u-x,v-y)<36))continue;
  c.save();c.translate(x,y);draw();c.restore();
 }
 for(const [x,y] of [[556,1954],[598,1962],[720,1668],[236,1208],[1090,1028],[486,714],[652,360]]){
  if(inClearing(x,y,6))continue;
  oval(x,y,7,2,'#2a555866');oval(x+1,y,4,1,'#68c8b755');
 }
 for(let i=0;i<48;i++){
  const y=340+r(H-400),x=roadX(y)+(r(2)?1:-1)*(54+r(18));
  if(inClearing(x,y,10)||sites.some(([u,v])=>Math.hypot(u-x,v-y)<64))continue;
  box(x,y,2,7,'#2a4a30');box(x-2,y+2,6,1,'#4c8339');box(x+1,y-1,2,2,'#99bd3b');
 }
 // Heliconia, ginger and drainage lips sit on the verge. The road centre
 // stays open so the party and the telegraph shapes stay readable.
 for(let i=0;i<70;i++){
  const y=360+r(H-460),side=r(2)?1:-1;
  const x=roadX(y)+side*(70+r(24));
  if(inClearing(x,y,10)||sites.some(([u,v])=>Math.hypot(u-x,v-y)<58))continue;
  if(posts.some(([u,v])=>Math.hypot(u-x,v-y)<46))continue;
  const tall=10+r(10);
  box(x,y-tall,2,tall,'#1a3a28');
  box(x-3,y-tall+2,7,3,pick(['#d4542a','#e8a034','#c43a28']));
  box(x-1,y-tall,4,2,'#f0d070');
  box(x-4,y-4,8,2,'#2d6a34');
  box(x+2,y-7,5,2,'#4c8339');
 }
 for(const [x,y] of [[612,1710],[688,1396],[574,1088],[704,760],[590,470]]){
  if(inClearing(x,y,6))continue;
  box(x,y,16,5,'#1a2422');
  box(x+1,y+1,14,3,'#4a5248');
  for(let i=0;i<4;i++)box(x+2+i*3,y+1,1,3,'#2a3330');
  box(x+2,y+1,12,1,'#8a8770');
 }
 // Fallen ketapang leaves, exposed roots and moss lips along the verge.
 // Kept off the road centre so the party stays readable.
 for(let i=0;i<220;i++){
  const y=340+r(H-400),side=r(2)?1:-1;
  const x=roadX(y)+side*(48+r(22));
  if(inClearing(x,y,6)||sites.some(([u,v])=>Math.hypot(u-x,v-y)<52))continue;
  if(r(3)===0){
   box(x,y,4,2,'#c4a050');box(x+2,y+1,3,1,'#8a6a30');box(x-1,y+2,3,1,'#3a2a18');
  }else if(r(3)===1){
   line(x,y,x+side*(8+r(10)),y+4+r(6),bark,2);
   box(x+side*3,y+2,2,1,'#a17449');
  }else{
   box(x,y,5,2,'#2d5a38');box(x+1,y-1,3,1,'#4c8339');
  }
 }
 for(const [x,y] of [[598,1868],[640,1744],[688,1588],[612,1422],[690,1288],[574,1120],[648,860],[612,540]]){
  if(inClearing(x,y,8))continue;
  box(x,y,10,2,'#3a342866');box(x+2,y-1,6,1,'#5c5340');
 }
 // Sparse verge shrubs so the road edge stays readable.
 for(let i=0;i<90;i++){
  const y=300+r(H-320),x=roadX(y)+(r(2)?1:-1)*(80+r(28));
  if(onTrail[(y*W+floor(x))*4+3]||sites.some(([u,v])=>Math.hypot(u-x,v-y)<96)||inClearing(x,y))continue;
  c.drawImage(pick(shrubs),round(x)-46,y-49);
 }
 // Foreground canopy lips that occlude the path without blocking it.
 // The lip at 600,1880 sat on the van inspect tile and buried the landmark.
 for(const [x,y] of [[560,1788],[748,1510],[538,1210],[772,1004],[560,724],[742,492],[688,1864]]){
  const tile=surface(200,110,()=>{
   for(let j=0;j<22;j++)bush(18+r(164),34+r(40),16+r(14),palettes[j%3]);
   for(let j=0;j<7;j++)creeper(24+j*24,18,32+r(24));
   fern(40,96,18);fern(150,98,16);
  });
  put(tile,x,y,48,null);
 }
 items.sort((a,b)=>a.y-b.y);
 return {base,items,blocks};

 function paintHarbour(){
  const sky=['#6eb8c4','#7ec4c8','#92d0c8','#a8dcc8','#c0e4c4','#d6e8bc','#eadfb0','#f6e6b4'];
  for(let i=0;i<8;i++){
   box(0,i*12,W,12,sky[i]);
   if(i)for(let y=-2;y<=2;y++)for(let x=0;x<W;x+=3){
    if((x*37+y*73+W)%11<5-y)box(x,i*12+y,3,1,sky[i-1]);
   }
  }
  for(const [cx,cy,rw] of [[180,42,70],[520,28,90],[860,48,76],[1140,34,64]]){
   for(let i=0;i<22;i++){
    const a=r(rw*2)-rw,h=3+r(8);
    oval(cx+a,cy-h,10+r(16),h,'#fff6cf');
    oval(cx+a-3,cy-h+2,8+r(12),h,'#dceede');
   }
  }
  function tower(x,y,w,col,lit,glass){
   box(x,y,w,172-y,col);box(x+w-5,y,5,172-y,lit);box(x,y,w,1,lit);
   for(let j=y+4;j<168;j+=5)for(let i=x+2;i<x+w-5;i+=4){
    box(i,j,2,3,r(5)?glass:lit);
   }
   if(r(2))box(x+3,y-4,6,4,col);
  }
  // Far haze blocks, then a nearer working harbour.
  for(let i=0;i<28;i++)tower(30+i*46+r(10),108+r(18),16+r(10),'#9ec8bc','#d0e4cc','#86b4ae');
  for(let i=0;i<22;i++)tower(48+i*56+r(12),92+r(16),18+r(12),'#6aa49c','#b4d0b4','#548e8c');
  for(let i=0;i<14;i++)tower(70+i*86+r(8),78+r(14),22+r(10),'#4f8e88','#8eb8a4','#3f7878');
  for(let i=0;i<3;i++){
   const x=1004+i*30,y=70-i*5;
   tower(x,y,18,'#4a8680','#8eb49a','#3c7474');
  }
  for(let i=0;i<110;i++){
   const y=round(78-.06*i),h=Math.min(8,1+i,110-i);
   box(980+i,y,1,h,'#3f6e6a');box(980+i,y,1,2,'#c2d399');
  }
  for(let layer=0;layer<3;layer++)for(let x=0;x<W;x+=9+r(11)){
   const y=150+layer*7+r(6);
   oval(x,y,12+r(16),5+r(5),['#5a9a80','#3f7e70','#2d6458'][layer]);
  }
  box(0,172,W,56,'#3a908c');
  for(let i=0;i<2800;i++)box(r(W),172+r(54),1+r(14),1,pick(['#a2d7b3','#d6eab5','#377e80','#529085','#68c8b7']));
  // A single wake curling past the cranes.
  for(let i=0;i<48;i++){
   const x=620+i*6,y=196+round(sin(i*.28)*3);
   box(x,y,5,1,'#e8f6d8');if(i%3===0)box(x+1,y-1,3,1,'#fff8d0');
  }
  for(let i=0;i<16;i++){
   const x=70+i*78,y=128+r(18);
   line(x,172,x+5,y,'#3a5554',3);line(x+18,172,x+5,y,'#3a5554',2);
   line(x-8,y+2,x+42,y-16,'#6a5951',3);line(x-7,y+1,x+42,y-17,'#e0ad72');
   line(x+36,y-13,x+36,y+10,'#505951');
  }
  for(let j=0;j<3;j++)for(let x=0;x<W;x+=9)oval(x,228+j*10,16,5+r(9),['#3c7860','#245846',ink][j]);
  for(let x=0;x<W;x+=32){box(x,242,31,16,'#525748');box(x,241,31,4,'#c9b684');box(x,245,2,13,'#282f2d')}
 }
}
