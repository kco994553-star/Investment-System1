'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { axes, load } = require('./stat-radar-values');
const day = '2026-12-05';
const companyId = 'EXAMPLE';
const cells = make => Object.fromEntries(axes.map((axis, i) => [axis, make(i)]));
function fixture() {
  const group = key => ({ key, reason: null, axes: cells(i => ({ value: i, reason: null, n: 5 })) });
  return { companyId, state: 'LIVE', asOf: day, axes: cells(i => ({ value: i, reason: null })),
    comparisons: { same_type: { ...group('quality'), version: 'company-display-type/2026-12-05.3' },
      sector: group('example-sector'), subindustry: { key: null, reason: 'INDUSTRY_UNASSIGNED' } } };
}
const read = row => load({ companyId, readRadar: async key => { assert.equal(key, companyId); return row; } });

test('six ordered company scores; zero, peer mean and per-axis denominator survive', async () => {
  const source = fixture();
  source.state = 'STALE';
  source.axes.v = { value: null, reason: 'PRICE_PHASE_PENDING' };
  source.comparisons.same_type.axes.q = { value: null, reason: 'PEER_COUNT_LT_5', n: 4 };
  const data = await read(source);
  assert.equal(data.state, 'STALE');
  assert.equal(data.asOf, day);
  assert.deepEqual(data.axes.map(row => row.axis), axes);
  assert.equal(data.axes[0].value, 0);
  assert.deepEqual(data.axes[2], { axis: 'v', value: null, reason: 'PRICE_PHASE_PENDING' });
  assert.deepEqual(data.comparisons.same_type.axes[0], { axis: 'q', value: null, reason: 'PEER_COUNT_LT_5', n: 4 });
  assert.deepEqual(data.comparisons.same_type.axes[1], { axis: 'g', value: 1, reason: null, n: 5 });
  assert.equal(data.comparisons.subindustry.axes, null);
});
test('pending type leaves other groups available', async () => {
  const source = fixture();
  source.comparisons.same_type = { key: null, reason: 'TYPE_UNCONFIRMED' };
  const data = await read(source);
  assert.equal(data.comparisons.same_type.reason, 'TYPE_UNCONFIRMED');
  assert.equal(data.comparisons.sector.axes.length, 6);
});
test('different issuer, invalid day, invalid score, wrong type edition and sub-threshold mean fail closed', async () => {
  for (const edit of [
    x => { x.companyId = 'OTHER'; }, x => { x.asOf = '2026-02-30'; },
    x => { x.axes.q.value = Infinity; }, x => { delete x.axes.g; },
    x => { x.comparisons.same_type.version = 'old'; }, x => { x.comparisons.sector.axes.q.n = 4; },
  ]) {
    const source = fixture(); edit(source);
    assert.deepEqual(await read(source), { state: 'UNAVAILABLE', reason: 'RADAR_VIEW_INVALID' });
  }
});
test('explicit coverage states and a rejected read stay distinct; no error text escapes', async () => {
  for (const state of ['NOT_COLLECTED', 'UNAVAILABLE', 'OUT_OF_SCOPE']) {
    assert.deepEqual(await read({ companyId, state, reason: 'EXAMPLE_REASON' }), { state, reason: 'EXAMPLE_REASON' });
  }
  assert.deepEqual(await load({ companyId, readRadar: () => { throw Error('fixture error'); } }),
    { state: 'UNAVAILABLE', reason: 'RADAR_READ_FAILED' });
  assert.deepEqual(await load(null), { state: 'UNAVAILABLE', reason: 'RADAR_VIEW_INVALID' });
});
test('operating market alongside industry, sector and confirmed type; one axis below five stays blank', async () => {
  const record=fixture();
  record.comparisons.market={key:'operating',reason:null,axes:cells(i=>({value:i+2,reason:null,n:503}))};
  record.comparisons.market.axes.relative_strength={value:null,n:4,reason:'PEER_COUNT_LT_5'};
  const {comparisons} = await read(record);
  assert.deepEqual(Object.keys(comparisons),['market','sector','subindustry','same_type']);
  assert.deepEqual(comparisons.market.axes[0],{axis:'q',value:2,reason:null,n:503});
  assert.equal(comparisons.market.axes[5].reason,'PEER_COUNT_LT_5');
  assert.equal(comparisons.subindustry.reason,'INDUSTRY_UNASSIGNED');
  record.comparisons.market.key='SPY';
  assert.equal((await read(record)).state,'UNAVAILABLE');
  delete record.comparisons.market;
  assert.equal((await read(record)).comparisons.market.reason,'MARKET_COMPARISON_PENDING');
});

test('display four named lines, keep per-axis median and matched n separate from legacy averages',async()=>{
  const r=fixture(), reg=(key,name) => ({
    key,reason:null,axes:cells(()=>({n:5,value:40,reason:null})),
    median:{name,members:7,axes:cells(()=>({n:5,value:12,reason:null}))}
  });
  r.companyName='예시 회사'; r.comparisons.market=reg('operating','운영 시장');
  r.comparisons.sector=reg('sector-a','정보기술'); r.comparisons.subindustry=reg('sub-a','소프트웨어');
  for(const cells of [r.comparisons.subindustry.axes,r.comparisons.subindustry.median.axes]){
    cells.relative_strength={n:4,value:null,reason:'PEER_COUNT_LT_5'};
  }
  const result=await read(r);
  assert.deepEqual(result.lines.map(x=>[x.scope,x.name,x.members,x.statistic]),[
    ['company','예시 회사',1,'COMPANY'],['market','운영 시장',7,'MEDIAN'],
    ['sector','정보기술',7,'MEDIAN'],['subindustry','소프트웨어',7,'MEDIAN']
  ]);
  assert.deepEqual(result.lines[3].axes[5],{axis:'relative_strength',n:4,value:null,reason:'PEER_COUNT_LT_5'});
  assert.equal(result.lines[1].axes[0].value,12);
  assert.equal(result.comparisons.market.axes[0].value,40);
  assert.equal(result.comparisons.same_type.key,'quality');
  r.comparisons.market.median.axes.q.n=6;
  assert.equal((await read(r)).state,'UNAVAILABLE');
});
test('legacy means do not become median lines and unknown industry retains its reason',async()=>{
  const r=fixture();
  const result=await read(r);
  assert.equal(result.lines[1].reason,'MARKET_COMPARISON_PENDING');
  assert.equal(result.lines[2].reason,'MEDIAN_NOT_PUBLISHED');
  assert.equal(result.lines[2].axes,null);
  assert.equal(result.lines[3].reason,'INDUSTRY_UNASSIGNED');
  assert.ok(result.comparisons.sector.axes);
});
