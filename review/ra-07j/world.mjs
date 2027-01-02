export const W=1320,H=1400,spawn={x:650,y:1120};
export const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
export const sites=[
  [542,1050,'The old footpath','A vine has slipped through the steering wheel. The little van is rooted here now.','van',54,18],
  [1114,925,'Rain shelter','A faded route map hangs under the eaves. Someone has lined a nest with the missing corner.','shelter',69,14],
  [225,910,'Hillside bunker','A cool draught slips under the ferns. Somewhere inside, a drop of water falls.','bunker',106,32],
  [1090,440,'Pump house','The pipe is cold under your paw. Water still runs beneath the road.','pump',91,26],
  [221,438,'Barrack steps','Rows of tiny paw prints cross the old parade ground and disappear into the grass.','ruin',92,22],
  [664,282,'Harbour lookout','A white wake curls past the cranes. From here it looks like a single loose thread.','lookout',46,7]
];
export const road=[[650,1410],[650,1000],[660,784],[660,264]];
export const trails=[
 [[216,1030],[650,1030],[1090,1030]],
 [[218,1030],[218,570],[1090,570],[1090,1030]],
 [[650,1090],[650,1160]]
];
export const clearings=[
 {x:650,y:1040,rx:204,ry:203},{x:220,y:1030,rx:171,ry:190},
 {x:1090,y:1030,rx:173,ry:183},{x:220,y:560,rx:174,ry:180},
 {x:660,y:530,rx:200,ry:202},{x:1090,y:560,rx:180,ry:182},
 {x:665,y:328,rx:100,ry:65}
];
export function inClearing(x,y,pad=0){
 return clearings.some(c=>((x-c.x)/(c.rx+pad))**4+((y-c.y)/(c.ry+pad))**4<=1);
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
 const scale=Math.max(Math.min(w,h)/360,w/680,h/710);
 return {width:Math.round(w/scale),height:Math.round(h/scale)};
}
export function follow(cam,p,w,h,dt){
 const mix=1-Math.exp(-dt*9);
 cam.x+=(clamp(p.x-w*.5,0,W-w)-cam.x)*mix;
 cam.y+=(clamp(p.y-h*.54,0,H-h)-cam.y)*mix;
}
