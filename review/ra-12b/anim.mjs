import {WINDUP} from '../ra-07d/strike.mjs';
import {applyEvents as record} from '../ra-08/anim.mjs';
export {createAnim, strikeYaw, plantWarning} from '../ra-08/anim.mjs';

const ease = x => {
  const t = Math.max(0, Math.min(1, x));
  return t*t*(3-2*t);
};

export function applyEvents(anim, events, tick, playerId) {
  let stop = 0;
  const contacts = [];
  const normalized = events.map(e => {
    const prop = e.type === 'break' || e.type === 'break-damage';
    if (!prop && e.type !== 'attack-hit') return e;
    const actorId = e.actorId ?? playerId;
    if (!prop && !events.some(d => d.type === 'damage' && d.actorId === actorId && d.targetId === e.targetId))
      return {...e, type:'blocked-contact'};
    if (actorId === playerId) stop = Math.max(stop, prop ? .050 : .078);
    if (Number.isFinite(e.x) && Number.isFinite(e.y))
      contacts.push({x:e.x, y:e.y, tick, prop, id:e.targetId ?? e.id});
    return {...e, actorId, type:'attack-hit'};
  });
  const recent = anim.impacts.filter(i => tick-i.tick < 10);
  record(anim, normalized, tick);
  anim.impacts = recent.concat(contacts);
  return stop;
}

// Keep the paw on one continuous clip through contact and recovery.
export function swingPose(swing, tick, duration, reduced) {
  if (!swing) return null;
  const age = tick - swing.start;
  if (age < 0 || age >= 19) return null;
  const contact = swing.hitTick ?? swing.start + WINDUP;
  const since = tick - contact;
  const load = ease((age+1)/5);
  const drive = ease((age-WINDUP+3)/3);
  const follow = ease((since-1)/5);
  const settle = ease((age-12)/7);
  const brace = load*(1-drive);
  const reach = drive*(1-follow);
  const recoil = swing.hit ? Math.sin(Math.PI*ease(since/6)) : 0;
  const strength = reduced ? .25 : 1;
  return {
    coil: .62*strength*brace,
    lift: strength*(.20*reach-.11*brace),
    twist: strength*(-30*brace+22*reach-12*recoil),
    clip:'Swat', time:duration*(.16*load + .32*drive + .32*follow + .18*settle),
    blend: .35+.65*ease((age+1)/4),
    squash:1+strength*(-.24*brace+.13*reach-.09*recoil),
    lean:strength*(-.20*brace+.26*reach-.12*recoil),
    whiff:swing.miss && !swing.hit && age<15
  };
}

export function paintImpact(ctx, impact, age, x, y) {
  if (age<0 || age>=9) return;
  const px=Math.round(impact.x)-x, py=Math.round(impact.y)-y-(impact.prop?9:16);
  ctx.fillStyle=impact.prop?'#ffdc8a':'#fff6c1';
  if (age<3) ctx.fillRect(px-3,py-3,6,6);
  for (const [dx,dy] of [[-2,-1],[1,-2],[2,0],[-1,1]]) {
    const size=age<4?3:2;
    ctx.fillRect(px+dx*(age+2),py+dy*(age+2)+Math.floor(age*age/9),size,size);
  }
}
