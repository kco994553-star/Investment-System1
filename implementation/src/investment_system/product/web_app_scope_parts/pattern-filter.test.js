'use strict';
const f = require('./pattern-filter.js'), assert = require('node:assert/strict');
const test = require('node:test');
const snapshot = () => ({evaluated_kinds:['BOX','DOJI'], live_objects:[
  {id:'u',kind:'BOX',direction:'UP',state:'FORMED'}, {id:'d',kind:'BOX',direction:'DOWN',state:'CONFIRMED_OBSERVING'},
  {id:'e',kind:'DOJI',direction:'NEUTRAL',state:'FORMED'}
],support:{bp:300,reason:null},resistance:{bp:0,reason:null},inside_zone:true,has_upper_resistance:true});
test('same-object AND and concurrent states; neutral doji survives ANY',()=>{
  const row=snapshot();
  assert.equal(f.matchPattern(row,'BOX','UP','CONFIRMED_OBSERVING'),false);
  assert.equal(f.matchPattern(row,'BOX','UP','FORMED'),true);
  assert.equal(f.matchPattern(row,'DOJI','ANY','ANY'),true);
  assert.equal(f.matchPattern(row,'DOJI','UP','ANY'),false);
  assert.equal(f.matchPattern(row,'CUP','ANY','ANY'),null);
  assert.equal(f.stateBucket(row,'BOX','ANY'),'CONFIRMED_OBSERVING');
  row.live_objects=[]; assert.equal(f.stateBucket(row,'BOX','ANY'),'NONE');
});
test('near is inclusive at 300 unrounded bp',()=>{
  const row=snapshot();
  assert.equal(f.current(row,'NEAR_SUPPORT'),true);
  row.support.bp=300.00001; assert.equal(f.current(row,'NEAR_SUPPORT'),false);
  assert.equal(f.current(row,'NEAR_RESISTANCE'),true);
  assert.equal(f.current(row,'INSIDE_ZONE'),true);
});
test('proved absence differs from missing price, zone inputs and pending rules',()=>{
  const row=snapshot();
  row.resistance={bp:null,reason:'NO_ACTIVE_RESISTANCE'};row.has_upper_resistance=false;
  assert.equal(f.current(row,'NEAR_RESISTANCE'),false);
  assert.equal(f.current(row,'NO_UPPER_RESISTANCE'),true);
  row.resistance.reason='PRICE_MISSING';row.has_upper_resistance=null;
  assert.equal(f.current(row,'NEAR_RESISTANCE'),null);
  assert.equal(f.current(row,'NO_UPPER_RESISTANCE'),null);
});
test('same-scope counts and the unknown denominator',()=>{
  assert.deepEqual(f.counts([[true,true],[true,false],[false,null],[null,true]]),{matched:1,evaluable:2,total:4});
});
