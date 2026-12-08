'use strict';
const assert = require('node:assert/strict');
const {patternRows} = require('./pattern-rows-producer');
const filter = require('./pattern-filter');
const days = ['2026-01-05','2026-01-06'];
const day = days[1];
const input = {day, sessions:days, bars:Object.fromEntries(days.map(d=>[d,{complete:true,close:100}])),
  evaluatedKinds:['BOX'], profile:{wait:3,observe:2},
  geometry:[{id:'a',kind:'BOX',direction:'UP',knownDay:days[0],confirm:110,invalidate:90}],
  activeZones:[{low:90,high:97,role:'SUPPORT'},{low:100,high:100,role:'RESISTANCE'}]};
const build = (value) => patternRows('PRIVATE',day,['A','B'],new Map([['A',value]]));
const pack = build(input);
assert.equal(pack.asOf,day);
const [a,b] = pack.pattern_rows;
assert.equal(filter.matchPattern(a,'BOX','UP','FORMED'),true);
assert.deepEqual(a.support,{bp:300,reason:null});
assert.equal(filter.current(a,'NEAR_SUPPORT'),true);
assert.equal(a.inside_zone,true);
assert.equal(a.has_upper_resistance,false);
assert.equal(filter.current(b,'NO_UPPER_RESISTANCE'),null);
const empty = build({...input,geometry:[],activeZones:[]}).pattern_rows[0];
assert.equal(filter.matchPattern(empty,'BOX','UP','ANY'),false);
assert.equal(filter.current(empty,'NEAR_SUPPORT'),false);
assert.equal(filter.current(build({...input,activeZones:null}).pattern_rows[0],'NEAR_SUPPORT'),null);
assert.equal(build({...input,day:days[0]}).pattern_rows[0].reason,'EVALUATION_DAY_MISMATCH');
assert.throws(()=>patternRows('PRIVATE',day,['A','A'],new Map()));
assert.deepEqual(patternRows('PUBLIC'),{reason:'PRIVATE_ONLY'});
assert.deepEqual(Object.keys(a.live_objects[0]).sort(),['direction','kind','state']);
assert.deepEqual(Object.keys(a).sort(),['company_id','evaluated_kinds','has_upper_resistance','inside_zone','live_objects','reason','resistance','support']);
// A malformed evidence field must not drop the following issuer or imply a known negative.
for (const [change, expected] of [
  [{activeZones:[null]}, 'ZONE_INPUT_INVALID'],
  [{geometry:[{...input.geometry[0], confirm:80}]}, 'INVALID_GEOMETRY'],
  [{bars:{[day]:{complete:true,close:null}}, geometry:[]}, 'PRICE_UNCONFIRMED'],
]) {
  const result = patternRows('PRIVATE',day,['A','B'],new Map([['A',{...input,...change}],['B',input]]));
  const [bad, good] = result.pattern_rows;
  assert.deepEqual({...good,company_id:'A'},a);
  if (expected === 'ZONE_INPUT_INVALID') {
    assert.equal(bad.support.reason,expected);
    assert.equal(filter.current(bad,'NO_UPPER_RESISTANCE'),null);
    assert.equal(filter.matchPattern(bad,'BOX','UP','FORMED'),true);
  } else {
    assert.equal(bad.reason,expected);
    assert.equal(filter.matchPattern(bad,'BOX','UP','FORMED'),null);
    if (expected === 'INVALID_GEOMETRY') assert.equal(filter.current(bad,'NEAR_SUPPORT'),true);
  }
}
console.log('pattern_rows producer and consumer passed');
