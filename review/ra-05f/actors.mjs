import {createMotion} from '../ra-04l/park.mjs';
export function makeActors(team,buffer){
  prepareActors(buffer);
  const actors=new Map();
  for(const member of team){
    if(member.species!=='cat'){actors.set(member.id,{member});continue}
    const sprite=document.createElement('canvas');
    sprite.width=sprite.height=120;
    const cat=Freddie(sprite,buffer);
    cat.update({...catDefault,...member.design});
    actors.set(member.id,{cat,sprite,head:1.34+(member.design.head-50)*.005});
  }
  function reset(){
    for(const r of actors.values()){
      if(!r.cat)continue;
      r.strike=null;r.poseBeforeStrike=null;r.motion=createMotion(r.cat);r.yaw=-30;r.pose=r.motion(0,0).pose;
    }
  }
  reset();
  function advance(state,fx,inputId,speed,touch){
    for(const a of state.party){
      if(!a.hp)continue;
      const r=actors.get(a.id);
      const swipe=fx.findLast(e=>e.type==='attack-start'&&e.actorId===a.id);
      if(!r.cat){r.strike=swipe;continue}
      const brain=state.partyAi[a.id];
      const controlled=a.id===inputId;
      const mag=controlled?speed:Math.min(1,Math.hypot(brain.moveX,brain.moveY));
      const moving=!controlled&&mag>.02;
      const target=-Math.atan2(swipe?.facingX??(moving?brain.moveX:a.facingX),swipe?.facingY??(moving?brain.moveY:a.facingY))*180/Math.PI;
      const age=swipe?state.tick-swipe.tick:Infinity;
      r.strike=age<12?swipe:null;
      r.yaw=age<6?target:(r.yaw+Math.max(-16,Math.min(16,((target-r.yaw)%360+540)%360-180)))%360;
      r.pose=r.motion(1/60,mag,controlled&&touch).pose;
      r.pose.time*=1.4;r.pose.runTime*=1.4;
    }
  }
  function draw(g,state,ring){
    for(const a of [...state.party].sort((a,b)=>a.y-b.y)){
      if(!a.hp)continue;
      const r=actors.get(a.id),active=a.id===state.playerId;
      const x=Math.round(a.x),y=Math.round(a.y);
      g.save();
      g.translate(x,y);g.scale(1,.55);
      ring(0,0,19,active?'#ffca5775':'#114c3c66',active?'#ffec88':'#b3ffde');
      g.restore();
      if(!r.cat){
        const reach=r.strike?8*Math.sin(Math.PI*(state.tick-r.strike.tick+2)/14):0;
        const dx=r.strike?.facingX??a.facingX,dy=r.strike?.facingY??a.facingY;
        g.globalAlpha=a.invulnTicks%8>4?.6:1;
        drawHero(g,r.member,x+reach*dx,y+4+reach*dy,36,r.strike?'Swat':a.cast?'Run':'Walk',state.tick/60,dx<0?-1:1);
        g.globalAlpha=1;
      }else{
        const strike=r.strike;
        const age=strike?state.tick-strike.tick:0;
        const reach=strike?8*Math.sin(Math.PI*(age+2)/14):0;
        // Start with the paw raised. Damage can land on the first tick.
        if(strike&&r.lastStrike!==strike)r.poseBeforeStrike=r.cat.pose;
        r.lastStrike=strike;
        const pose=strike?{clip:'Swat',time:r.cat.clips.Swat.dur*(.26+.06*age),
          fromPose:r.poseBeforeStrike,blend:Math.min(1,(age+2)/3)}:r.pose;
        r.cat.draw({...pose,yaw:r.yaw,pitch:31,scale:128,cx:0,cy:.65,headScale:r.head,headLift:16});
        g.globalAlpha=a.invulnTicks%8>4?.6:1;
        const size=state.party.length>2?88:102;
        g.drawImage(r.sprite,x+Math.round(reach*(strike?.facingX??0))-size/2,y+Math.round(reach*(strike?.facingY??0))-Math.round(size*.54),size,size);
        g.globalAlpha=1;
      }
      if(a.guarding)ring(x,y-11,27,'#7be7ff60','#ceffff');
      if(active){
        g.beginPath();g.moveTo(x-7,y+14);g.lineTo(x+7,y+14);g.lineTo(x,y+22);g.closePath();
        g.strokeStyle='#473416';g.stroke();g.fillStyle='#ffdf68';g.fill();
      }
    }
  }
  return {draw,advance,reset};
}
