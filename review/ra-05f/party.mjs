import {createPartySnapshot} from '../ra-04e/camp.mjs';
import {demoEncounterConfig} from '../ra-05e/fixtures.mjs';
import {createArena} from '../ra-05e/arena.mjs';

export const bouts=[
  ['Duo','Tap a portrait to switch cats.',['mimosa','pandan']],
  ['Duo · Volley','Dodge the spores and drain.',['fern','pitcher']],
  ['Four vs four','Keep an eye on all four cats.',['pandan','fern','pitcher','mimosa']]
];

export function makeTeam(profile){
  return createPartySnapshot({party:['hero','kaya','pip','kopi'],units:{}},
    {hero:{name:profile?.name,design:profile?.d}});
}

export function practice(team,bout,tactics){
  const types=bouts[bout][2];
  const count=types.length;
  const spacing=count===2?60:56;
  const party=team.slice(0,count).map((cat,i)=>({
    ...cat,x:150+(i-(count-1)/2)*spacing,y:200
  }));
  const enemies=types.map((kind,i)=>({kind,x:150+(i-(count-1)/2)*(count===2?80:64),y:70}));
  return createArena(demoEncounterConfig({party,enemies,tactics,tuning:{walkSpeed:120,runSpeed:216}}));
}
