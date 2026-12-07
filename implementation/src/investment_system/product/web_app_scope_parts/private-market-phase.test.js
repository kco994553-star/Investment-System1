'use strict';
const {test} = require('node:test'), assert = require('node:assert/strict');
const {calculate,GROUPS} = require('./private-market-phase.js');
function fixture() {
  const sessions = Array.from({length:200},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
  const prices = f => Object.fromEntries(sessions.map((day,i)=>[day,{close:f(i),complete:true,available_at:day+'T23:00:00Z'}]));
  const sectors = Object.fromEntries(Object.values(GROUPS).flat().map(key=>[key,prices(()=>100)]));
  return {previous_as_of:sessions.at(-22)+'T23:30:00Z',as_of:sessions.at(-1)+'T23:30:00Z',session_day:sessions.at(-1),sessions,market:prices(()=>100),
    sectors,members:Array.from({length:5},(_,i)=>({issuer_id:'S'+i,prices:prices(()=>100)}))};
}
test('private boundary before touching any price',()=>{
  const trap = new Proxy({}, {get(){throw Error('price accessed');}});
  assert.deepEqual(calculate('PUBLIC',trap),{status:'PRIVATE_ONLY'});
});
test('four quadrants from common membership; equality is explicitly unavailable',()=>{
  for(const [last,up,phase] of [[110,true,'RISING'],[110,false,'TOPPING'],[90,true,'BOTTOMING'],[90,false,'FALLING']]){
    const s=fixture();s.market[s.session_day].close=last;
    for(const m of s.members) m.prices[s.sessions.at(up?-1:-22)].close=120;
    assert.equal(calculate('PRIVATE',s).market.phase,phase);
  }
  assert.equal(calculate('PRIVATE',fixture()).market.reason,'ON_BOUNDARY');
});
test('price revision after cutoff, insufficient common issuer count and wrong calendar all fail closed',()=>{
  const s=fixture();
  s.members[0].prices[s.session_day].available_at='2026-01-01T00:00:00Z';
  assert.deepEqual(calculate('PRIVATE',s).market,{status:'UNAVAILABLE',reason:'BREADTH_COVERAGE',eligible:4,total:5});
  s.market[s.session_day].complete=false;
  assert.equal(calculate('PRIVATE',s).market.reason,'INDEX_INPUT_MISSING');
  s.session_day=s.sessions.at(-2);
  assert.equal(calculate('PRIVATE',s).reason,'CUTOFF_OR_CALENDAR');
});
test('excess axes, two distinct leaders, ties and an absent sector',()=>{
  const s=fixture(), now=s.session_day, before=s.sessions.at(-22);
  for(const sec of GROUPS.EARLY) s.sectors[sec][before].close=120;
  for(const sec of GROUPS.MID) s.sectors[sec][now].close=120;
  let r=calculate('PRIVATE',s).rotation;
  assert.deepEqual([r.status,r.current,r.previous],['ROTATING','MID','EARLY']);
  assert.equal(r.sectors.INFORMATION_TECHNOLOGY.state,'LEADING');
  assert.equal(r.sectors.FINANCIALS.state,'LAGGING');
  for(const sec of GROUPS.LATE) s.sectors[sec][now].close=120;
  r=calculate('PRIVATE',s).rotation;
  assert.deepEqual([r.status,r.current],['INDISTINCT',null]);
  s.sectors.FINANCIALS[before].available_at=s.as_of;
  assert.equal(calculate('PRIVATE',s).rotation.reason,'PRIOR_GROUP_COVERAGE');
  delete s.sectors.UTILITIES;
  assert.equal(calculate('PRIVATE',s).rotation.reason,'GROUP_COVERAGE');
});
test('market stage uses dimensionless level and direction and exposes both explanation values', () => {
  for (const [price, stage] of [[105, 'EARLY'], [120, 'MIDDLE'], [180, 'LATE']]) {
    const snapshot = fixture();
    snapshot.market[snapshot.session_day].close = price;
    snapshot.members[0].prices[snapshot.session_day].close = 120;
    const market = calculate('PRIVATE', snapshot).market;
    assert.equal(market.phase, 'RISING');
    assert.equal(market.stage, stage);
    assert.equal(market.breadth_change_pp, 20);
    assert.ok(Math.abs(market.distance_from_sma200_pct - 100 * (price / ((19900 + price)/200) - 1)) < 1e-10);
  }
});
test('four research buffers use consecutive sessions and leave production selection pending',()=>{
  const {compareBuffers} = require('./private-market-phase.js');
  assert.deepEqual(compareBuffers('PUBLIC'),{status:'PRIVATE_ONLY'});
  const days=fixture().sessions.slice(0,23);
  const obs=Object.fromEntries(days.map((d,i)=>[d,{status:'ESTIMATED',phase:i<10?'RISING':'FALLING',
    distance_from_sma200_pct:i<10?3:(i===10?-2:-3)}]));
  delete obs[days[11]];
  const {rows,years}=compareBuffers('PRIVATE',days,obs,new Set([days[9],days[22]]));
  assert.equal(rows[10].candidates.SMA_BAND,'RISING');
  assert.equal(rows[20].candidates.TEN_SESSIONS,'RISING');
  assert.equal(rows[21].candidates.TEN_SESSIONS,'FALLING');
  assert.equal(rows[22].confirmed,null);
  assert.equal(years['2025'].TEN_SESSIONS.mean_delay_sessions,9);
  assert.equal(years['2025'].MONTH_END.changes,1);
});
test('rotation replays dated observations without bridging gaps or reading future sessions',()=>{
  const s=fixture(), days=s.sessions.slice(-15), history={rotations:{}};
  for (const [i,day] of days.entries()) {
    history.rotations[day]={session_day:day,as_of:day+'T21:00:00Z',
      status:'ROTATING',current:i<2?'EARLY':'MID'};
  }
  history.rotations[days[1]].as_of=days[2]+'T21:00:00Z';
  history.rotations['2099-01-01']={status:'ROTATING',current:'EARLY'};
  const result=calculate('PRIVATE',s,history).rotation;
  assert.equal(result.session_day,s.session_day);
  assert.equal(result.consecutive_sessions,1);
  assert.deepEqual(result.changes,[{day:s.session_day,from:'MID',to:null,sessions:1,end_reason:'ONGOING'}]);
  assert.deepEqual(result.candidates.TEN_SESSIONS,{leader:'MID',confirmed_day:days[11]});
  assert.equal(result.confirmed,null);
  assert.equal(result.sectors.FINANCIALS.previous_state,'LAGGING');
});
test('distinguish initial, interrupted, completed and ongoing rotation spells',()=>{
  const s=fixture(), days=s.sessions.slice(-8);
  const obs=(day,group)=>({session_day:day,as_of:day+'T21:00:00Z',
    status:group===null?'INDISTINCT':'ROTATING',current:group});
  const rotations={};
  const read=()=>calculate('PRIVATE',s,{rotations}).rotation;
  for(const d of days.slice(2,-1)) rotations[d]=obs(d,null);
  assert.deepEqual([read().consecutive_sessions,read().consecutive_is_lower_bound],[6,true]);
  for(const [i,g] of ['EARLY','MID','MID','LATE','LATE'].entries()) rotations[days[i]]=obs(days[i],g);
  delete rotations[days[5]];
  const r=read();
  assert.deepEqual([r.consecutive_sessions,r.consecutive_is_lower_bound],[2,true]);
  assert.deepEqual(r.changes.map(x=>[x.sessions,x.end_reason]),[[2,'NEXT_CHANGE'],[2,'DATA_GAP']]);
  rotations[days[6]]=obs(days[6],'MID');
  assert.equal(read().consecutive_is_lower_bound,false);
  assert.equal(read().changes.at(-1).end_reason,'ONGOING');
});

test('browser registration preserves other parts and the private calculation contract', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('./private-market-phase.js'), 'utf8');
  const sibling = {};
  const context = vm.createContext({IS2ScopeParts: {sibling}});
  vm.runInContext(source, context);
  vm.runInContext(source, context);
  assert.equal(context.IS2ScopeParts.sibling, sibling);
  assert.deepEqual(Object.keys(context), ['IS2ScopeParts']);
  const browser = context.IS2ScopeParts.privateMarketPhase;
  const forbidden = new Proxy({}, {get() { throw Error('unexpected public input read'); }});
  assert.equal(browser.calculate('PUBLIC', forbidden).status, 'PRIVATE_ONLY');
  const snapshot = fixture();
  snapshot.market[snapshot.session_day].close = 110;
  for (const member of snapshot.members) member.prices[snapshot.session_day].close = 120;
  const result = browser.calculate('PRIVATE', snapshot);
  assert.equal(result.market.phase, 'RISING');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), calculate('PRIVATE', snapshot));
});
