'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {load, company} = require('./company-financial-charts.js');

function fixture() {
  const issuer_id = '0000000001', as_of = '2026-04-16T00:00:00Z';
  const fiscal_period = {start:'2026-01-01', end:'2026-03-31'};
  const sample = {issuer_id, guidance_id:'g1', revision_of:null, metric:'revenue', fiscal_period,
    scope:'consolidated', basis:'GAAP', unit:'million', currency:'USD', issued_at:'2026-02-10T14:00:00Z',
    point:null, low:90, high:100, actual:100, actual_published_at:'2026-04-15T20:05:00Z', as_of,
    evidence_refs:{guidance:'s1',actual:'s2'}, match_status:'WITHIN', reason:null};
  const trend = {metric:'fcf', frequency:'FQ', fiscal_period, scope:'consolidated', unit:'million', currency:'USD',
    value:0, reason:null, period_basis:'FQ', evidence_refs:[{accession:'synthetic',sha256:'b'.repeat(64),published_at:sample.actual_published_at}]};
  return {schema:'company-financial-charts/1', population_id:'operating', population_version:'fixture',
    roster_day:'2026-04-16', roster_sha256:'a'.repeat(64), as_of,
    population:{population_id:'operating', population_version:'fixture', roster_day:'2026-04-16',
      roster_sha256:'a'.repeat(64), member_count:1},
    issuers:[{issuer_id, trends:{status:'READY',reason:null,rows:[trend]},
      guidance:{status:'READY',reason:null,rows:[sample]}}]};
}
const read = doc => load({fetch:async (name,options) => {
  assert.equal(name,'company-financial-charts.json'); assert.equal(options.credentials,'omit');
  return Response.json(doc);
}});
test('zero, an inclusive boundary and an uncollected section remain distinct', async () => {
  const doc = fixture();
  const row = company(await read(doc),doc.issuers[0].issuer_id);
  assert.equal(row.trends.rows[0].value,0);
  assert.equal(row.guidance.rows[0].match_status,'WITHIN');
  doc.issuers[0].guidance = {status:'NOT_COLLECTED',reason:'AI_EXTRACTION_PENDING',rows:[]};
  assert.equal(company(await read(doc),doc.issuers[0].issuer_id).guidance.status,'NOT_COLLECTED');
  assert.equal(company(await read(doc),'0000000002').status,'OUT_OF_SCOPE');
  assert.equal(company(null,'0000000002').status,'UNAVAILABLE');
});
test('null trend with reason and the TTM label on quarterly ROIC', async () => {
  const doc = fixture(), row=doc.issuers[0].trends.rows[0];
  Object.assign(row,{metric:'roic',value:null,reason:'INSUFFICIENT_CAPITAL_HISTORY',period_basis:'TTM'});
  assert.ok(await read(doc));
  row.period_basis='FQ'; assert.equal(await read(doc),null);
});
test('rejects future facts and mismatched issuer, duplicate issuer, inconsistent match',async () => {
  const changes=[
    d=>{d.issuers[0].guidance.rows[0].actual_published_at='2026-04-17T00:00:00Z';},
    d=>{d.issuers[0].guidance.rows[0].actual_published_at='2026-02-08T00:00:00Z';},
    d=>{d.issuers[0].guidance.rows[0].issuer_id='0000000002';},
    d=>{d.issuers.push(d.issuers[0]);},
    d=>{d.issuers[0].guidance.rows[0].actual=101;},
    d=>{d.issuers[0].trends.rows[0].evidence_refs[0].published_at='2026-04-17T00:00:00Z';}
  ];
  for (const change of changes) { const doc=fixture(); change(doc); assert.equal(await read(doc),null); }
});
test('unpublished actual stays null, negative point forecast is preserved',async () => {
  const d=fixture(), r=d.issuers[0].guidance.rows[0];
  Object.assign(r,{point:-1,low:null,high:null,actual:null,actual_published_at:null,match_status:'PENDING_ACTUAL',reason:'NOT_PUBLIC_AS_OF'});
  r.evidence_refs.actual=null; assert.ok(await read(d));
  r.actual=0; assert.equal(await read(d),null);
});
test('failed, over-budget, broken UTF-8 and malformed responses return null',async () => {
  for(const response of [new Response('',{status:404}),new Response('bad'),new Response(new Uint8Array(1800001)),new Response(Uint8Array.of(255))]) {
    assert.equal(await load({fetch:async()=>response}),null);
  }
  assert.equal(await load({fetch:async()=>{throw Error('offline');}}),null);
});

