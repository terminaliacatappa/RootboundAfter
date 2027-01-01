// Authored identities stay fixed. Confidence comes from the resident's own trail record.
const profiles={
  kaya:['Warm-hearted',31,1.3,3,'You made room for me. Now I get to save a spot for you.','We made it home together. Come sit in the sun with me.','I kept looking back to make sure you were there. Stay close a while?'],
  pip:['Playful',41,1.2,5,'Last one to the shelter has to share their cushion!','We beat the banyan! Bet I can beat you to the shelter, too.','I don’t feel like racing today. Can we walk back together?'],
  kopi:['Watchful',28,1.5,3,'I’ll take the end bed. I can see the path from there.','I counted us twice on the way home. Everyone’s here.','I know where we lost ground. Let me watch that bend next time.'],
  sage:['Patient',24,1.4,2,'Listen. You can hear the tide from my bed.','There’s a quiet moment after the roots fall still. Did you hear it?','We came home. That’s enough for one day.'],
  guava:['Curious',36,1.7,4,'I want to see every roof in this park. Starting with mine.'],
  fern:['Meticulous',27,1.1,3,'I’ve already picked the first twig for my nest.'],
  kelp:['Adventurous',40,1.6,5,'Show me where the water runs fastest!'],
  pebble:['Gentle',25,1.9,2,'I brought a smooth stone for the doorstep.'],
  visitor:['Observant',34,1.3,4,'I’ll remember this tree from above.','From the air I could see our whole path, right back to this tree.','I could still see the park through the branches. That helped.']
};
const houses={cat:['cat shelter','I can see the whole path from that new climbing shelf.'],otter:['otter holt','The new pool catches the light all the way to the jetty.'],pigeon:['pigeon roost','There’s room for two more nests under those little roofs.']};
const nameOf=(save,id)=>save.units[id]?.name||id[0].toUpperCase()+id.slice(1);
const residents=save=>Object.keys(save?.units??{}).filter(id=>Object.hasOwn(profiles,id));

export function personality(id,m){
  const [trait,speed,greeting,restEvery]=profiles[id]??profiles.visitor;
  const confidence=Math.min(5,m?.clears??0);
  return {trait,speed:speed+confidence,greeting:greeting+.08*confidence,restEvery,confidence};
}

// Derive bounded records from two revisions in the same write as the event.
// No clock, new save key, or separate reward path.
export function remember(before,next){
  const ids=residents(next);
  const joined=ids.filter(id=>!before?.units?.[id]);
  const home=Object.keys(houses).find(k=>next.homes[k]>(before?.homes?.[k]??(k==='cat'?1:0)));
  const run=before?.run;
  const returned=run&&!next.run&&next.report;
  const won=run?.checkpoint?.result?.outcome==='victory'&&run.pending&&!next.run?.pending;
  if(!joined.length&&!home&&!returned&&!won)return next;
  const records={...before?.residentMemories};
  const travelling=new Set(run?.party?.map(p=>p.id));
  const entrants=new Set(won?run.battleStart.partyEntry.map(p=>p.residentId):[]);
  for(const id of ids){
    const prior=records[id];
    const m={...prior};
    if(joined.includes(id)){
      m.joinedAfter=next.count;
      m.latest='joined';
    }else if(joined.length){
      m.neighbour=joined[0];
      m.latest='neighbour';
    }
    if(home){
      m.home=home;m.level=next.homes[home];m.latest='home';
    }
    if(entrants.has(id)&&!m.firstBattle){
      m.firstBattle={run:next.count,stop:run.stops[run.step][run.branch].name};
    }
    if(returned&&m.returnedOn!==next.count){
      m.returnedOn=next.count;
      m.outcome=returned.result;
      m.travelled=travelling.has(id);
      m.latest='return';
      if(m.travelled){
        m.trips=(m.trips??0)+1;
        m.lastTrip={run:next.count,outcome:m.outcome,steps:returned.steps};
        if(m.outcome==='Clear'){m.clears=(m.clears??0)+1;m.firstClear??=next.count}
        if(m.outcome==='Defeat'){m.defeats=(m.defeats??0)+1;m.firstDefeat??=next.count}
      }
    }
    if(Object.keys(m).length)records[id]=m;
  }
  return Object.keys(records).length?{...next,residentMemories:records}:next;
}

export function recollections(save,id){
  const m=save?.residentMemories?.[id]??{};
  const [trait,,,,arrival,clear,defeat]=profiles[id]??profiles.visitor;
  const rows=[],lines={};
  if(m.joinedAfter!==undefined){
    rows.push(m.joinedAfter?'Joined the park · '+m.joinedAfter+(m.joinedAfter===1?' expedition started':' expeditions started'):'Joined before the first expedition');
    lines.joined=arrival;
  }
  if(m.firstBattle)rows.push('First recorded win · '+m.firstBattle.stop+' · Run '+m.firstBattle.run);
  const first=m.joinedAfter===undefined?'First recorded ':'First ';
  if(m.firstClear)rows.push(first+'trail clear · Run '+m.firstClear);
  if(m.firstDefeat)rows.push(first+'defeat · Run '+m.firstDefeat);
  if(m.lastTrip)rows.push('Last trip · Run '+m.lastTrip.run+' · '+m.lastTrip.outcome);
  if(m.home&&houses[m.home]){
    const [place,upgrade]=houses[m.home];
    rows.push((m.level===2?'Expanded ':'Built ')+place);
    lines.home=m.level===2?upgrade:'The new '+place+' still smells of fresh wood. Shall we take a look?';
  }
  if(m.neighbour&&save.units[m.neighbour]){
    const name=nameOf(save,m.neighbour);
    rows.push('New neighbour · '+name);
    lines.neighbour='Have you shown '+name+' around yet? I know a good spot by the sea wall.';
  }
  if(m.returnedOn===save?.count&&m.outcome&&!save.run){
    if(m.travelled){
      lines.return=m.outcome==='Clear'?(m.clears>=3?'I know where the roots come up now. I can take the lead next time.':clear):
        m.outcome==='Defeat'?defeat:'Turning back together was the right call. The trail will still be there tomorrow.';
    }else{
      lines.return=m.outcome==='Clear'?'I heard you cheering all the way from the trailhead. You made it past the banyan!':
        m.outcome==='Defeat'?'I saw you coming up the path. I’m glad everyone made it home.':'You’re back early. Come tell me what you found.';
    }
  }
  const speech=[lines[m.latest],lines.return,lines.neighbour,lines.home,lines.joined].filter(Boolean);
  if(m.firstBattle)speech.push('I still remember winning that fight at '+m.firstBattle.stop+'.');
  if(m.firstClear)speech.push('When we cleared the trail together, I could hardly believe we’d made it.');
  if(m.firstDefeat)speech.push('I remember falling out there. It felt good to see this tree again.');
  return {trait,rows,speech:[...new Set(speech)],trips:m.trips??0,clears:m.clears??0};
}
