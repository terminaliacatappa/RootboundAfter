import test from 'node:test';
import assert from 'node:assert/strict';
import {conversation,closest,smallTalk} from './dialogue.mjs';
import {GUESTS} from '../ra-04e/camp.mjs';

const resident=(id,x=10)=>({unit:{id,name:id},mode:'idle',x,y:10});
test('nearest resident in range wins and distant residents cannot be talked to',()=>{
  const a=resident('kaya'),b=resident('pip',35);
  assert.equal(closest([a,b],32,10),b);
  assert.equal(closest([a,b],84,10),null);
  assert.equal(closest([],0,0),null);
});
test('all nine residents have individual dialogue, including the story bird',()=>{
  const actors=Object.keys(GUESTS).map(id=>resident(id));
  const openings=actors.map(a=>conversation(a,{},0).speech[0]);
  assert.equal(new Set(openings).size,actors.length);
  for(const a of actors)assert.notEqual(conversation(a,{},0).speech[0],conversation(a,{},0,1).speech[0]);
});
test('party actions respect species, active runs and assigned work',()=>{
  for(const id of ['kaya','visitor'])assert.equal(conversation(resident(id),{},0).party,true);
  for(const id of ['guava','kelp'])assert.equal(conversation(resident(id),{},0).party,false);
  assert.equal(conversation(resident('kaya'),{run:{}},0).party,false);
  for(const resource of ['wood','seed','fibre']){
    const a=resident('kaya');
    a.unit.job=Object.freeze({resource,ends:100});
    const ongoing=conversation(a,{},99),done=conversation(a,{},100);
    assert.equal(ongoing.manage,'Check job');
    assert.equal(done.manage,'Collect supplies');
    assert.equal(ongoing.party,false);
    assert.equal(done.party,false);
    assert.ok(done.speech[0].includes(resource));
  }
});
test('rest and expedition context reflect saved data without modifying it',()=>{
  const a=resident('kaya');a.mode='rest';
  const save=Object.freeze({party:['kaya'],wins:1,settlementReceipts:[{terminal:true,outcome:'defeat'}]});
  assert.match(conversation(a,save,0).speech[0],/dream/);
  assert.match(conversation(a,save,0).speech.join(' '),/glad everyone/);
  assert.match(conversation(a,{wins:1},0).speech.join(' '),/banyan/);
  assert.doesNotMatch(conversation(a,{},0).speech.join(' '),/banyan/);
});
test('neighbours alternate speaking, return to their routines and yield to greetings',()=>{
  const talk=smallTalk(),a=resident('kaya'),b=resident('pip',60);
  talk([a,b],8);
  assert.ok(a.say&&a.chatting&&b.chatting&&!b.say);
  talk([a,b],2.4);
  assert.ok(!a.say&&b.say);
  talk([a,b],2.2);
  assert.ok(!a.say&&!b.say&&!a.chatting&&!b.chatting);
  b.work='wood';talk([a,b],20);
  assert.ok(!a.chatting);
  b.work=null;talk([a,b],3);
  assert.ok(a.chatting);
  a.greet=1;talk([a,b],.1);
  assert.ok(!a.chatting&&!b.say);
});
