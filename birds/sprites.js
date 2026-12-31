// One companion, ten plumages. Coordinates are in sprite pixels, feet at 36,52.
(()=>{
'use strict';
const list=[
 ['pigeon','Pink-necked Green Pigeon','Treron vernans','A rose collar and a splash of orange.'],
 ['collared','Collared Kingfisher','Todiramphus chloris','A sea-blue crown above a snowy collar.'],
 ['white','White-throated Kingfisher','Halcyon smyrnensis','Chestnut cheeks, white bib and a coral bill.'],
 ['oriole','Black-naped Oriole','Oriolus chinensis','A dark ribbon across a golden head.'],
 ['hornbill','Oriental Pied Hornbill','Anthracoceros albirostris','An ivory casque, tipped with black.'],
 ['waterhen','White-breasted Waterhen','Amaurornis phoenicurus','Long yellow toes and a cocked tail.'],
 ['myna','Javan Myna','Acridotheres javanicus','A lemon eye under a little black quiff.'],
 ['bee','Blue-tailed Bee-eater','Merops philippinus','Two slender feathers trail a blue tail.'],
 ['flame','Common Flameback','Dinopium javanense','A crimson crest above a golden back.'],
 ['bulbul','Yellow-vented Bulbul','Pycnonotus goiavier','A white brow and a flash of yellow.']
].map(([id,name,latin,mark])=>({id,name,latin,mark}));
const cache=new Map();
function sprite(id,frame=0){
 const key=id+frame;
 if(cache.has(key))return cache.get(key);
 const canvas=document.createElement('canvas');canvas.width=76;canvas.height=56;
 const c=canvas.getContext('2d'),image=c.createImageData(76,56),buf=new Uint32Array(image.data.buffer);
 const ink=0x231b23,black=0x252436,slate=0x484958,cream=0xfff6db,white=0xf5efdf,blue=0x197caa,yellow=0xffcc32,red=0xdd4933;
 const pixel=(x,y,col)=>{if(x>=0&&x<76&&y>=0&&y<56)buf[y*76+x]=0xff000000|((col&255)<<16)|(col&65280)|(col>>16)};
 function tint(col,k){return (Math.min(255,(col>>16)*k)|0)<<16|(Math.min(255,((col>>8)&255)*k)|0)<<8|Math.min(255,(col&255)*k)|0}
 function oval(x,y,w,h,color){
   for(let j=-h;j<=h;j++)for(let i=-w;i<=w;i++){
     const r=(i/w)**2+(j/h)**2;if(r>1.03)continue;
     const light=(i*.28/w-j*.85/h)-r*.4;
     pixel(x+i,y+j,tint(color,light<-.89?.61:light<-.37?.79:light>.27?1.12:1))
   }
 }
 function line(col,x,y,a,b,w=0){
   const n=Math.max(Math.abs(a-x),Math.abs(b-y),1);
   for(let i=0;i<=n;i++){
     const X=Math.round(x+(a-x)*i/n),Y=Math.round(y+(b-y)*i/n);
     if(w)oval(X,Y,w,w,col);else pixel(X,Y,col)
   }
 }
 function poly(col,...p){
   for(let y=0;y<56;y++){
     const edges=[];
     for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
       if((p[i+1]>y)!==(p[j+1]>y))edges.push(p[i]+(y-p[i+1])*(p[j]-p[i])/(p[j+1]-p[i+1]))
     }
     edges.sort((a,b)=>a-b);
     for(let i=0;i<edges.length;i+=2)for(let x=Math.ceil(edges[i]);x<=edges[i+1];x++)pixel(x,y,col)
   }
 }
 const is=k=>id===k,king=is('collared')||is('white'),long=is('waterhen'),large=is('hornbill'),bee=is('bee'),wood=is('flame'),pigeon=is('pigeon'),myna=is('myna'),sun=is('oriole'),bulb=is('bulbul');
 const bob=frame===1?-1:0,peck=frame===3,blink=frame===2;
 const foot=long||myna?0xf4a031:pigeon||king?0xde7769:0x9f8271;
 const y=(long?26:large?29:bee?34:32)+bob;
 const x=peck?4:0;
 for(const l of [31,39]){
   const h=long?40:47;
   line(tint(foot,.6),l,y+6,l-2,h,1);line(foot,l-2,h,l+1,51,1);
   line(foot,l-3,52,l+6,52);line(foot,l+1,50,l+(long?10:5),51);
   line(tint(foot,.72),l+1,51,l+(long?8:4),53)
 }
 const tail=king?blue:bee?0x2395b8:wood?0x422b29:black;
 const tx=long?11:king?13:bee?12:wood?15:4,ty=long?14:wood?52:king?47:bee?42:46;
 poly(tail,32,y-4,tx,ty-4,tx+1,ty+3,tx+6,ty+3,34,y+8);
 line(tint(tail,1.55),tx+2,ty-3,29,y-2);
 line(tint(tail,.7),tx+3,ty+1,30,y+4);
 if(bee){line(black,18,40,1,47);line(black,20,41,3,49)}
 if(large||sun)poly(large?cream:yellow,4,42,10,39,12,47,6,49);
 if(long)poly(0x964425,11,16,25,23,26,36,16,30);
 const body=pigeon?0xb7ce62:sun?yellow:bee?0x8ac187:myna?slate:is('white')?0x944125:white;
 const back=large||myna?black:long?0x454e56:king?blue:wood?0xe89b37:bee?0x709652:pigeon?0x76963d:sun?yellow:0x88735e;
 const hx=(large?40:long?47:king?43:45)+x,hy=(large?13:king?17:wood?15:long?12:bee?23:pigeon?15:19)+bob+(peck?6:0);
 const hw=large?10:king?12:bee?9:long?8:9,hh=large?9:king?11:bee?7:long?7:9;
 oval(34,y,16,bee?9:long?11:13,body);
 oval(30,y-2,13,9,back);
 if(bulb||myna||pigeon)poly(bulb?yellow:pigeon?0x9b4830:cream,18,y+7,28,y+5,32,y+12,20,y+11);
 line(body,41,y-2,hx,hy+2,bee?6:8);
 if(large||long){line(back,35,y-4,hx-2,hy+1,7);if(long)line(white,43,y+4,hx+3,hy+1,5)}
 if(is('white'))oval(46,y-3,5,9,cream);
 if(pigeon){oval(43,y-3,8,6,0xf3933f);oval(hx-2,hy+7,9,8,0xe593ac)}
 if(bee){oval(hx-1,hy+5,8,5,0xe47232);oval(hx+2,hy+3,6,3,0xffc942)}
 if(wood)for(let i=0;i<5;i++)for(let j=0;j<3;j++){
   const a=36+j*4+(i%2),b=y-5+i*3;
   line(slate,a,b,a+1,b+1);pixel(a+2,b,slate)
 }
 if(bulb)for(let i=0;i<4;i++)line(0xcdbba3,38+i*3,y-1,37+i*3,y+3);
 // Overlapping flight feathers followed by shoulder coverts.
 const wing=wood?0xf1a029:back,tip=wood||sun||pigeon||large?black:tint(back,.66);
 const ax=wood?18:long?13:king?14:10,ay=wood?y+14:long?y-5:y+9;
 for(let i=0;i<4;i++){
   const A=ax+i*3,B=ay+i;
   poly(tip,A,B,27,y-7,37,y-2,32,y+4,A+3,B+1);
   line(large?white:sun||pigeon?yellow:tint(back,1.15),A+1,B,30,y+i-3)
 }
 oval(30,y-2,11,8,wing);
 if(sun)poly(black,13,y+7,25,y-4,34,y-1,31,y+5,24,y+8);
 if(is('white'))oval(28,y-1,7,5,black);
 if(pigeon||large||myna||sun)line(pigeon||sun?0xffda59:white,17,y+5,29,y+2,1);
 if(bee)poly(0x2395b8,10,y+9,20,y+4,25,y+7,14,y+12);
 if(wood)poly(red,17,y+10,22,y+3,26,y+7,18,y+13);
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
   const X=24+i*4-j,Y=y-6+j*3;
   line(tint(wing,.68),X,Y+2,X+2,Y+1);line(tint(wing,1.19),X+1,Y,X+3,Y-1)
 }
 const head=pigeon?0x9ca5b0:large||myna||wood||bulb?black:long?0x424955:bee?0x979e49:sun?yellow:is('white')?0x934226:0x167f92;
 oval(hx,hy,hw,hh,head);
 const X=hx+3,Y=hy-1;
 if(bulb||wood){
   poly(cream,hx-8,hy-1,hx+1,hy-6,hx+8,hy-4,hx+8,hy+6,hx,hy+9,hx-5,hy+5);
   poly(black,hx-8,hy+2,X,hy-3,hx+9,hy-1,hx+8,hy+1,X,hy+1,hx-6,hy+5);
   if(wood){
     poly(red,hx-15,hy-10,hx,hy-9,hx+7,hy-5,hx,hy-5,hx-10,hy-1);
     line(0xff8b48,hx-12,hy-9,hx+1,hy-8);
     line(black,hx-5,hy+8,hx+6,hy+2,1)
   }else poly(black,hx-11,hy-10,hx,hy-8,hx+4,hy-6,hx-5,hy-4)
 }
 if(sun||bee||is('collared')){
   poly(black,hx-hw,hy-3,hx+hw,hy-3,hx+hw,hy+1,hx-3,hy+2,hx-hw,hy+5);
   if(is('collared')){oval(hx-5,hy+5,4,2,white);line(cream,hx-9,hy+7,hx+7,hy+8,2)}
 }
 if(long)oval(hx+3,hy+2,6,6,white);
 if(myna)poly(black,hx-4,hy-7,hx+1,hy-12,hx+1,hy-9,hx+6,hy-12,hx+5,hy-6);
 if(large){
   oval(X,hy+2,5,4,0xb7d9d3);
   poly(0xe6b654,hx+7,hy-4,hx+12,hy-6,hx+24,hy-3,hx+30,hy+3,hx+28,hy+8,hx+26,hy+5,hx+9,hy+4);
   poly(cream,hx+8,hy-5,hx+24,hy-3,hx+29,hy+2,hx+14,hy);
   line(0x704529,hx+9,hy+1,hx+27,hy+3);
   poly(0xffdf85,hx+6,hy-4,hx+7,hy-9,hx+21,hy-10,hx+18,hy-4);
   line(cream,hx+8,hy-8,hx+18,hy-9);
   poly(black,hx+17,hy-10,hx+22,hy-10,hx+19,hy-5,hx+16,hy-5)
 }else{
   const bill=is('white')||sun?0xe95b45:myna?0xffbc36:long?0xbac459:pigeon?0xb4bac1:black;
   const a=hx+hw-2,b=hy+1,end=a+(king?18:wood||bee?14:pigeon||bulb?7:10),drop=bee?4:king||wood?0:2;
   poly(bill,a,b-3,end,b+drop,a+1,b+3);
   line(tint(bill,1.35),a+1,b-2,end-3,b+drop-1);
   line(is('collared')?0xd7bcaf:tint(bill,.58),a+1,b+1,end,b+drop);
   if(bee)line(black,end-1,b+3,end,b+5);
   if(long)oval(a,b-1,2,2,red)
 }
 if(blink)line(ink,X-2,Y,X+2,Y);
 else{
   oval(X,Y,3,3,ink);oval(X,Y,2,2,myna?0xffed95:sun||long||bee?0xbf5236:pigeon?0xe89264:0x805639);
   oval(X,Y,1,1,0x151422);pixel(X-1,Y-1,0xffffff)
 }
 const original=buf.slice();
 for(let i=76;i<buf.length-76;i++)if(!original[i]&&((i%76&&original[i-1])||(i%76<75&&original[i+1])||original[i-76]||original[i+76]))pixel(i%76,Math.floor(i/76),ink);
 c.putImageData(image,0,0);cache.set(key,canvas);return canvas
}
function draw(g,u,x,y,h,pose,t,dir){
 const id=u.plumage||'pigeon',attack=pose==='Swat'||pose==='Run';
 const frame=attack?3:t%3.75>3.6?2:Math.sin(t*3)>0?1:0;
 const scale=h/53*(id==='hornbill'?1.06:id==='bee'||id==='bulbul'?.86:1);
 g.save();g.imageSmoothingEnabled=false;g.translate(Math.round(x),Math.round(y));g.scale(dir*scale,scale);
 g.fillStyle='#13211e55';g.beginPath();g.ellipse(0,0,19,4,0,0,7);g.fill();
 g.drawImage(sprite(id,frame),-36,-52);
 window.wear(g,u.cosmetic,7,-26,31,1);g.restore()
}
window.BirdArt={list,sprite,draw};
})();
