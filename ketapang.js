// Terminalia catappa. A deterministic 3D branching model rendered into a
// pixel buffer. Units are relative to the full-grown tree's crown radius.
(()=>{
'use strict';
const tau=2*Math.PI,{cos,sin,floor,min,max}=Math;
function random(seed){
 return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
}
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale=(a,t)=>[a[0]*t,a[1]*t,a[2]*t];
const polar=(r,a,y)=>[r*cos(a),y,r*sin(a)];
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const unit=v=>scale(v,1/(Math.hypot(...v)||1));
const bark=[0x231e2a,0x352832,0x453636,0x58443c,0x765646,0x90705a,0xad9067,0xd6ad74,0xffdb90];
const green=[0x0c2330,0x123333,0x164336,0x21573b,0x366e3c,0x548b3b,0x82a53e,0xb5c954,0xe1de77];
const red=[0x362233,0x512633,0x742e32,0x9c3d31,0xb9532c,0xd76932,0xec8737,0xffb64e,0xffda76];
function render(ctx,x,y,s,sky=false,angle=0){
 const W=ctx.canvas.width,H=ctx.canvas.height;
 const pixels=ctx.getImageData(0,0,W,H),rgba=pixels.data;
 const depth=new Float32Array(W*H).fill(-Infinity);
 const rand=random(sky?571:1957),jitter=v=>(rand()-.5)*v;
 const pitch=sky?.085:.125;
 const project=([a,b,c])=>{
   const u=a*cos(angle)-c*sin(angle),z=c*cos(angle)+a*sin(angle);
   return [x+u*s,y+(z*pitch-b)*s,z+b*pitch]
 };
 function triangle(A,B,C,palette,tone){
   const [x0,y0,z0]=project(A),[x1,y1,z1]=project(B),[x2,y2,z2]=project(C);
   const dx=x1-x0,dy=y1-y0,ex=x2-x0,ey=y2-y0,det=dx*ey-dy*ex;
   if(Math.abs(det)<.00001)return;
   const tint=palette[max(0,min(8,floor(tone)))];
   const xmax=min(W-1,max(x0,x1,x2)),ymax=min(H-1,max(y0,y1,y2));
   for(let j=max(0,Math.ceil(min(y0,y1,y2)));j<=ymax;j++){
     for(let i=max(0,Math.ceil(min(x0,x1,x2)));i<=xmax;i++){
       const u=((i-x0)*ey-(j-y0)*ex)/det,v=(dx*(j-y0)-dy*(i-x0))/det;
       if(u<0||v<0||u+v>1)continue;
       const z=z0+(z1-z0)*u+(z2-z0)*v,k=j*W+i;
       if(z<depth[k])continue;
       depth[k]=z;rgba[4*k]=tint>>16;rgba[4*k+1]=(tint>>8)&255;rgba[4*k+2]=tint&255;rgba[4*k+3]=255
     }
   }
 }
 // Connect fluted cross sections with tapered, faceted wood.
 function branch(points,radii,n=7){
   let prev,side;
   for(let i=0;i<points.length;i++){
     const a=points[i],tangent=unit(add(points[min(i+1,points.length-1)],scale(points[max(0,i-1)],-1)));
     const up=unit(cross(tangent,side||[.31,.12,1]));
     side=unit(cross(up,tangent));
     const ring=[];
     for(let k=0;k<n;k++){
       const theta=k*tau/n,normal=add(scale(side,cos(theta)),scale(up,sin(theta)));
       const r=radii[i]*(1+jitter(.13)+(n>9&&k%2?.09:0));
       ring.push({v:add(a,scale(normal,r)),l:3.5+normal[0]*2.4+normal[1]*2+normal[2]*.45+jitter(1.1)+(n>9&&k%2?-1:0)})
     }
     if(prev)for(let k=0;k<n;k++){
       const h=(k+1)%n;
       triangle(prev[k].v,ring[k].v,prev[h].v,bark,prev[k].l);
       triangle(prev[h].v,ring[k].v,ring[h].v,bark,ring[k].l)
     }
     prev=ring
   }
 }
 branch([[0,-1,0],[0,8,0],[-1,23,0],[0,49,0],[1,77,0],[0,108,0],[-1,139,0],[0,171,0]],[14,10,8.7,7.8,6.8,5.3,4,2],23);
 function root(p,a,len,r,gen){
   const line=[p],rs=[r];
   for(let i=1;i<=6;i++){
     a+=jitter(.61);
     const down=sky?(-.15-i*.072+jitter(.45)):(gen?-.32:-.12)*i;
     p=add(p,polar(len/6,a,sky?len/6*down:down));
     if(!sky)p[1]=max(-1,p[1]);
     line.push(p);rs.push(r*(1-i*.15));
     if(gen<3&&(i===2||i===4||i===5))root(p,a+(i%2?1:-1)*(.4+rand()*.7),len*(.35+rand()*.42),r*.42,gen+1)
   }
   branch(line,rs,6)
 }
 for(let i=0;i<15;i++){
   const a=tau*i/15+jitter(.21);
   const len=sky?52+rand()*27:29+rand()*28;
   const p=polar(14,a,sky?-3:1);
   branch([polar(5,a,15+rand()*14),polar(8,a,7),p,polar(22,a,sky?-5:0)],[2,5,5,2]);
   root(p,a,len,5,0)
 }
 // Broad, obovate leaves are narrow at the petiole and widest near
 // their rounded outer end. Cluster them on terminal shoots only.
 function spray(p,angle,light){
   for(let i=0;i<12;i++){
     const a=angle+2.4*i,span=8+rand()*5;
     const tilt=i*.108-.24+jitter(.32),width=span*(.23+rand()*.11);
     const palette=rand()<.054?red:green;
     const tone=light+tilt*2+cos(a)*1.25+jitter(2.8);
     const axis=polar(span*cos(tilt),a,span*sin(tilt));
     const side=polar(width,a+Math.PI/2,jitter(width*.65));
     const vein=add(add(p,scale(axis,.63)),[0,1.6,0]);
     const end=add(p,axis);
     for(const sign of [-1,1]){
       const rim=(t,b)=>add(add(p,scale(axis,t)),scale(side,b*sign));
       const v=rim(.61,1),w=rim(.89,.78),shade=tone+sign*.85;
       triangle(p,v,vein,palette,shade-1);
       triangle(vein,v,w,palette,shade);
       triangle(vein,w,end,palette,shade+.7)
     }
   }
 }
 // Independent whorls. Slender laterals fork out in the horizontal
 // plane, with a slight lift at the terminal shoots.
 const widths=[115,105,88,69,40];
 widths.forEach((radius,level)=>{
   const height=42+level*30.5,phase=level*2.4;
   const count=level===4?7:10;
   for(let i=0;i<count;i++){
     const a=phase+i*tau/count+jitter(.23),r=radius*(.83+.22*rand());
     const base=[0,height+jitter(3),0];
     const limb=(f,da,h)=>add(base,polar(r*f,a+da,h));
     const mid=limb(.35,jitter(.16),7),elbow=limb(.73,jitter(.13),10+jitter(4));
     branch([base,limb(.12,0,4),mid,elbow,limb(.96,0,13)],[5-level*.6,4-level*.53,3-level*.4,1.9,.6]);
     for(let j=0;j<8;j++){
       const f=.42+j*.082+jitter(.1),da=(j%2?1:-1)*(.10+rand()*.27);
       const start=j<5?mid:elbow;
       const fork=limb(f,da*.7,11+jitter(4));
       const tip=limb(f+.055,da,15+jitter(5));
       branch([start,fork,tip],[1.6,1,.27],4);
       spray(tip,a+rand()*3,3.4+level*.22+cos(a)*.72+jitter(1.65))
     }
   }
   for(let i=0;i<10;i++)spray(polar(radius*rand()*.32,i,height+16+jitter(5)),i,4.6)
 });
 ctx.putImageData(pixels,0,0)
}
window.drawKetapang=render;
// The sky is a separate layer. Cache the raster instead of rendering the
// tree's triangles at display frequency on phones.
window.ascension=()=>{
 const canvas=document.createElement('canvas');canvas.width=canvas.height=480;
 const c=canvas.getContext('2d'),rand=random(765);
 const bands=['#0b1b38','#102044','#14274c','#192f56','#203762','#2a416b','#3c4e76','#535984','#71698c','#907897','#b48290','#da8f86','#f6ab80','#ffcf91','#ffe4a8'];
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),w,h)};
 for(let j=0;j<480;j++){
   const band=min(14,floor(j/26));
   rect(0,j,480,1,bands[band]);
   for(let n=0;n<16;n++)rect(rand()*480,j,1+floor(rand()*21),1,bands[min(14,band+(j%26>15?1:0))])
 }
 for(let i=0;i<270;i++){
   const x=rand()*480,y=rand()*294;
   rect(x,y,1,1,i%3?'#8096ba':'#ffe3a4');
   if(i%17===0){rect(x-2,y,5,1,'#a89ebe');rect(x,y-3,1,7,'#dbc6ad');rect(x,y,1,1,'#fff2ca')}
 }
 for(let i=0;i<3300;i++){
   const a=i*tau/3300;
   for(const r of [165,169])rect(240+r*cos(a),181+r*sin(a),1,1,r===165?'#ffde96':'#b58967')
 }
 for(let i=0;i<32;i++){
   const a=i*tau/32;
   for(let r=170;r<174+(i%4?0:6);r++)rect(240+r*cos(a),181+r*sin(a),1,1,'#f0c17d')
 }
 for(let x=0;x<480;x++){
   const y=372+(x-240)**2/1560;
   rect(x,y,1,110,'#ffefbd');rect(x,y+3,1,110,'#a1ddd0');rect(x,y+8,1,110,'#6694ac');rect(x,y+18,1,110,'#35517a')
 }
 for(let j=0;j<4;j++){
   for(let i=0;i<480;i++){
     const x=rand()*480,y=391+j*25+rand()*22+sin(x*.032+j*3)*8,r=rand()*13+2;
     for(let h=0;h<r;h++){
       const w=Math.round(Math.sqrt(r*r-h*h)*2.2);
       rect(x-w,y-h,w*2,1,h>r*.78?['#ffedb9','#edbd97','#b49499','#575479'][j]:['#e4b8a0','#a38da0','#665d87','#283855'][j])
     }
   }
 }
 render(c,240,299,1.39,true,.24);
 return canvas
};
})();