function withGrowth() {
  const d = fixture();
  delete d.population;
  const issuer = d.issuers[0];
  for (let i = 2; i <= 8; i++) {
    d.issuers.push({...issuer, issuer_id:String(i).padStart(10,'0'), guidance:{status:'NOT_COLLECTED',reason:'PENDING',rows:[]}});
  }
  const c = (key, n, median, mean) => ({key, n, eligible:n,
    mean, median, reason:n < 5 ? 'PEER_COUNT_LT_5' : null});
  issuer.growth = {status:'READY', reason:null, rows:['revenue','diluted_eps','operating_income','fcf'].map(metric => ({
    metric, value:0, reason:null, source:'SEC_FY_CAGR_3Y', valuation_date:d.roster_day, type_version:'company-display-type/2026-12-05.3',
    comparisons:{subindustry:c('fixture-industry',4,null,null), sector:c('fixture-sector',5,-10,4),
      market:c('operating',7,0,3), same_type:c('quality',5,4,90)}
  }))};
  return d;
}
test('four SEC growth metrics retain separate sector, industry, market and confirmed-type cohorts', async () => {
  const d=withGrowth(), g=company(await read(d),d.issuers[0].issuer_id).growth;
  assert.deepEqual(g.rows.map(r=>r.metric),['revenue','diluted_eps','operating_income','fcf']);
  assert.deepEqual(Object.values(g.rows[0].comparisons).map(c=>[c.value,c.n]),[[null,4],[-10,5],[0,7],[4,5]]);
  assert.equal(company(await read(d),d.issuers[1].issuer_id).growth.reason,'GROWTH_COMPARISON_PENDING');
});
test('public growth rejects a price-based comparison, a wrong scope, denominator or period, and an extra field',async () => {
  for (const edit of [r=>{r.source='PRICE_CAGR';},r=>{r.comparisons.same_type.key='value';},
    r=>{r.comparisons.market.key='SPY';},r=>{r.comparisons.market.eligible=8;},
    r=>{r.comparisons.subindustry.mean=1;},r=>{r.valuation_date='2026-04-15';},r=>{r.price=5;},
    r=>{r.comparisons.market.raw=5;}]) {
    const d=withGrowth(); edit(d.issuers[0].growth.rows[0]); assert.equal(await read(d),null);
  }
  const d=withGrowth();
  d.issuers[0].growth.rows[0].comparisons.same_type = {
    key:null,median:null,mean:null,n:null,eligible:null,reason:'PRIVATE_ONLY'
  };
  assert.equal(company(await read(d),d.issuers[0].issuer_id).growth.rows[0].comparisons.same_type.reason,'PRIVATE_ONLY');
});

test('one growth statistic applies to all cohorts and metrics, including a skewed same-type cohort',async () => {
  const d=withGrowth(), parsed=await read(d), id=d.issuers[0].issuer_id;
  for (const [stat, expected] of [['MEAN',[null,4,3,90]],['MEDIAN',[null,-10,0,4]]]) {
    const growth=company(parsed,id,stat).growth;
    for (const row of growth.rows) {
      assert.deepEqual(Object.values(row.comparisons).map(c=>[c.statistic,c.value]),expected.map(value=>[stat,value]));
    }
  }
  assert.equal(company(parsed,id).growth.statistic,'MEDIAN');
  assert.equal(company(parsed,id,'INVALID').status,'UNAVAILABLE');
  delete d.issuers[0].growth.rows[0].comparisons.market.median;
  assert.equal(await read(d),null);
});

