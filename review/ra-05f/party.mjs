import {createPartySnapshot} from '../ra-04e/camp.mjs';
import {demoEncounterConfig} from '../ra-05e/fixtures.mjs';
import {createArena} from '../ra-05e/arena.mjs';

export const bouts=[
  ['Duo','Tap a portrait to switch cats.',['mimosa','pandan']],
  ['Duo · Volley','Dodge the spores and drain.',['fern','pitcher']],
  ['Four vs four','Keep an eye on all four cats.',['pandan','fern','pitcher','mimosa']],
  ['Skill drill','Tap a portrait to switch. Skills cost 2 Focus.',['mimosa','pandan','pitcher']]
];

export function makeTeam(profile){
  return createPartySnapshot({party:['hero','kaya','pip','kopi'],units:{}},
    {hero:{name:profile?.name,design:profile?.d}});
}

export function roster(team,bout){
  if(bout!==3)return team;
  return [team[0],...createPartySnapshot({party:['guava','kelp'],units:{}})];
}

export function practice(team,bout,tactics){
  const types=bouts[bout][2];
  const count=types.length;
  const spacing=count===2?60:56;
  const party=roster(team,bout).slice(0,count).map((cat,i)=>({
    ...cat,skillCost:2,x:150+(i-(count-1)/2)*spacing,y:200
  }));
  const enemies=types.map((kind,i)=>({kind,x:150+(i-(count-1)/2)*(count===2?80:64),y:70}));
  return createArena(demoEncounterConfig({party,enemies,tactics,tuning:{walkSpeed:120,runSpeed:216}}));
}
