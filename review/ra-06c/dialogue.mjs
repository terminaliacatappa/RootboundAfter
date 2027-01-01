import {recollections} from '../ra-06d/memories.mjs';
import {isEligiblePartyMember} from '../ra-04e/camp.mjs';

const voices={
  kaya:['I found a patch of sun big enough for two. Come on, before it moves.','I saved you the warm side. You took ages, though.'],
  pip:['Race you to the trail sign! Wait, let me get a head start.','If you see a leaf running uphill, that’s me underneath.'],
  kopi:['I checked the shelter roof. One loose twig. I’ll keep an eye on it.','The wind’s shifted. Good thing we tied everything down.'],
  sage:['Hear that? The sea goes quiet for a breath between waves.','Stand still a moment. See how the butterflies come back?'],
  guava:['From up there, the whole trail looks like a piece of string.','I can see the water glittering all the way past the trees.'],
  fern:['I’ve been sorting seeds by size. Then I ate the smallest pile.','A twig with a fork in it makes the best nest. Keep an eye out?'],
  kelp:['There’s a lovely current just past the rocks. It brings you right back.','You should see how fast I can turn underwater.'],
  pebble:['Go on, pick a stone. The smooth ones are my favourites.','That little splash? Just checking how deep it is.'],
  visitor:['I know the way home by the shape of that tree.','I can hear the waves from the highest branch.']
};
const gathering={
  wood:'I’m stacking the dry branches up here. Give them a sniff. They smell like sunshine.',
  fibre:'Pull gently and the strands come out in one long piece. Want to see?',
  seed:'I’m picking out the plump ones. Those have the best chance of sprouting.'
};
export function conversation(actor,save,now,visit=0){
  const {unit,mode}=actor;
  const {id,job}=unit;
  const lines=voices[id]??voices.visitor;
  const party=save?.party?.includes(id);
  const ready=job&&job.ends<=now;
  const status=job?(ready?'Ready to collect':'Gathering '+job.resource):mode==='rest'?'Resting':party?'In your party':mode==='walk'?'On a stroll':'At home';
  const first=job?(ready?'The '+job.resource+' is ready. I left it in a neat pile for you.':gathering[job.resource]):
    mode==='rest'?'Just five more minutes. I was right in the middle of a very good dream.':null;
  const last=save?.settlementReceipts?.at(-1);
  let trail;
  if(save?.run)trail='The trail party is still out. I’ll keep an ear open for them.';
  else if(last?.terminal&&last.outcome==='defeat')trail='I’m glad everyone made it home. The trail can wait a little.';
  else if(save?.wins)trail='They say you got past the banyan. How did you dodge all those roots?';
  const memory=recollections(save,id);
  const personal=memory.speech;
  const greeting=visit%2===0?personal[0]:null;
  const speech=[...new Set([first,greeting,lines[visit%2],...personal,
    save?.run||!save?.residentMemories?.[id]?trail:null,lines[(visit+1)%2]].filter(Boolean))];
  return {status,speech,memory,party:!job&&!save?.run&&isEligiblePartyMember(id),
    manage:ready?'Collect supplies':job?'Check job':'Jobs & training'};
}

export function closest(actors,x,y){
  let best=null,range=49;
  for(const a of actors){
    const d=Math.hypot(x-a.x,y-a.y);
    if(d<range){range=d;best=a}
  }
  return best;
}

const exchanges=[
  ['Hear that?','The tide!'],['Good spot.','Room for two.'],['Snack break?','Always.'],
  ['See that cloud?','Looks like a fish!']
];
export function smallTalk(){
  let delay=7,index=0,pair=null;
  return (actors,dt)=>{
    for(const a of actors){a.say='';a.chatting=false}
    delay-=dt;
    if(pair&&pair.some(a=>!actors.includes(a)||a.greet||a.work||a.label))pair=null;
    if(!pair&&delay<=0){
      delay=2;
      for(const a of actors){
        if(a.work||a.greet||a.label||a.mode==='rest')continue;
        const b=actors.find(b=>{
          const d=Math.hypot(a.x-b.x,a.y-b.y);
          return d>31&&d<75&&!b.work&&!b.greet&&!b.label&&b.mode!=='rest';
        });
        if(!b)continue;
        pair=[a,b];delay=4.4;
        a.dir=a.x<b.x?1:-1;b.dir=-a.dir;
        break;
      }
    }
    if(!pair)return;
    if(delay<=0){pair=null;delay=14+index%4*3;index++;return}
    const who=delay>2.2?0:1;
    pair[who].say=exchanges[index%exchanges.length][who];
    for(const a of pair)a.chatting=true;
  };
}
