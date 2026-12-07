'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), {replay}=require('./pattern-followup');
const days=['01','02','03','04','05','06'],profile={wait:2,observe:2};
const obj={id:'a',kind:'gap',knownDay:'01',confirm:11,invalidate:8,direction:'UP'};
function run(prices,objects=[obj],day=days[prices.length-1]){
  const bars=Object.fromEntries(prices.map((close,i)=>[days[i],{close,complete:close!==null}]));
  return replay('PRIVATE',days,bars,day,objects,profile);
}
test('forming, exact boundary, later confirmation and finite observation',()=>{
  for(const [prices,state] of [[[13],'FORMED'],[[10,11],'FORMED'],[[10,11,12],'CONFIRMED_OBSERVING'],
    [[10,12,12,12],'OBSERVATION_ENDED'],[[10,12,7],'FAILED'],[[10,7],'INVALIDATED'],[[10,10,11,12],'EXPIRED']])
    assert.equal(run(prices).objects[0].state,state);
});
test('same interval retains both states; future and incomplete bars do not confirm',()=>{
  const other={...obj,id:'b',knownDay:'02'};
  const r=run([10,12,19],[other,obj],'02');
  assert.deepEqual(r.displayOrder,['a','b']);assert.deepEqual(r.confirmedOnly,['a']);
  assert.deepEqual(run([10,null]).objects.map(x=>[x.state,x.reason]),[[null,'SESSION_GAP']]);
  assert.equal(replay('PUBLIC').reason,'PRIVATE_ONLY');
});

test('dated sloping boundaries and bearish confirmation',()=>{
  assert.equal(run([10,12],[{...obj,confirmSlope:2}]).objects[0].state,'FORMED');
  assert.equal(run([10,10],[{...obj,invalidSlope:4}]).objects[0].state,'EXPIRED');
  assert.equal(run([10,7],[{...obj,direction:'DOWN',confirm:8,invalidate:11}]).objects[0].state,'CONFIRMED_OBSERVING');
});
test('confirmed convergence survives the apex; active invalidation line still moves',()=>{
  const wedge={...obj,confirm:10,invalidate:5,confirmSlope:-1,invalidSlope:1};
  const read=cs=>replay('PRIVATE',days,Object.fromEntries(cs.map((close,i)=>[days[i],{complete:true,close}])),
    days[cs.length-1],[wedge],{wait:3,observe:4}).objects[0];
  const active=read([9,9.5,9.6,9.7]);
  assert.deepEqual([active.state,active.confirmedDay,active.confirmLine,active.invalidLine,active.endedDay],
    ['CONFIRMED_OBSERVING','02',7,8,null]);
  assert.deepEqual([read([9,9.5,9.6,7]).state,read([9,9.5,9.6,7]).endedDay],['FAILED','04']);
});

test('browser registration preserves sibling parts and matches CommonJS replay', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('./pattern-followup'), 'utf8');
  const context = {IS2ScopeParts: {prior: true}};
  vm.runInNewContext(source, context);
  assert.equal(context.IS2ScopeParts.prior, true);
  assert.equal(context.replay, undefined);
  const bars = {'01': {close: 10, complete: true}, '02': {close: 12, complete: true}};
  const args = ['PRIVATE', days, bars, '02', [obj], profile];
  assert.deepEqual(JSON.parse(JSON.stringify(context.IS2ScopeParts.patternFollowup.replay(...args))), replay(...args));
});
