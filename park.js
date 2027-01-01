// The sea almond. Coordinates and collision footprints use the actors' feet.
(()=>{
'use strict';
const size=500, tree={x:249,y:211}, spawn={x:249,y:240};
const image=document.createElement('canvas');
const stations=[
  {id:'cat',label:'Cat shelter',x:120,y:266,rx:34,ry:13,height:60},
  {id:'otter',label:'Otter holt',x:395,y:244,rx:30,ry:11,height:40},
  {id:'pigeon',label:'Pigeon roost',x:93,y:368,rx:19,ry:10,height:68},
  {id:'craft',label:'Workshop',x:397,y:367,rx:31,ry:12,height:50},
  {id:'expedition',label:'Trailhead',x:240,y:447,rx:14,ry:8,height:42}
];
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),round=Math.round;
// The old sea wall narrows towards the trail. Constrain long frames in short
// steps and slide along rounded station bases instead of catching on corners.
function move(x,y,dx,dy){
  const distance=Math.hypot(dx,dy),steps=Math.max(1,Math.ceil(distance/4));
  for(let n=0;n<steps;n++){
    const px=x,py=y;
    y=clamp(y+dy/steps,206,457);
    const left=Math.max(32,73-(y-206),32+(y-320)*.46,76+(y-416)*2);
    const right=Math.min(468,435+(y-206)*.9,467-(y-300)*.35,408-(y-388)*1.15);
    x=clamp(x+dx/steps,left,right);
    y=Math.max(y,209-Math.abs(x-249)*.44,206+(x-320)*.115);
    const slide=Math.hypot(x-px,y-py);
    if(distance>0&&slide>distance/steps){
      x=px+(x-px)*distance/(slide*steps);
      y=py+(y-py)*distance/(slide*steps);
    }
    for(const s of stations){
      const u=(x-s.x)/s.rx,v=(y-s.y+6)/s.ry;
      if(u*u+v*v<1){
        // Project onto the tangent at the previous approach angle.
        const a=(px-s.x)/s.rx,b=(py-s.y+6)/s.ry;
        const r=Math.hypot(a,b),nx=a/s.rx,ny=b/s.ry;
        if(!r){y=s.y-6+s.ry;continue}
        const correction=(r-a*u-b*v)/(nx*nx+ny*ny);
        x+=correction*nx;y+=correction*ny;
      }
    }
  }
  return {x,y};
}
function dot(c,x,y,w,h,color){
  c.fillStyle=color;
  c.fillRect(round(x),round(y),w,h);
}
// Exposed water between the old jetty piles, then the swell by the beach.
const ripples=[
  [319,166,347,169],[377,178,384,185],[407,173,411,182],
  [426,168,432,184],[444,166,450,183],[471,166,498,185],
  [375,186,498,188],[397,188,498,191],[423,192,498,195],[460,196,488,199]
];
function sea(c,t){
  for(let i=0;i<80;i++){
    const [x0,y0,x1,y1]=ripples[i%ripples.length];
    const y=y0+i*13%(y1-y0+1);
    const x=round(x0+(x1-x0-4)*(.5+.46*Math.sin(i*47)+Math.sin(t*1.4+i)*.04));
    const glint=Math.sin(i*4+t*(1.6+i%3));
    if(glint>0)dot(c,x,y,1+i%6,1,glint>.72?'#fffed6':'#d6ffe596');
    if(glint>.96)dot(c,x+1,y-1,1,3,'#fffdd5');
  }
  for(let i=0;i<36;i++){
    const x=389+i*3;
    const a=t*1.5+i*.18;
    const y=round(192+(x-389)*.08+Math.sin(a));
    if(Math.cos(i*7+a)>.12)dot(c,x,y,3,1,'#ffffd3b0');
  }
}
function breeze(c,t){
  // Shed leaves turn copper and crimson, then roll and settle at the roots.
  for(let i=0;i<7;i++){
    const p=(t/(14+i%4)+i*.413)%1;
    if(p>.8)continue;
    const u=p/.8,a=u*17+i*33;
    const x=round(57+i*54+u*47+Math.cos(a)*12),y=round(54+i%3*8+u*(157+i*16)+Math.sin(a)*2);
    const w=round(Math.abs(Math.cos(a))*3),dy=Math.sign(Math.sin(a));
    c.globalAlpha=Math.min(1,(1-u)*8,u*9);
    dot(c,x-2,y,4,1,'#783525');
    dot(c,x-1,y-dy,w+1,1,i%2?'#ca481d':'#da8124');
    dot(c,x,y-dy*2,w,1,i%2?'#ff993a':'#ffd958');
    dot(c,x-3,y+dy,1,1,'#8c5833');
  }
  for(let i=0;i<24;i++){
    const x=55+i*47%400+Math.sin(t*.45+i*3)*7;
    const y=178+i*97%208+Math.cos(t*.9+i)*5;
    c.globalAlpha=Math.max(0,Math.sin(t*1.67+i*1.2))*.8;
    dot(c,x,y,i%2+1,1,'#fffcc0');
  }
  c.globalAlpha=1;
}
// Pairs of grass yellows and pale blues over sunny clearings.
function butterflies(c,t){
  for(const [cx,cy,k] of [[67,246,1],[74,249,2],[323,319,3],[149,398,4],[421,287,5]]){
    const a=t*(.84+.07*k)+k*17;
    const x=round(cx+15*Math.cos(a)+4*Math.sin(3*a));
    const y=round(cy+6*Math.sin(a*2)+3*Math.cos(a*5));
    const span=round(1.25+Math.sin(13*a));
    dot(c,x-2,cy+16,4,1,'#24322550');
    dot(c,x,y,1,2,'#352439');
    if(!span)continue;
    for(const dx of [-1,1]){
      const u=x+(dx<0?-span:1);
      dot(c,u,y-2,span,2,'#2a323d');
      dot(c,u,y-1,span,2,k%3?'#ffcc39':'#66daed');
      dot(c,x+dx,y-1,1,1,'#fffad1');
    }
  }
}
const cache=new Map();
function building(c,s,state){
  const level=clamp(state.homes?.[s.id]??1,0,2);
  const garden=state.garden??0,workshop=s.id==='craft'?(state.workshop??0):0;
  const key=[s.id,level,garden,workshop].join('/');
  if(!cache.has(key)){
    const tile=document.createElement('canvas');
    tile.width=100;tile.height=96;
    const g=tile.getContext('2d');
    g.translate(50,76);
    paint(g,s.id,level,garden,workshop);
    cache.set(key,tile);
  }
  c.drawImage(cache.get(key),s.x-50,s.y-76);
}
function draw(c,cameraX,cameraY,w,h,time,actors=[],state){
  const left=clamp(round(cameraX),0,Math.max(0,size-w));
  const top=clamp(round(cameraY),0,Math.max(0,size-h));
  c.save();
  c.imageSmoothingEnabled=false;
  c.translate(-left,-top);
  c.drawImage(image,0,0);
  if(top<207&&left+w>315)sea(c,time);
  butterflies(c,time);
  const scene=state?[...stations,...actors]:actors.slice();
  scene.sort((a,b)=>a.y-b.y);
  for(const item of scene){
    if(item.draw){
      c.save();
      c.translate(left,top);
      item.draw(c,round(item.x)-left,round(item.y)-top);
      c.restore();
    }
    else if(item.x+50>=left&&item.x-50<=left+w&&item.y+20>=top&&item.y-76<=top+h){
      // Keep actors visible as they pass behind a roof.
      const roof=state.homes?.[item.id]===0?30:item.height;
      const hidden=actors.some(a=>a.y<item.y&&a.y>item.y-roof&&Math.abs(a.x-item.x)<item.rx+6);
      if(hidden)c.globalAlpha=.44;
      building(c,item,state);
      if(hidden)c.globalAlpha=1;
    }
  }
  breeze(c,time);
  c.restore();
}
function scenery(c){
  // All scenery is painted once in map space, in a fixed order from sea to shore.
  let seed=175;
  const rand=n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n);
  const pick=colors=>colors[rand(colors.length)];
  const rect=(x,y,w,h,color)=>dot(c,x,y,round(w),round(h),color);
  function oval(x,y,rx,ry,color){
    for(let i=-ry;i<=ry;i++){
      const w=round(rx*Math.sqrt(1-(i/(ry+.13))**2));
      rect(x-w,y+i,w*2+1,1,color);
    }
  }
  function line(x,y,u,v,color,w=1){
    const n=Math.max(Math.abs(x-u),Math.abs(y-v),1);
    for(let i=0;i<=n;i++)rect(x+(u-x)*i/n,y+(v-y)*i/n,w,w,color);
  }
  const sky=['#55aec3','#60b8c9','#72c4cd','#82d2d1','#99dcd5','#b4e8d6','#c9ecd4','#dfefd0','#f0f1c9'];
  for(let i=0;i<sky.length;i++){
    rect(0,i*19,500,19,sky[i]);
    if(i)for(let y=-3;y<=3;y++)for(let x=0;x<500;x+=3){
      if((x*37+y*73+500)%11<5-y)rect(x,i*19+y,3,1,sky[i-1]);
    }
  }
  // Broken banks of cumulus beneath the marine haze.
  for(const [x,y,r] of [[32,54,52],[118,111,69],[349,77,59],[464,48,63],[448,113,86]]){
    for(let i=0;i<30;i++){
      const a=rand(2*r)-r,b=rand(17)+3,h=round(b*(1-Math.abs(a)/r)*1.2)+2;
      oval(x+a,y-h,b+4,h,'#fff6cf');
      oval(x+a-4,y-h+3,b+2,h,'#dceede');
      oval(x+a-7,y-h+6,b+1,h,'#ceebdc');
    }
    for(let i=0;i<20;i++)rect(x+rand(2*r)-r,y+rand(6),rand(34)+4,1,'#c9e7d3');
  }
  for(const [x,y] of [[365,55],[375,49],[387,52],[96,84],[115,77]]){
    line(x-3,y-1,x,y+1,'#46747c');line(x,y+1,x+3,y-1,'#46747c');
  }
  function tower(x,y,w,col,lit,glass){
    rect(x,y,w,164-y,col);rect(x+w-4,y,4,164-y,lit);rect(x,y,w,1,lit);
    for(let j=y+3;j<163;j+=4)for(let i=x+1;i<x+w-4;i+=3){
      if(rand(6))rect(i,j,2,2,rand(7)?glass:lit);
    }
    if(rand(2))rect(x+2,y-3,5,3,col);
  }
  for(let i=0;i<48;i++)tower(rand(498),118+rand(35),8+rand(14),'#95ccc0','#c2e0c0','#84bfbb');
  for(let i=0;i<23;i++)tower(rand(380),126+rand(31),11+rand(13),'#639f99','#9cc8ac','#548f91');
  // The three towers and the weathered cantilever of the old waterfront.
  for(let i=0;i<3;i++){
    const x=403+i*27,y=108-i*3;
    tower(x,y,14,'#649e97','#9ec6a6','#538f8a');
    for(let j=0;j<53;j++){
      const dx=round((j/53)**2*7);
      rect(x-dx-2,y+j,4,1,'#74aca0');
      rect(x-dx-2,y+j,1,1,'#548b86');
    }
  }
  for(let i=0;i<94;i++){
    const y=round(105-.11*i),h=Math.min(6,1+i,94-i);
    rect(392+i,y,1,h,'#507e78');rect(392+i,y,1,h-2,'#6e9d85');rect(392+i,y,1,1,'#c2d399');
    if(!rand(4))rect(392+i,y+3,1,rand(8),'#547c65');
  }
  // Successive silhouettes along the opposite bank.
  for(let j=0;j<3;j++){
    for(let i=0;i<134;i++){
      const x=rand(500),y=153+j*4+round(Math.sin(x*.04+j)*3);
      oval(x,y,rand(14)+5,rand(6)+4,['#76b59b','#579887','#397c75'][j]);
    }
  }
  rect(0,163,500,48,'#439e9a');
  for(let i=0;i<3200;i++){
    const x=rand(387)+115,y=163+rand(44);
    rect(x,y,rand(10)+1,1,pick(['#337d81','#56b6a8','#68c8b7','#a0dbbf','#70cbb2']));
  }
  rect(114,163,386,1,'#cdf2cf');
  // Ruined concrete jetty. The far piles have lost their deck.
  for(const x of [336,360,389,414,435,454,464]){
    const y=x>444?171:round(178-(x-330)*.14);
    const w=x<400?11:7;
    rect(x,y,w,186-y,'#2d5155');rect(x+2,y,w-3,183-y,'#5c796e');rect(x+w-2,y,2,181-y,'#a8a77b');
    rect(x,y,w,2,'#ccb989');
    for(let i=0;i<5;i++)rect(x-rand(4),185+rand(6),w,1,i%2?'#215a6266':'#c6ecd390');
  }
  for(let x=315;x<444;x++){
    const y=round(179-(x-315)*.167);
    rect(x,y,1,7,'#314b47');rect(x,y,1,5,pick(['#837d58','#807e58','#66694e']));
    rect(x,y,1,2,'#e3cb90');
    if(rand(15)===1)rect(x,y+1,1,rand(9),'#344e39');
  }
  // Low tide and wet sand.
  for(let x=300;x<500;x++){
    const y=round(182+(x-300)*.10+2*Math.sin(.06*x));
    rect(x,y,1,40,'#d5bd84');rect(x,y,1,3,'#f3dc98');rect(x,y-1,1,rand(3)+1,'#f8f0c8');
    rect(x,y+rand(7)+4,1,1,'#987b54');
  }
  const fieldTop=x=>round(181+Math.max(0,x-227)*.125+Math.sin(x*.053)*2+Math.sin(x*.15));
  // Three scales of value noise, stretched along the plane of the grass.
  seed=876;
  const noise=Float32Array.from({length:16384},()=>rand(1000)/500-1);
  function field(x,y){
    const a=Math.floor(x),b=Math.floor(y),k=(a+128*b)&16383;
    x-=a;y-=b;
    return (noise[k]*(1-x)+noise[(k+1)&16383]*x)*(1-y)+(noise[(k+128)&16383]*(1-x)+noise[(k+129)&16383]*x)*y;
  }
  const greens=['#1c4437','#26553c','#2f673f','#427940','#528643','#64963d','#7fa642','#98b746','#acc64d','#c1d063'];
  const turf=c.getImageData(0,175,500,325);
  const palette=greens.map(v=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)));
  for(let x=0;x<500;x++){
    for(let y=fieldTop(x)+rand(3);y<500;y++){
      const shade=4.5*Math.max(0,1-((x-224)/161)**2-((y-200)/54)**2);
      const edge=Math.max(0,Math.abs(x-250)-152)*.023+Math.max(0,y-411)*.02;
      const d=6.15+field(x/60,y/32)*2.7+field(x/22,y/9)*1.5+field(x/6,y/4)*1.2+rand(90)/55-shade-edge;
      const rgb=palette[clamp(Math.floor(d),0,9)],k=((y-175)*500+x)*4;
      turf.data[k]=rgb[0];turf.data[k+1]=rgb[1];turf.data[k+2]=rgb[2];turf.data[k+3]=255;
    }
  }
  c.putImageData(turf,0,175);
  for(let i=0;i<5800;i++){
    const x=rand(500),y=rand(315)+185;
    if(y>fieldTop(x)+2)rect(x,y,rand(4)+1,1,i%3?'#173e2d32':'#ffe97954');
  }
  const stone=['#8b8568','#999472','#a69e7d','#afa77d','#8f9472'];
  function flag(x,y,r,b){
    const col=pick(stone);
    oval(x-1,y+2,r+1,b,'#434f39');
    oval(x,y+1,r,b,'#686449');oval(x,y,r,b,col);
    rect(x-r+2,y-b+1,r+rand(4),1,'#cec291');
    rect(x+rand(r)-2,y,rand(4)+1,1,'#736f5559');
    if(!rand(7))line(x-2,y-b,x+2,y,'#5f644c');
  }
  // Irregular, partly grassed-over paths converge on the old mosaic.
  function path(points,n){
    for(let j=1;j<points.length;j++){
      const [x,y]=points[j-1],[u,v]=points[j];
      const len=Math.hypot(u-x,v-y),steps=Math.ceil(len/10);
      for(let i=0;i<steps;i++){
        const t=i/steps;
        for(let k=-n;k<=n;k++){
          if(k&&rand(4)===0)continue;
          flag(x+t*(u-x)+(y-v)/len*k*10+rand(4),y+t*(v-y)+(u-x)/len*k*6+rand(3),5+rand(4),2+rand(3));
        }
      }
    }
  }
  path([[249,198],[248,259],[289,298],[299,313],[275,341],[222,370],[177,404],[176,424],[209,455],[249,490]],1);
  path([[74,183],[102,220],[196,252],[242,258]],0);
  path([[190,268],[141,297],[85,306],[52,334],[87,372],[170,413]],0);
  path([[281,258],[358,274],[422,272],[473,249]],0);
  path([[421,273],[452,307],[423,343],[362,382],[309,405],[242,441]],0);
  const cx=249,cy=260;
  oval(cx,cy,62,32,'#525a3c');
  for(let r=60;r>0;r-=12){
    oval(cx,cy,r,round(r/2),pick(stone));
    oval(cx,cy,r-2,round(r/2)-1,'#b5af84');
    oval(cx,cy,r-4,round(r/2)-2,'#898567');
    for(let i=0;i<r/2;i++){
      const a=(i+.2)*4*Math.PI/r,dx=Math.cos(a),dy=Math.sin(a)/2;
      line(cx+dx*r,cy+dy*r,cx+dx*(r-12),cy+dy*(r-12),'#51583f');
    }
    if(r>12)oval(cx,cy,r-11,round(r/2)-5,'#54553a');
  }
  // Eight points of the compass inlaid in the plaza.
  for(let y=-21;y<=21;y++){
    for(let x=-42;x<=42;x++){
      const r=Math.hypot(x,2*y),angle=Math.atan2(2*y,x)*4/Math.PI,i=round(angle);
      const along=r*Math.cos((angle-i)*Math.PI/4),across=r*Math.sin((angle-i)*Math.PI/4);
      const width=((i%2?32:44)-along)*.235;
      if(Math.abs(across)<width)rect(cx+x,cy+y,1,1,
        Math.abs(across)>width-1?'#604d36':across>0?'#bf974e':'#f2d38a');
    }
  }
  oval(cx,cy,10,6,'#76583a');oval(cx,cy,8,4,'#ffda7b');oval(cx,cy,5,3,'#d49f4c');
  for(let i=0;i<280;i++){
    const x=rand(127)-63,y=rand(65)-32;
    if(Math.hypot(x,y*2)<61)rect(cx+x,cy+y,rand(3)+1,1,i%2?'#fff0a33d':'#2e3c2645');
  }
  ruins();
  function ruins(){
    const black='#223737',shadow='#47504a',dark='#666951',mid='#8e8b6b',light='#c5b385',rim='#edcf8c';
    function block(x,y,w,h){
      rect(x,y,w,h,black);rect(x+1,y,w-2,h-2,dark);
      rect(x+round(w*.3),y,round(w*.7)-1,h-3,mid);
      rect(x+1,y,w-2,2,light);rect(x+3,y,w-5,1,rim);
      rect(x+w-3,y+1,2,h-4,light);
      for(let j=0;j<w*h/20;j++)rect(x+rand(w-2),y+rand(h-2),2,1,pick([dark,shadow,light,mid]));
    }
    oval(54,187,100,13,'#16302a77');
    rect(0,119,119,67,'#233e39');
    for(let j=0;j<12;j++)for(let i=0;i<9;i++){
      rect(i*14-j%2*7,120+j*6,13,5,pick(['#304a40','#294037','#395444']));
    }
    for(const x of [4,58,95]){
      oval(x,142,15,17,'#436052');oval(x,142,14,16,'#263832');
      oval(x,142,12,14,'#102d30');rect(x-12,142,25,39,'#102d30');
      rect(x+8,139,4,39,'#426451');rect(x+7,146,1,32,'#71905d');
    }
    for(let j=0;j<5;j++)block(42-j*3,174+4*j,78+j*6,6);
    for(const x of [4,33,111,143]){
      const y=x>120?132:115;
      block(x-3,174,21,10);block(x,170,15,7);
      block(x+1,y,13,172-y);
      for(let i=0;i<3;i++)rect(x+3+i*3,y+5,1,159-y,shadow);
      block(x-1,y+4,17,6);block(x-4,y,23,6);
    }
    for(let j=0;j<2;j++)for(let i=0;i<6;i++)block(-8+i*23-j*8,104+j*7,23,8);
    for(let i=0;i<6;i++)block(102+i*10,111+i*4,11,9);
    block(3,98,50,9);block(55,100,24,7);
    for(const x of [14,28,49,123]){
      let u=x;
      for(let j=0;j<14;j++){rect(u,105+j,1,1,black);u+=rand(3)-1}
    }
    // Broken retaining wall on either side of the trail.
    for(const dir of [1,-1]){
      for(let i=0;i<9;i++){
        const x=dir===1?i*18:482-i*18,y=round(384+i*9+rand(6));
        oval(x+6,y+38,16,8,'#16342777');
        for(let j=0;j<3;j++)block(x,y+j*12,18,13);
        block(x-1,y-3,20,8);
        if(i===8){
          block(x-3,y-11,24,11);
          rect(x+2,y-1,14,3,'#1b332777');
        }
      }
    }
    for(const [x,y,r] of [[39,217,17],[61,214,7],[370,194,13],[449,207,11],[471,211,6],[333,198,10]]){
      oval(x,y,r+2,5,shadow);oval(x,y-4,r,7,dark);oval(x+3,y-7,r-3,4,mid);
      rect(x+2,y-11,r-3,2,light);
    }
  }
}
image.width=image.height=size;
const sceneContext=image.getContext('2d');
sceneContext.imageSmoothingEnabled=false;
scenery(sceneContext);
sceneContext.save();
window.drawKetapang(sceneContext,249,201,1.08,false);
sceneContext.restore();
window.plantShore(sceneContext);

