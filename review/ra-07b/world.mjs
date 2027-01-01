export const W=1320,H=2260,spawn={x:650,y:2000};
export const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
export const sites=[
  [568,1915,'The old footpath','A vine has slipped through the steering wheel. The little van is rooted here now.','van',54,18],
  [737,1612,'Rain shelter','A faded route map hangs under the eaves. Someone has lined a nest with the missing corner.','shelter',69,14],
  [246,1160,'Hillside bunker','A cool draught slips under the ferns. Somewhere inside, a drop of water falls.','bunker',106,32],
  [1074,968,'Pump house','The pipe is cold under your paw. Water still runs beneath the road.','pump',91,26],
  [462,666,'Barrack steps','Rows of tiny paw prints cross the old parade ground and disappear into the grass.','ruin',92,22],
  [664,282,'Harbour lookout','A white wake curls past the cranes. From here it looks like a single loose thread.','lookout',46,7]
];
export const road=[[610,2290],[650,2010],[665,1830],[620,1690],[631,1570],[724,1400],[726,1260],[606,1090],[606,940],[676,814],[628,645],[585,494],[664,328],[659,227]];
export const trails=[
 [[627,1644],[424,1560],[304,1430],[246,1216],[413,1112],[606,1060]],
 [[721,1310],[898,1260],[1036,1150],[1074,1024],[981,887],[825,802],[676,814]],
 [[608,979],[433,922],[343,804],[462,722],[654,718]],
 [[825,802],[925,615],[875,466],[662,337]]
];
// Open ground reserved for later real-time encounters. Radii are world pixels.
export const clearings=[
 {id:'south-approach',x:650,y:2060,rx:78,ry:96},
 {id:'shelter-apron',x:690,y:1688,rx:86,ry:58},
 {id:'west-junction',x:606,y:1040,rx:72,ry:54},
 {id:'pump-yard',x:1048,y:1048,rx:74,ry:52},
 {id:'parade-ground',x:520,y:748,rx:96,ry:54},
 {id:'east-ridge',x:860,y:620,rx:70,ry:48},
 {id:'lookout-terrace',x:664,y:318,rx:58,ry:30},
 {id:'bend-mimosa',x:719,y:1395,rx:64,ry:48},
 {id:'bunker-pandan',x:273,y:1314,rx:58,ry:46},
 {id:'pipeline-pair',x:1048,y:1112,rx:70,ry:62}
];
export function inClearing(x,y,pad=0){
 return clearings.some(c=>((x-c.x)/(c.rx+pad))**2+((y-c.y)/(c.ry+pad))**2<=1);
}
export function roadX(y){
 for(let i=1;i<road.length;i++){
  const [x0,y0]=road[i-1],[x1,y1]=road[i];
  if(y>=y1)return x0+(x1-x0)*(y-y0)/(y1-y0);
 }
 return 659;
}
export function nearby(p){
 return sites.findIndex(([x,y,,,,w,h])=>Math.hypot(Math.max(0,Math.abs(x-p.x)-w),Math.max(0,Math.abs(y-p.y)-h))<=48);
}
export function move(p,dx,dy,blocks){
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/4));
 for(let n=0;n<steps;n++){
  for(const axis of ['x','y']){
   const old=p[axis];
   p[axis]=axis==='x'?clamp(old+dx/steps,40,W-40):clamp(old+dy/steps,260,H-45);
   if(blocks.some(([x,y,w,h])=>Math.abs(x-p.x)<w+9&&Math.abs(y-p.y)<h+7))p[axis]=old;
  }
 }
}
export function view(w,h){
 const scale=Math.max(Math.min(w,h)/300,w/680,h/710);
 return {width:Math.round(w/scale),height:Math.round(h/scale)};
}
export function follow(cam,p,w,h,dt){
 const mix=1-Math.exp(-dt*9);
 cam.x+=(clamp(p.x-w*.5,0,W-w)-cam.x)*mix;
 cam.y+=(clamp(p.y-h*.54,0,H-h)-cam.y)*mix;
}