function withAnnual() {
  const doc = withGrowth(), issuer=doc.issuers[0];
  for (const row of issuer.growth.rows) {
    const line = (key,name,values,n) => ({key,name,points:values.map((value,i) => ({
      n,value,period_end:value===null?null:(2022+i)+'-12-30',reason:value===null?'PEER_COUNT_LT_5':null,known_at:value===null?null:(2022+i)+'-12-31T22:00:00Z'
    }))});
    row.annual={years:[2022,2023,2024,2025],lines:{
      company:line(issuer.issuer_id,'합성 회사',[100,0,-4,100],1),
      subindustry:line('fixture-industry','합성 하위 산업',[null,null,null,null],4),
      sector:line('fixture-sector','합성 섹터',[100,103,94,98],5),
      market:line('operating','운영 시장',[100,97,103,104],7)}};
  }
  return doc;
}
test('four annual indexed lines retain names, signed intermediate values, counts and matched median CAGR',async()=>{
  const doc=withAnnual(), id=doc.issuers[0].issuer_id, api=require('./company-financial-charts.js');
  const chart=api.annualGrowth(await read(doc),id);
  assert.equal(chart.rows.length,4);
  for(const row of chart.rows) {
    assert.deepEqual(row.years,[2022,2023,2024,2025]);
    assert.deepEqual(row.lines.map(x=>x.scope),['company','subindustry','sector','market']);
    assert.deepEqual(row.lines.map(x=>[x.name,x.cagr,x.cagrN]),[['합성 회사',0,1],['합성 하위 산업',null,4],['합성 섹터',-10,5],['운영 시장',0,7]]);
    assert.deepEqual(row.lines[0].points.map(x=>x.value),[100,0,-4,100]);
    assert.deepEqual(row.lines[1].points.map(x=>[x.n,x.reason]),Array(4).fill([4,'PEER_COUNT_LT_5']));
  }
  assert.equal(api.annualGrowth(await read(withGrowth()),id).rows[0].reason,'ANNUAL_GROWTH_PENDING');
});
test('annual points reject future source evidence, invalid membership, fiscal gaps and invented baselines',async()=>{
  for(const edit of [a=>{a.years[2]++;},a=>{a.lines.market.points[1].known_at='2026-04-16T00:01:00Z';},
    a=>{a.lines.company.points[0].value=-100;},a=>{a.lines.sector.key='other';},a=>{a.lines.market.name='';},
    a=>{a.lines.sector.points[2].n=4;},a=>{a.lines.sector.points[2].known_at='2000-01-01T00:00:00Z';},
    a=>{a.lines.company.points[0]={value:null,n:0,reason:'NONPOSITIVE_BASE',known_at:null,period_end:null};}]) {
    const doc=withAnnual(); edit(doc.issuers[0].growth.rows[0].annual); assert.equal(await read(doc),null);
  }
  const doc=withAnnual(), line=doc.issuers[0].growth.rows[0].annual.lines.company;
  line.points=line.points.map(()=>({value:null,n:0,reason:'NONPOSITIVE_BASE',known_at:null,period_end:null}));
  assert.ok(await read(doc));
});

function singleChart() {
  const {payloadV2} = require('../../../../tools/financial_charts_fixture.js');
  const whole = withGrowth();
  const doc = payloadV2(whole.issuers[0].issuer_id);
  doc.issuers = doc.issuers.slice(0, 1);
  doc.roster_day = whole.roster_day;
  doc.population_id = 'operating';
  doc.issuers[0].growth = whole.issuers[0].growth;
  for (const row of doc.issuers[0].growth.rows) row.comparisons.market.eligible = 8;
  const {population_id, population_version, roster_day, roster_sha256} = doc;
  doc.population = {population_id, population_version, roster_day, roster_sha256, member_count:9};
  return doc;
}

test('a single schema 2 issuer uses the pinned roster for peers', async () => {
  const d = singleChart();
  const result = await read(d);
  assert.ok(result);
  assert.equal(company(result, d.issuers[0].issuer_id).growth.status, 'READY');
  d.population.member_count = 8;
  assert.equal(await read(d), null);
  d.population.member_count = 2048;
  assert.ok(await read(d));
  const groups = d.issuers[0].growth.rows[0].comparisons;
  groups.sector.eligible = 9;
  assert.equal(await read(d), null);
  groups.sector.eligible = groups.sector.n - 1;
  assert.equal(await read(d), null);
});

test('single issuer requires the exact roster header and a bounded count', async () => {
  for (const k of Object.keys(singleChart().population)) {
    const d = singleChart();
    delete d.population[k];
    assert.equal(await read(d), null, k);
    if (k !== 'member_count') {
      d.population[k] = 'different';
      assert.equal(await read(d), null, k);
    }
  }
  for (const count of [0, -1, 1.5, '9', true, null, 2049, Number.MAX_SAFE_INTEGER + 1]) {
    const d = fixture();
    d.population.member_count = count;
    assert.equal(await read(d), null);
  }
  for (const population of [undefined, null, {...singleChart().population, extra:1}]) {
    const d = singleChart();
    d.population = population;
    assert.equal(await read(d), null);
  }
  const d = fixture();
  delete d.population;
  assert.equal(await read(d), null);
});

test('whole files cannot increase peer capacity by adding a population block', async () => {
  const d = withGrowth();
  assert.ok(await read(d));
  d.issuers[0].growth.rows[0].comparisons.market.eligible = d.issuers.length;
  assert.equal(await read(d), null);
  d.population = {...fixture().population, member_count:2048};
  assert.equal(await read(d), null);
});
