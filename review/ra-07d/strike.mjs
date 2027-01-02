import {attackRecoveryTicks,PROVISIONAL_TUNING as rules} from '../ra-05a/tuning.mjs';

export const WINDUP=7;
const end=WINDUP+rules.attackActiveTicks;

// Same contact window as field combat, no Focus from striking empty space.
export function freeStrike(previous,actor,pressed){
  let swing=previous;
  if(swing&&swing.age+1>=swing.duration)swing=null;
  else if(swing)swing={...swing,age:swing.age+1};
  if(!swing&&pressed){
    swing={age:0,duration:end+Math.max(5,attackRecoveryTicks(actor.speed,rules)-WINDUP),
      facingX:actor.facingX,facingY:actor.facingY};
  }
  const events=[];
  if(swing){
    const type=swing.age===0?'attack-start':swing.age===WINDUP?'strike-contact':
      swing.age===end-1?'attack-miss':null;
    if(type)events.push({type,actorId:actor.id,x:actor.x,y:actor.y,
      facingX:swing.facingX,facingY:swing.facingY,
      reach:actor.radius+rules.meleeReach,arc:rules.attackArcRadians});
  }
  return {swing,events};
}

export function carryStrike(a,swing){
  a.attackTicks=Math.max(0,end-swing.age-1);
  a.recoveryTicks=swing.duration-Math.max(end,swing.age+1);
  if(a.attackTicks){
    a.facingX=swing.facingX;
    a.facingY=swing.facingY;
  }
}
