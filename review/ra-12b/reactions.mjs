import {drawPlant} from '../ra-08/landscape.mjs';

// Only confirmed HP loss produces a reaction. The visual clock keeps moving
// after a room clears, even while the Instinct choice pauses simulation.
const hits = new Map();
const buffer = document.createElement('canvas');
buffer.width = buffer.height = 144;
const ink = buffer.getContext('2d');
ink.imageSmoothingEnabled = false;

export function receive(events, before, after, time) {
  const actors = [...(before?.party ?? []), ...(before?.arena?.enemies ?? []),
    ...(after?.party ?? []), ...(after?.arena?.enemies ?? [])];
  for (const e of events) {
    if (e.type !== 'damage' || !(e.amount > 0)) continue;
    const target = actors.find(a => a.id === e.targetId);
    if (!target) continue;
    const source = actors.find(a => a.id === e.actorId);
    const x = e.x - (source?.x ?? e.x), y = e.y - (source?.y ?? e.y);
    const length = Math.hypot(x,y) || 1;
    const plant = !after.party.some(a => a.id === e.targetId);
    hits.set(e.targetId, {time, dx:x/length, dy:y/length, plant,
      fallen:plant && e.hp === 0 ? {...target, x:e.x, y:e.y, telegraph:null} : null});
  }
}

export function fallenPlants(time) {
  const fallen = [];
  for (const [id,h] of hits) {
    if (time-h.time > .34) hits.delete(id);
    else if (h.fallen) fallen.push(h.fallen);
  }
  return fallen;
}

function tint(color, alpha) {
  ink.save();
  ink.globalCompositeOperation = 'source-atop';
  ink.globalAlpha = alpha;
  ink.fillStyle = color;
  ink.fillRect(0,0,144,144);
  ink.restore();
}

export function plantBody(g, foe, x, y, warn, time, reduced) {
  const h = hits.get(foe.id);
  if (!h?.plant) return drawPlant(g,foe,x,y,warn,time,reduced);
  const t = Math.max(0,time-h.time);
  const fall = h.fallen ? Math.min(1,Math.max(0,(t-.055)/.23)) : 0;
  const kick = reduced ? 0 : Math.exp(-10*t)*Math.cos(24*t);
  ink.clearRect(0,0,144,144);
  drawPlant(ink,foe,72,96,warn,time,reduced);
  if (t < .08) tint('#fff2be',(reduced?.26:.77)*(1-t/.08));
  g.save();
  g.translate(x,y);
  g.globalAlpha *= 1-fall*fall;
  // Bend from the roots, then spring through upright. Keep warnings anchored.
  const bend = kick*(warn ? .24 : .48);
  g.transform(1+.14*kick,0,-h.dx*bend,1-(.23-.15*h.dy)*kick-.78*fall,0,0);
  g.drawImage(buffer,-72,-96);
  g.restore();
  if (reduced) return;
  const u = t/.34;
  for (let i=0;i<(h.fallen?10:5);i++) {
    const a = i*2.4;
    const px = Math.round(x+(h.dx*34+Math.cos(a)*29)*u);
    const py = Math.round(y-24+(h.dy*16-58+Math.sin(a)*27)*u+80*u*u);
    const n = u<.65 ? 3 : 2;
    g.fillStyle = i%2 ? '#a9cf58' : '#ebc46a';
    g.fillRect(px,py,n*2,n);
    g.fillStyle = '#487a42';
    g.fillRect(px+(i%2?n:0),py+n,n,n);
  }
}

export function partyBody(ctx, actor, sprite, time, reduced) {
  const h = hits.get(actor.id);
  const t = h ? time-h.time : Infinity;
  if (t >= .23) return ctx.drawImage(sprite,-49,-63,98,98);
  const kick = reduced ? 0 : Math.exp(-14*t)*Math.cos(25*t);
  ctx.rotate(.29*h.dx*kick);
  ctx.scale(1+.1*kick,1-.21*kick);
  ink.clearRect(0,0,144,144);
  ink.drawImage(sprite,0,0);
  if (t < .11) tint('#ff9877',(reduced?.3:.78)*(1-t/.11));
  ctx.drawImage(buffer,0,0,120,120,-49,-63,98,98);
}
