/* Original pixel landscape. Plant references, NParks Flora & Fauna Web:
 * Ficus microcarpa (2912), Peltophorum pterocarpum (3056) and
 * biodiversitysg.nparks.gov.sg/our-biodiversity/ferns/bird-s-nest-fern/
 */
(()=>{
let image;
window.estate=()=>{
 if(image)return image;
 const c=document.createElement('canvas');c.width=c.height=500;
 const g=c.getContext('2d');
 const bitmap=g.createImageData(500,500),rgba=new Uint32Array(bitmap.data.buffer);
 const colors=new Map();
 let mirror=false,seed=10331;
 const rand=n=>Math.floor((seed=seed*16807%2147483647)/2147483647*n);
 const pick=a=>a[rand(a.length)];
 function box(x,y,w,h,col){
   let color=colors.get(col);
   if(!color){
     const v=parseInt(col.slice(1),16);
     color=(0xff000000|((v&255)<<16)|(v&65280)|(v>>16))>>>0;
     colors.set(col,color)
   }
   x=Math.round(x);y=Math.round(y);w=Math.round(w);h=Math.round(h);
   if(mirror)x=500-x-w;
   const endX=Math.min(500,x+w),endY=Math.min(500,y+h);
   const startX=Math.max(0,x);
   for(let j=Math.max(0,y);j<endY;j++){
     const row=j*500;
     for(let i=startX;i<endX;i++)rgba[row+i]=color
   }
 }
 function oval(x,y,w,h,col){
   for(let j=-h;j<=h;j++){
     const r=Math.round(w*Math.sqrt(1-j*j/(h*h)));
     box(x-r,y+j,2*r+1,1,col)
   }
 }
 function line(x,y,X,Y,col,w=1){
   const steps=Math.ceil(Math.max(1,Math.abs(X-x),Math.abs(Y-y)));
   for(let k=0;k<=steps;k++)box(x+(X-x)*k/steps-w/2,y+(Y-y)*k/steps-w/2,w,w,col)
 }
 const deep=['#0c322e','#134536','#1a5740','#307146','#619544','#a3b644'];
 const mid=['#234d40','#27624a','#3f7951','#618e4b','#92ac4c','#bec955'];
 const far=['#487d70','#578f74','#669c79','#83aa75','#a2b878','#c4c97b'];
 function leaves(x,y,r,p=mid,sun=1){
   const h=Math.ceil(r*.57);
   for(let j=0;j<9;j++){
     const a=j*.7;
     oval(x+Math.cos(a)*r*.68,y+Math.sin(a)*h*.56,Math.ceil(r*.46),Math.ceil(h*.62),p[0])
   }
   for(let i=0;i<r*9;i++){
     const a=rand(628)/100,d=rand(105)/100;
     const X=Math.cos(a)*d,Y=Math.sin(a)*d;
     const shade=Math.max(0,Math.min(5,Math.floor(1.15-Y*2+sun*(1-X)*.7+rand(3)*.45)));
     box(x+X*r-1,y+Y*h,1+rand(4),1+rand(3),p[shade])
   }
 }
 // Broken clouds against pale morning sky
 for(let i=0;i<14;i++)box(0,i*13,500,13,['#83bec6','#97c9c8','#abd4c9','#bddcc9','#d1e3c7','#e3e8c5','#f3e7bb','#ffe8b5'][Math.min(7,i)]);
 for(const [cx,y] of [[130,53],[302,33],[363,56],[217,85],[172,17]]){
   for(let i=0;i<24;i++){
     const x=cx+rand(104)-52,h=Math.round(2+rand(9)*(1-Math.abs(x-cx)/57));
     oval(x,y-h,8+rand(19),h,'#fff0c8')
   }
   for(let i=0;i<11;i++)box(cx+rand(96)-48,y+rand(6),4+rand(20),1,'#ffedc2')
 }
 // The older blocks in the distance, softened by haze
 for(let i=0;i<19;i++){
   let x=rand(490),y=63+rand(63),w=22+rand(22);
   if(i===16){x=173;y=75}
   if(i===17){x=233;y=86}
   if(i===18){x=273;y=103}
   box(x,y,w,160-y,'#80a79a');box(x,y,w*.28,160-y,'#a1bba4');
   box(x+4,y-4,w-11,5,'#9ab5a3');
   for(let j=y+3;j<153;j+=6){
     box(x,j-2,w,1,'#b7c6a2');
     for(let k=x+3;k<x+w-2;k+=5)box(k,j,2,3,pick(['#628e88','#92b7a6']))
   }
   for(let k=0;k<4;k++)leaves(x+rand(w),y,3+rand(4),far);
 }
 // Warm atmospheric perspective across the far skyline
 for(let i=0;i<500*155;i++){
   const z=rgba[i];
   rgba[i]=0xff000000|((3*(z&255)+199)>>2)|(((3*((z>>8)&255)+211)>>2)<<8)|(((3*((z>>16)&255)+176)>>2)<<16)
 }
 for(let i=0;i<70;i++)leaves(rand(500),125+rand(31),8+rand(19),far);
 function block(x,y,d,n){
   // Long common corridors receding towards the green
   function strip(a,b,w,h,col){
     for(let i=a;i<a+w;i++){
       const scale=1+i*.002;
       box(x+d*i,y-i*.18+b*scale,1,h*scale+.5,col)
     }
   }
   strip(-16,0,16,105,'#85a18a');strip(-17,-2,17,2,'#e0d6a7');
   strip(-14,0,3,105,'#b9bf93');
   for(let j=0;j<7;j++){
     strip(-9,3+12*j,7,6,'#4a7670');
     strip(-9,7+12*j,7,1,'#a9bb9c')
   }
   for(let k=0;k<n;k++){
     const X=k*32;
     strip(X,0,32,110,'#759282');
     for(let j=0;j<7;j++){
       const Y=j*12;
       strip(X,Y,32,1,'#f5e6ad');strip(X,Y+1,32,2,'#80a390');
       strip(X,Y+3,32,7,'#2e5c56');
       for(let i=0;i<4;i++){
         strip(X+i*7+1,Y+4,5,4,pick(['#60877a','#3e6f66','#5a7e70','#224d49']));
         strip(X+i*7+1,Y+4,1,4,'#264944')
       }
       strip(X,Y+8,32,1,'#e1dbb3');strip(X,Y+9,32,3,'#bbbd94');
       if(!rand(3))strip(X+rand(23),Y+8,5,4,'#759178')
     }
     strip(X,0,4,102,'#e2daa8');strip(X+4,0,2,102,'#6c9181');
     strip(X,-2,32,2,'#e6dfaf');
     if(k%3===0){strip(X,-8,18,7,'#acb992');strip(X,-8,18,1,'#f0e3af')}
   }
   for(let j=0;j<50;j++){
     const t=rand(n*32),u=x+d*t,v=y-t*.18-(t%96<18?7:0);
     leaves(u,v,3+rand(5),mid);
     if(rand(2)){
       const h=4+rand(42);
       line(u,v,u,v+h,'#375f38');
       for(let k=0;k<h;k+=2)if(rand(4))box(u+rand(4)-2,v+k,2,2,pick(mid))
     }
   }
 }
 block(147,106,-1,5);block(312,78,1,7);
 // Yellow flame trees, wide feathery crowns with terminal yellow sprays.
 function flame(x,y,s,p,bloom){
   const wood=p===far?'#447569':'#315541';
   line(x,y,x+1,y-s*.48,wood,Math.ceil(s*.075));
   for(let j=-4;j<=4;j++){
     const u=x+j*s*.125,v=y-s+s*.012*j*j+rand(5);
     line(x,y-s*.34,u+(.5*(x-u)),v+9,wood,2);
     line(u+(.5*(x-u)),v+9,u,v,wood,1);
     leaves(u,v,Math.round(s*.21),p);
     if(bloom)for(let k=0;k<16;k++)box(u+rand(14)-7,v-rand(6)-2,2,2,pick(['#f49130','#f7b43c','#ffe26b']))
   }
 }
 for(const [x,y,s] of [[206,159,53],[273,161,39],[174,170,36],[340,169,39]])flame(x,y,s,far,false);
 for(const x of [58,93,265,388,454])flame(x,168,34+rand(36),mid,x!==388);
 box(0,154,500,18,mid[1]);
 for(let j=0;j<100;j++)leaves(rand(500),160+rand(11),4+rand(11),mid);
 for(const [x,y] of [[234,49],[249,44],[253,55],[264,42]]){
   line(x-3,y-2,x,y,'#416d65');line(x,y,x+3,y-3,'#416d65')
 }
 // Sunlit turf. Bands of colour break into progressively larger tufts.
 const grass=['#487443','#608948','#7c9a4e','#91aa56','#a3b559','#b2be62','#c4c964'];
 box(0,170,500,330,grass[4]);
 for(let i=0;i<1750;i++){
   const x=rand(500),y=169+rand(332),w=7+rand(22),h=1+rand(5);
   const l=3+rand(3)-(y<177||y>444?2:0);
   oval(x,y,w,h,grass[l]);
   for(let j=0;j<16;j++)box(x+rand(w*2)-w,y+rand(h*2)-h,1+rand(6),1,grass[l-1+rand(3)])
 }
 for(let i=0;i<9100;i++){
   const x=rand(500),y=170+rand(330),length=1+rand(4);
   const color=grass[3+rand(3)];
   box(x,y,length,1,color);
   if(!rand(3))box(x+2,y-1,1,1,color)
 }
 // Long broken banks of shade near the canopy, clear of the centre.
 const turfSeed=seed;
 for(let i=0;i<500;i++){
   const d=rand(95),x=rand(2)?d:500-d,y=171+rand(Math.max(2,33-d*.36));
   box(x,y,4+rand(19),1+rand(2),grass[1+rand(3)])
 }
 for(let i=0;i<500;i++){
   const x=rand(500),y=168+rand(7);
   box(x,y,1+rand(6),1,grass[rand(5)])
 }
 seed=turfSeed;
 function tuft(x,y,h,bloom){
   oval(x,y,h+3,1,grass[1]);
   for(let i=-4;i<=4;i++){
     const X=x+i*h*.33,Y=y-1-rand(h);
     line(x+i,y,X,Y,grass[1+rand(3)]);
     box(X,Y,1,1,grass[5+rand(2)]);
     if(bloom&&i%3===0){
       box(X-1,Y-1,3,1,'#ffdb63');box(X,Y-2,1,3,'#fff19b')
     }
   }
 }
 for(let i=0;i<360;i++){
   const x=rand(500),y=171+rand(320);
   if(x>90&&x<410&&rand(6))continue;
   tuft(x,y,Math.ceil((y-170)*.016+rand(3)+1),!rand(6))
 }
 for(const [x,y,s] of [[100,197,10],[463,234,14],[31,367,16],[447,391,21],[309,431,25]]){
   for(let j=0;j<6;j++){
     const u=x+(j%3)*s-(j>2?6:0),v=y+(j>2?Math.round(s/3):0);
     if(rand(4)){
       const h=Math.ceil(s*.3);
       box(u,v,s,h,'#597148');box(u+1,v,s-2,h-2,'#a0a47a');
       box(u+2,v,s-5,1,'#cac18b');
       for(let k=0;k<9;k++)box(u+rand(s),v+rand(h),3,1,pick(['#89925c','#b4b07b']));
       if(rand(2))tuft(u+rand(s),v+h,4,false)
     }
   }
 }
 // Epiphytic bird's nest ferns. Broad simple fronds with dark midribs.
 function fern(x,y,s,p){
   for(let i=0;i<15;i++){
     const side=i%2?1:-1;
     const length=s*(.17+Math.floor(i/2)*.14);
     const rise=s*(.82+rand(4)*.09);
     const droop=s*(.5+i*.066);
     const light=i<8?1:0;
     // Draw each half of a frond around its arched midrib.
     for(let k=0;k<=72;k++){
       const t=k/72,du=side*length,dv=-2*rise+droop*2*t;
       const u=x+du*t,v=y-2*rise*t+droop*t*t;
       const w=(.4+s*.095*Math.sin(t*Math.PI))*(1+.08*Math.sin(k*.5));
       const norm=Math.hypot(du,dv),nx=-dv/norm*side,ny=du/norm*side;
       line(u-nx*w,v-ny*w,u+nx*w,v+ny*w,p[0]);
       line(u-nx*w,v-ny*w,u,v,p[light+3]);
       line(u,v,u+nx*w,v+ny*w,p[light+1]);
       box(u,v,1,1,p[0]);
       if(k%8<6)box(u-nx*w,v-ny*w,1,1,p[light+4])
     }
   }
 }
 // Ficus microcarpa, framing branches with aerial roots and buttresses
 function fig(right){
   mirror=right;
   const bark=['#202f28','#35412c','#535636','#79673a','#a48a4a'];
   function limb(points,width){
     for(let i=1;i<points.length;i++){
       const [a,b]=points[i-1],[x,y]=points[i],w=Math.ceil(width*(1-(i-1)/points.length));
       line(a,b,x,y,bark[0],w+2);line(a,b,x,y,bark[1],w);
       line(a+w*.23,b-w*.19,x+w*.23,y-w*.19,bark[2],Math.ceil(w*.41));
       for(let j=0;j<w;j++){
         const t=rand(70)/100,dt=t+.08+rand(20)/100,off=rand(w)-w*.42;
         line(a+(x-a)*t+off,b+(y-b)*t-off*.55,a+(x-a)*dt+off,b+(y-b)*dt-off*.55,pick(bark))
       }
     }
   }
   const q=right?-27:8;
   for(let i=0;i<23;i++)leaves(rand(157)+q,rand(39)-9,11+rand(21),deep);
   for(let j=0;j<18;j++){
     const x=rand(125)+12,y=x>100?20:40,h=10+rand(x<65?105:55);
     line(x,y,x,y+h,bark[1],rand(4)===0?2:1);
     if(rand(2))line(x+3,y,x+3,y+h-9,bark[2]);
     for(let k=0;k<5;k++)box(x+rand(4)-2,y+rand(h),2,3,pick(deep))
   }
   limb([[-4,166],[2,115],[14,83],[40,55],[54,21],[87,-14]],24);
   limb([[9,106],[32,75],[66,63],[96,43],[154,30],[197+q,-3]],14);
   limb([[42,58],[35,20],[6,-6]],10);
   limb([[80,54],[119,21],[137,-9]],7);
   limb([[136,35],[168,33],[207+q,26]],5);
   for(let i=0;i<7;i++){
     const x=rand(57)+10;
     limb([[3,106+rand(39)],[x*.25,154],[x*.62,160+rand(6)],[x,166+rand(5)]],5+rand(5))
   }
   for(const [x,y,r] of [[3,54,19],[26,24,17],[92,8,26],[131,14,20],[164,28,17],[195,23,14],[201,0,23],[158,2,22],[75,42,13]]){
     for(let j=0;j<7;j++)leaves(x+rand(33)-16+(x>130?q:0),y+rand(19)-11,r-7+rand(9),deep,1.7)
   }
   const edgeSeed=seed;
   for(let i=0;i<80;i++){
     const x=rand(169)+2,y=rand(37)+2;
     if(rgba[y*500+x]!==colors.get(deep[0]))continue;
     const d=x>100?1:-1;
     line(x,y,x+d*7,y+7,bark[0]);
     for(let j=0;j<8;j++){
       const sx=x+d*(j+(j%2?3:-1)),sy=y+j+rand(3);
       box(sx,sy,3,2,deep[1+rand(3)]);box(sx+1,sy,2,1,deep[3+rand(3)])
     }
   }
   seed=edgeSeed;
   for(let i=0;i<20;i++)leaves(rand(74),158+rand(9),3+rand(10),deep);
   fern(21,91,14,deep);fern(12,171,23,deep);fern(66,171,16,mid);
   mirror=false
 }
 fig(false);fig(true);
 for(let x=-6;x<528;x+=12)leaves(x,485+rand(10),14+rand(22),deep);
 for(let x=0;x<530;x+=24+rand(31))fern(x,489+rand(18),24+rand(22),deep);
 g.putImageData(bitmap,0,0);
 image=c;
 return c
};
})();
