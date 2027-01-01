import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {W,H,spawn,sites,road,trails,clearings,nearby,move,view,follow,roadX,inClearing,clamp} from './world.mjs';

const baseline=readFileSync(new URL('../ra-07a/world.mjs',import.meta.url),'utf8');

test('RA-07B keeps the RA-07A spawn, landmarks, road and trails',()=>{
 assert.equal(W,1320);
 assert.equal(H,2260);
 assert.deepEqual(spawn,{x:650,y:2000});
 assert.equal(sites.length,6);
 assert.match(baseline,/spawn=\{x:650,y:2000\}/);
 for(const site of sites){
  assert.match(baseline,new RegExp(site[2].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.match(baseline,new RegExp(site[3].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 }
 assert.equal(road.length,14);
 assert.equal(trails.length,4);
});

test('each landmark is inspectable from its approach tile',()=>{
 for(const [x,y,name] of sites){
  const i=nearby({x,y:y+20});
  assert.ok(i>=0,name);
  assert.equal(sites[i][2],name);
 }
 assert.equal(nearby(spawn),-1);
});

test('movement stays inside the ridge bounds and slides on blockers',()=>{
 const p={...spawn};
 move(p,0,-4000,[]);
 assert.equal(p.y,260);
 move(p,0,4000,[]);
 assert.equal(p.y,H-45);
 const q={x:200,y:800};
 move(q,80,0,[[240,800,12,7]]);
 assert.ok(q.x<240-12-9+1);
});

test('portrait viewports keep integer internal resolution',()=>{
 for(const [w,h] of [[375,667],[390,844],[430,932]]){
  const v=view(w,h);
  assert.equal(v.width,Math.round(v.width));
  assert.equal(v.height,Math.round(v.height));
  assert.ok(v.width>=160&&v.height>=280);
 }
});

test('camera follow stays inside the map',()=>{
 const cam={x:0,y:0};
 follow(cam,spawn,200,360,1);
 assert.ok(cam.x>=0&&cam.x<=W-200);
 assert.ok(cam.y>=0&&cam.y<=H-360);
});

test('road centreline reaches the harbour lookout',()=>{
 assert.ok(Math.abs(roadX(282)-664)<20);
 assert.ok(Math.abs(roadX(2000)-650)<8);
});

test('combat clearings stay off landmark solids and include the lookout terrace',()=>{
 assert.equal(clearings.length,10);
 assert.ok(inClearing(650,2060));
 assert.ok(inClearing(664,318));
 assert.ok(inClearing(719,1395));
 assert.ok(inClearing(273,1314));
 assert.ok(inClearing(1036,1150));
 assert.ok(!inClearing(246,1160));
 for(const c of clearings){
  assert.ok(c.rx>=50&&c.ry>=28,c.id);
  assert.ok(c.x>80&&c.x<W-80&&c.y>260&&c.y<H-60,c.id);
 }
});

test('clamp matches the exploration helper',()=>{
 assert.equal(clamp(12,0,10),10);
 assert.equal(clamp(-2,0,10),0);
});