window.Park={width:size,height:size,tree,spawn,stations,image,draw,move};
// Draw the five small landmarks once per upgrade. Work on integer scanlines
// so the buildings share the ground's pixel grid at any camera scale.
function paint(c,id,level,garden,workshop){
  const ink='#1b2627',deep='#422629',dark='#683b28',wood='#9b572c',tan='#d48a40',gold='#f5bf66',sun='#ffeb99';
  const moss='#25422b',green='#558134',leaf='#9cb83b',lime='#d0da58';
  const clay='#9e3420',red='#df5622',orange='#ff9041',teal='#28635b',aqua='#50aba0';
  let seed=212;
  function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)}
  function rect(x,y,w,h,col){dot(c,x,y,w,h,col)}
  function line(x,y,x2,y2,col,w=1){
    const n=Math.max(Math.abs(x2-x),Math.abs(y2-y),1);
    for(let i=0;i<=n;i++)rect(x+(x2-x)*i/n,y+(y2-y)*i/n,w,w,col);
  }
  function oval(x,y,a,b,col){
    for(let k=-b;k<=b;k++){
      const r=round(Math.sqrt(1-(k/(b+.35))**2)*a);
      rect(x-r,y+k,r*2+1,1,col);
    }
  }
  function shade(x,y,r){
    oval(x-5,y,r+3,Math.ceil(r*.26),'#13302655');
    oval(x-2,y,r,Math.ceil(r*.17),'#11232688');
    oval(x,y,r-2,Math.ceil(r*.13),'#141c20aa');
  }
  // Reclaimed beams, tied together with fibre.
  function post(x,y,h){
    rect(x-3,y-h,7,h+1,ink);rect(x-2,y-h,5,h,dark);
    rect(x,y-h,3,h-2,wood);rect(x+2,y-h,1,h-4,tan);
    for(let i=0;i<3;i++){
      const k=y-h+rand(h-4);
      rect(x+rand(3)-1,k,1,3,i%2?dark:tan);
    }
    rect(x-3,y-h,7,2,tan);rect(x-2,y-h,4,1,gold);
    rect(x-3,y-6,7,3,deep);
    line(x-3,y-4,x+3,y-6,tan);line(x,y-5,x+3,y-6,gold);
  }
  function beam(x,y,w){
    rect(x,y,w,6,ink);rect(x+1,y+1,w-2,4,dark);
    rect(x+1,y+1,w-2,2,wood);rect(x+1,y+1,w-2,1,tan);
    for(let i=0;i<w/5;i++)rect(x+rand(w-6)+1,y+1+rand(3),3,1,[gold,deep,tan][i%3]);
  }
  function pennant(x,y,accent){
    for(let i=0;i<14;i++){
      const u=x+i,v=y+round(Math.sin(i*.4));
      const h=8-Math.floor(i/3);
      rect(u,v,h===8?2:1,h,accent);
      rect(u,v,1,1,orange);rect(u,v+h-1,1,1,clay);
    }
    rect(x,y,2,7,gold);
  }
  function basket(x,y){
    oval(x,y,8,2,deep);
    rect(x-6,y-8,13,8,ink);
    for(let j=1;j<8;j++){
      const w=j<3?5:6;
      rect(x-w,y-j,w*2+1,1,j%2?dark:wood);
      for(let i=-w+j%2;i<w;i+=3)rect(x+i,y-j,2,1,i<0?wood:j%2?tan:gold);
    }
    oval(x,y-8,7,2,tan);oval(x,y-8,6,1,deep);
    oval(x-3,y-9,2,2,red);oval(x,y-10,2,2,leaf);oval(x+3,y-9,2,2,orange);
    rect(x-3,y-10,2,1,orange);rect(x,y-11,2,1,lime);rect(x+3,y-10,2,1,sun);
  }
  // Overlapping rows of weathered terracotta shingles.
  function roof(x,y,r,rows){
    for(let k=0;k<rows;k++){
      const b=y-rows*5+k*5,d=round(r*(k+1)/rows);
      for(let j=0;j<7;j++){
        const w=round(r*(k+j/5)/rows)+3;
        rect(x-w,b+j,2*w+1,1,ink);
        if(j<6)rect(x-w+2,b+j,2*w-3,1,j<2?deep:clay);
      }
      for(let i=-d;i<=d;i+=5){
        const u=x+round(i*(k+.2)/(k+1));
        const a=i>0?orange:red;
        line(u,b+1,x+i,b+5,red,2);
        line(u+1,b+1,x+i+1,b+5,a);
        rect(x+i-1,b+5,4,1,a);
        rect(x+i,b+6,4,1,dark);
        if(rand(3))rect(x+i+1,b+4,2,1,i<0?orange:gold);
      }
      rect(x+d+2,b+5,4,1,tan);rect(x-d-4,b+5,3,1,wood);
    }
    oval(x,y-rows*5,5,2,deep);rect(x-4,y-rows*5-1,9,2,tan);rect(x+1,y-rows*5-1,4,1,sun);
  }
  function bed(x,y){
    oval(x,y,10,4,deep);oval(x,y-1,9,3,clay);oval(x,y-2,8,2,orange);
    rect(x-6,y-3,10,1,gold);rect(x+4,y-2,3,1,sun);
    for(let i=-6;i<=6;i+=4)rect(x+i,y,2,1,tan);
  }
  function planter(x,y){
    oval(x,y,9,2,'#19372685');
    for(let i=-6;i<=6;i+=3){
      const h=8+rand(5);
      line(x+i,y-3,x+i*1.3,y-h,moss,2);
      oval(x+i-1,y-h+3,3,2,green);rect(x+i-2,y-h+2,3,1,leaf);
      oval(x+i,y-h,2,2,i%2?orange:clay);rect(x+i-1,y-h-1,2,2,i%2?sun:gold);
    }
    rect(x-7,y-5,15,6,ink);rect(x-6,y-4,13,4,wood);
    rect(x-8,y-6,17,2,tan);rect(x-7,y-6,15,1,gold);
    for(let i=-5;i<=5;i+=4)rect(x+i,y-3,1,3,dark);
  }
  function lantern(x,y){
    rect(x-4,y,9,12,ink);rect(x-3,y+1,7,9,clay);
    rect(x-2,y+2,5,7,orange);rect(x-1,y+2,3,6,sun);
    rect(x-5,y,11,2,dark);rect(x-3,y,7,1,tan);rect(x,y+11,1,4,gold);
  }
  function cat(){
    shade(0,0,36);
    if(level===2){
      // A rope-wrapped climbing tower with a high, shaded sleeping shelf.
      post(-37,1,42);post(-28,0,31);
      for(let i=0;i<8;i++)line(-40,-8-i*3,-34,-10-i*3,i%2?gold:tan);
      beam(-48,-15,22);beam(-47,-36,25);
      bed(-36,-36);
      post(-44,-35,15);post(-28,-35,15);roof(-36,-49,10,2);
      line(-46,-29,-46,-22,tan);oval(-46,-21,2,2,red);
      shade(33,0,10);post(35,0,16);beam(24,-16,22);bed(35,-16);
    }
    for(let i=0;i<5;i++)beam(-23,-25+i*5,47);
    post(-23,0,30);post(23,0,30);
    for(const x of level===1?[0]:[-11,11]){
      const w=level===1?10:7;
      oval(x,-13,w+2,w+2,tan);rect(x-w-2,-14,2*w+5,12,tan);
      oval(x,-13,w+1,w+1,deep);rect(x-w-1,-14,2*w+3,12,deep);
      oval(x,-13,w,w,ink);rect(x-w,-14,2*w+1,12,ink);
      oval(x,-5,w,3,clay);oval(x+1,-5,w-1,2,orange);
      rect(x+1,-6,4,1,gold);
    }
    beam(-25,-3,51);
    if(level===2){
      post(18,-33,26);pennant(21,-58,red);
    }
    roof(0,-27,28,4);
    // Carved cat face on the lintel.
    oval(0,-29,7,5,ink);oval(0,-30,6,4,dark);
    for(let i=0;i<4;i++){
      rect(-5,-35+i,1+i,1,gold);rect(5-i,-35+i,1+i,1,gold);
    }
    oval(0,-30,5,3,gold);rect(-3,-31,1,2,deep);rect(2,-31,1,2,deep);rect(-1,-29,2,1,clay);
    basket(24,3);
  }
  function pigeon(){
    shade(0,0,19);
    post(-7,0,36);post(7,0,36);
    line(-7,-5,7,-20,deep,3);line(-7,-5,7,-20,tan);
    line(7,-5,-7,-20,deep,3);line(7,-5,-7,-20,tan);
    for(let j=0;j<level;j++){
      const y=-21-j*15;
      rect(-14,y-16,29,18,ink);rect(-12,y-15,25,16,wood);
      for(const x of [-6,6]){
        oval(x,y-8,5,5,tan);oval(x,y-8,4,4,ink);rect(x-4,y-8,9,6,ink);
        rect(x-4,y-4,9,2,dark);rect(x-2,y-4,5,1,gold);
      }
      beam(-16,y-2,33);
    }
    if(level===2){
      for(const dir of [-1,1]){
        const x=dir*25;
        line(dir*7,-11,dir*30,-26,ink,3);line(dir*7,-12,dir*30,-27,tan,2);
        rect(x-9,-40,19,17,ink);rect(x-8,-39,17,15,wood);
        oval(x,-32,6,6,tan);oval(x,-32,5,5,ink);
        oval(x,-28,5,2,gold);rect(x-3,-29,7,1,sun);
        roof(x,-39,10,2);beam(x-12,-26,25);
        line(x,-22,x,-15,deep,2);line(x,-22,x,-16,gold);
        beam(x-7,-16,15);
      }
    }
    roof(0,-21-level*15,16,3);
  }
  function otter(){
    shade(0,0,30);
    if(level===2){
      // A tidal pool edged by reeds and two short timber jetties.
      oval(0,4,43,11,moss);oval(0,4,41,10,teal);oval(0,5,37,8,aqua);
      for(let i=0;i<21;i++)rect(rand(58)-29,3+rand(9),2+rand(6),1,i%3?'#86dacc':'#ebf6be');
      for(const dir of [-1,1]){
        const x=dir*33;
        for(let j=-2;j<=2;j++){
          line(x+j*3,0,x+j*5,-12-rand(9),moss,2);
          line(x+j*3,0,x+j*5,-10-rand(5),leaf);
        }
        for(let j=0;j<4;j++)beam(x-10,-6+j*4,21);
        post(x+dir*9,9,13);post(x-dir*9,9,12);
        if(dir===1)bed(x,-2);
      }
    }
    for(let i=0;i<10;i++){
      const a=i*Math.PI/9,x=round(Math.cos(a)*20),y=-4-round(Math.sin(a)*16);
      oval(x,y,8,7,ink);oval(x,y,7,6,'#435249');
      oval(x+1,y-2,6,4,'#788578');rect(x,y-5,5,2,'#beb997');
    }
    oval(0,-8,13,10,deep);oval(0,-8,12,9,ink);
    oval(0,-2,13,4,teal);oval(2,-2,10,2,aqua);rect(0,-3,7,1,'#bde6bd');
    rect(-6,-2,4,1,'#dbffcc');rect(4,0,4,1,'#d3f7be');
    for(let i=0;i<level;i++){
      const x=i?19:-20;
      post(x,0,22);beam(x-5,-20,11);rect(x-3,-18,7,6,orange);
      rect(x-2,-18,5,5,gold);rect(x,-17,2,4,sun);
    }
    if(level===2)roof(0,-26,13,2);
    oval(0,-22,7,3,dark);oval(1,-22,4,2,gold);
    rect(2,-23,1,1,ink);rect(-5,-23,2,3,gold);
  }
  function site(){
    shade(0,0,19);
    post(-13,-7,22);pennant(-12,-28,id==='otter'?teal:clay);
    for(const x of [-12,12])post(x,0,14);
    beam(-16,-12,33);beam(-16,-7,33);
    // A small pegged plan and a bundle of boards mark an empty plot.
    rect(-8,-19,17,15,deep);rect(-7,-18,15,13,gold);rect(-6,-17,13,11,sun);
    line(-4,-11,0,-15,dark);line(0,-15,4,-11,dark);
    rect(-3,-11,7,4,wood);rect(-1,-10,3,3,sun);rect(0,-18,2,2,deep);
  }
  function craft(){
    shade(0,0,32);
    post(-21,0,42);post(21,0,42);
    beam(-23,-42,48);
    for(let i=0;i<6;i++){
      const x=-27+9*i;
      rect(x,-41,9,9,ink);
      const light=i%2?sun:aqua,mid=i%2?gold:teal;
      rect(x,-41,9,7,mid);rect(x+1,-40,8,4,light);
      oval(x+4,-34,4,3,ink);oval(x+4,-35,4,3,mid);rect(x+2,-35,5,1,light);
    }
    // Hammer and shears hung from the awning.
    line(-11,-30,-11,-22,tan,2);rect(-14,-25,9,4,ink);rect(-13,-25,8,2,'#c7cbb7');
    for(const x of [6,11]){
      line(x,-30,x,-24,dark);line(x,-27,17-x,-22,'#e9ebcf');
      oval(x,-28,2,2,gold);rect(x,-28,2,2,deep);
    }
    beam(-24,-7,48);beam(-26,-16,53);
    rect(-24,-18,49,3,tan);rect(-23,-18,47,1,gold);
    rect(-6,-18,16,13,teal);rect(-5,-18,13,11,aqua);
    line(-5,-14,-2,-11,sun);line(-2,-11,1,-14,sun);line(1,-14,4,-11,sun);line(4,-11,7,-14,sun);
    for(let i=-5;i<9;i+=3)rect(i,-9,2,2,sun);
    for(let i=0;i<3;i++){
      const x=-20+i*5;
      rect(x,-23,5,6,deep);rect(x,-22,4,4,[orange,leaf,gold][i]);rect(x,-24,4,1,gold);
    }
    basket(22,2);
    if(workshop&1){
      // Tool rack, shell blades and a riveted bark guard.
      post(-42,0,32);post(-29,0,32);beam(-46,-32,21);beam(-46,-19,21);
      for(const x of [-41,-36,-31]){
        rect(x-1,-30,3,11,deep);rect(x,-28,1,8,gold);
        line(x,-25,x+3,-29,'#f9ebc8',2);
      }
      oval(-36,-10,9,10,ink);oval(-36,-10,8,9,gold);oval(-36,-10,6,8,wood);
      rect(-37,-17,3,15,dark);oval(-36,-10,3,3,tan);rect(-37,-12,2,2,sun);
    }
    if(workshop&2){
      post(41,1,34);beam(24,-34,22);
      for(const [x,col] of [[28,red],[34,aqua],[40,gold]]){
        rect(x-1,-33,7,16,deep);rect(x,-33,5,14,col);
        rect(x+1,-32,1,11,sun);rect(x,-22,5,1,sun);
        rect(x,-19,1,3,col);rect(x+3,-19,1,3,col);
      }
      beam(29,-7,18);
      for(const x of [31,37,43]){rect(x,-14,4,7,deep);rect(x,-13,4,5,x===37?red:gold)}
    }
  }
  function trail(){
    shade(0,0,14);post(0,0,42);
    for(let i=0;i<9;i++){
      const x=-15+Math.abs(i-4);
      rect(x,-34+i,16-x,1,ink);if(i&&i<8)rect(x+2,-34+i,13-x,1,i===1?tan:wood);
    }
    beam(-14,-24,25);
    for(let i=0;i<5;i++)rect(12+i,-25+i,1,10-i*2,tan);
    line(-7,-30,6,-30,sun);line(-8,-30,-5,-33,sun);line(-8,-30,-5,-27,sun);
    pennant(3,-42,red);
  }
  if(!level)site();
  else ({cat,otter,pigeon,craft,expedition:trail})[id]();
  if(level&&garden){
    if(id==='cat')planter(level===2?-32:-30,6);
    if(garden>=2&&id==='craft')planter(35,7);
    if(garden>=2&&id==='expedition'){planter(-21,4);planter(20,4)}
    if(garden>=3&&id==='pigeon'){planter(-15,4);planter(15,4)}
    if(garden>=3&&id==='expedition'){
      for(const x of [-32,32]){post(x,0,37);beam(x-6,-38,13);lantern(x,-32)}
    }
  }
  // Broken canopy shade on the western side, warm rim towards the sea.
  c.globalCompositeOperation='source-atop';
  for(let i=0;i<440;i++){
    const x=rand(64)-32,y=-rand(62);
    rect(x,y,1+rand(4),1,x+rand(26)<14?'#09253134':'#fff0a128');
  }
  for(let i=0;i<7;i++)rect(-35+i*5,-68,5,74,'rgba(4,21,36,'+(.25-.036*i)+')');
}
})();
