import {SWIPE_ARC} from './run.mjs';
import {WINDUP} from '../ra-07d/strike.mjs';
import {PROVISIONAL_TUNING as rules} from '../ra-05a/tuning.mjs';

const half = SWIPE_ARC / 2;
const unit = n => Math.max(0, Math.min(1,n));

import {clearLine} from './world.mjs';

// Keyed sweep: tail, cutting edge, blade thickness. Full reach on contact.
const frames = [
  [0,.12,2], [0,.27,4], [0,.54,7], [0,.82,9],
  [0,1,10], [.06,1,9], [.18,1,7], [.34,1,6],
  [.53,1,4], [.70,1,3], [.86,1,2]
];

export function drawSlash(g,s,p,swing,tick,x,y,reduced,skill=false){
  if(!swing || !p.hp || s.dodge || s.choice || (p.cast && !skill))return;
  const age=skill ? tick-swing.start : tick-swing.start-WINDUP;
  const frame=reduced ? (age>=0 && age<4 ? [0,1,4] : null) : frames[age+4];
  if(!frame)return;
  const [tail,tip,width]=frame;
  const reach=skill ? (p.skillReach||72) : (p.radius||rules.playerRadius)+(p.reach||rules.meleeReach);
  const angle=skill ? swing.angle : Math.atan2(swing.facingY??p.facingY,swing.facingX??p.facingX);
  const fx=Math.cos(angle), fy=Math.sin(angle);
  const walls=s.layout.blocks.filter(([bx,by,w,h]) =>
    Math.abs(bx-p.x)<w+reach && Math.abs(by-p.y)<h+reach);
  // Project the swipe at paw height, keeping the collision test on the floor.
  const cx=Math.round(p.x)-x, cy=Math.round(p.y)-y-11;
  const size=2, extent=Math.ceil(reach/size)*size;
  const flip=fx<-.01?-1:1;
  const arc=skill?2*Math.acos(.42):SWIPE_ARC;
  const lit='#fffef5', shade='#bce7e5', rim='#77b7bd';
  for(let j=-extent;j<=extent;j+=size)for(let i=-extent;i<=extent;i+=size){
    const along=i*fx+j*fy;
    if(along<=0)continue;
    const d=Math.sqrt(i*i+j*j);
    if(d>reach || d<Math.max(10, reach-26))continue;
    const u=(Math.atan2(flip*(j*fx-i*fy),along)+arc/2)/arc;
    if(u<0 || u>1)continue;
    const t=(u-tail)/(tip-tail);
    const inset=reach-d;
    const taper=Math.sin(Math.PI*t);
    const depth=width*taper*(.48+t);
    let color;
    if(t>=0 && t<=1 && inset<=depth+1){
      color=inset>depth-1 && depth>4 ? shade : lit;
    }else if(!reduced && age>=-2 && age<=4){
      // Short, staggered slivers following the leading claw.
      const v=(u-tail+.1)/(tip-tail);
      if(v>.17 && v<.88 && inset>=11 && inset<11+3.7*Math.sin((v-.17)*4.42))color=shade;
      else if(v>.46 && v<.78 && inset>=17 && inset<19)color=lit;
      else if(t>0 && t<.23 && inset<3 && (i+j)%6===0)color=rim;
    }
    if(!color || (walls.length && !clearLine(p,{x:p.x+i,y:p.y+j},walls)))continue;
    g.fillStyle=color;
    g.fillRect(cx+i-1,cy+j-1,size,size);
  }
}
