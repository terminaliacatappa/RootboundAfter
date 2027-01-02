import {clearLine} from './world.mjs';

export function ground(g,s,x,y) {
  g.save();
  g.translate(-x,-y);
  for (const h of s.layout.hazards) {
    g.fillStyle='#3e98a96e'; g.strokeStyle='#baf6ef8a';
    g.beginPath(); g.arc(h.x,h.y,h.r,0,Math.PI*2); g.fill(); g.stroke();
    for(let i=-1;i<=1;i++) g.fillRect(h.x-10+i*4,h.y+i*10,18,2);
  }
  for(const b of s.layout.exits) {
    g.strokeStyle='#ffe399'; g.lineWidth=2; g.setLineDash([5,4]);
    g.beginPath(); g.ellipse(b.x,b.y,28,18,0,0,7); g.stroke(); g.setLineDash([]);
    g.fillStyle='#ffe399';g.fillRect(b.x-2,b.y-7,4,15);
    g.beginPath();g.moveTo(b.x-8,b.y);g.lineTo(b.x,b.y-9);g.lineTo(b.x+8,b.y);g.stroke();
  }
  for(const e of s.arena?.enemies||[]) {
    const t=e.telegraph;
    if (!t) continue;
    const urgent=t.remainingTicks<12;
    g.save();
    g.strokeStyle=urgent?'#ffec9d':'#ff9767';
    g.fillStyle=urgent?'#ff552c73':'#ed462a42';
    g.lineWidth=2;
    if(!urgent) g.setLineDash([5,3]);
    g.beginPath();
    if(t.shape==='circle') g.arc(t.targetX,t.targetY,t.radius,0,7);
    else if(t.shape==='sector'){
      g.moveTo(e.x,e.y);g.arc(e.x,e.y,t.radius,t.startAngle,t.endAngle);g.closePath();
    } else if(t.shape==='strike'){
      g.translate(e.x,e.y);g.rotate(Math.atan2(t.dirY,t.dirX));
      g.arc(t.range,0,t.radius,-Math.PI/2,Math.PI/2);
      g.arc(0,0,t.radius,Math.PI/2,1.5*Math.PI);g.closePath();
    } else if(t.shape==='fan'){
      for(const ray of t.rays){
        g.moveTo(e.x,e.y);g.lineTo(e.x+ray.dirX*t.range,e.y+ray.dirY*t.range);
      }
    }
    if(t.shape!=='fan')g.fill();
    g.stroke();g.restore();
  }
  g.restore();
}

export function airborne(g,s,x,y) {
  for(const p of s.arena?.projectiles||[]){
    const px=Math.round(p.x-x), py=Math.round(p.y-y);
    g.fillStyle='#302543';g.beginPath();g.arc(px,py,p.radius+2,0,7);g.fill();
    g.fillStyle='#fa8d4a';g.beginPath();g.arc(px,py,p.radius,0,7);g.fill();
    g.fillStyle='#fff5b5';g.fillRect(px-2,py-2,4,4);
  }
  for(const e of s.arena?.enemies||[]){
    if(e.hp<=0)continue;
    const px=Math.round(e.x-x)-17,py=Math.round(e.y-y)-57;
    g.fillStyle='#132923';g.fillRect(px-1,py-1,36,6);
    g.fillStyle=e.telegraph?'#ffb756':'#f58368';
    g.fillRect(px,py,Math.ceil(34*e.hp/e.maxHp),4);
  }
}

export function chart(c,s,p) {
  const X=x=>Math.round(132+(x-660)*.166),Y=y=>Math.round(140+(y-1510)*.100);
  c.fillStyle='#123730';c.fillRect(0,0,264,280);
  c.strokeStyle='#8ca398';c.lineWidth=3;c.setLineDash([3,3]);
  c.beginPath();
  s.layout.road.slice(2,-1).forEach(([x,y],i)=>i?c.lineTo(X(x),Y(y)):c.moveTo(X(x),Y(y)));
  c.stroke();c.setLineDash([]);
  c.strokeStyle='#867957';c.lineWidth=5;
  for(const hall of s.layout.halls){
    c.beginPath();hall.points.forEach(([x,y],i)=>i?c.lineTo(X(x),Y(y)):c.moveTo(X(x),Y(y)));c.stroke();
  }
  c.font='bold 11px sans-serif';c.textAlign='center';
  for(const r of s.layout.rooms){
    const x=X(r.x),y=Y(r.y), group=s.groups.find(a=>a.id===r.id);
    const secret=r.id==='secret'&&!s.bonusFound;
    c.fillStyle=group&&!group.cleared?'#a1533d':secret?'#aa8140':'#44836c';
    c.beginPath();c.ellipse(x,y,secret?14:23,15,0,0,7);c.fill();
    c.fillStyle='#ffefca';c.fillText(secret?'?':r.name,x,r.id==='secret'?y+4:y-19,r.id==='secret'?34:73);
    if(r.id==='basin'&&!s.cacheTaken)c.fillText('◆',x,y+4);
    else if(group?.cleared)c.fillText('✓',x,y+4);
  }
  for(const b of s.layout.exits){
    c.fillStyle='#ffe399';c.fillText('EXIT',X(b.x),Y(b.y)+21);
  }
  c.fillStyle='#fff';c.beginPath();c.arc(X(p.x),Y(p.y),5,0,7);c.fill();
  c.fillStyle='#1b332c';c.fillRect(X(p.x)-2,Y(p.y)-2,4,4);
}

const occupied = (p, blocks) => blocks.some(([x, y, w, h]) => Math.abs(x - p.x) < w + 9 && Math.abs(y - p.y) < h + 7);

// Keep the trail breadcrumb when the offset would cut across a wall.
export function formation(p,target,actor,blocks,preset) {
  const side = preset==='defensive'?13:preset==='aggressive'?30:21;
  const goal = {x:target.x-p.facingY*side,y:target.y+p.facingX*side};
  if (occupied(goal, blocks)) return target;
  return clearLine(actor,goal,blocks)&&clearLine(target,goal,blocks) ? goal : target;
}

export function walkableSpot(p, blocks) {
  return !occupied(p, blocks);
}
