import {composeRoute} from './route.mjs';
import {addBasin} from './basin.mjs';
import {generateLayout as original, onWalkable} from '../ra-08/rooms.mjs';
import {W,H} from './world.mjs';

// Finer edges, with enough clearance for the walker's 9 x 7 half footprint.
// Include both approaches painted beyond the main road.
export function generateLayout(seed) {
  const layout=original(seed);
  addBasin(layout); composeRoute(layout);
  const start=layout.rooms.find(r=>r.id==='trailhead');
  const end=layout.rooms.find(r=>r.id==='lookout');
  const blocks=[];
  const strips=new Map();
  for(let y=265;y<H;y+=10){
    let left=null;
    for(let x=5;x<=W+5;x+=10){
      const open=x<W && (onWalkable(layout,x,y,14) ||
        (y>start.bottom-20 && Math.abs(x-start.x)<62) ||
        (y<end.top+20 && Math.abs(x-end.x)<62));
      if (!open && x<W) { left ??= x-5; continue; }
      if(left===null)continue;
      const right=x-5,key=left+','+right;
      const last=strips.get(key);
      if(last && last[1]+last[3]===y-5){last[1]+=5;last[3]+=5;}
      else {
        const box=[(left+right)/2,y,(right-left)/2,5];
        blocks.push(box);
        strips.set(key,box);
      }
      left=null;
    }
  }
  return {...layout,blocks};
}

export function floorMask(layout) {
  const mask=new Uint8Array(W*H);
  for(const [x,y,w,h] of layout.blocks){
    for(let row=y-h-7;row<y+h+7 && row<H;row++)
      mask.fill(1,row*W+Math.max(0,x-w-9),row*W+Math.min(W,x+w+9));
  }
  return mask;
}
