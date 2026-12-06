'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const official = require('../web_assets/qgv-official.js');
const sec = require('../web_assets/sec-qgv2.js');
const part = require('./qgv-detail.js');
const fixtures = '../../../../tests/fixtures/';
const publication = JSON.parse(require(fixtures + 'qgv_official_vectors_v1.json').base_text);
const template = require(fixtures + 'sec_qgv2_vectors_v1.json').base;
const codes = require('../../universe/universe_codes_v1.json');
const records = Object.fromEntries(codes.map(code => [code, template.records[code] ?? sec.emptyRecord()]));
const raw = JSON.stringify({ ...template, records });

function example({ source = raw, status = 200, failure = false } = {}) {
  const pub = structuredClone(publication);
  pub.inputs[0].sha256 = createHash('sha256').update(raw).digest('hex');
  const requests = [];
  const view = { QgvOfficial: official, SecQgv2: sec, async fetch(name, options) {
    requests.push(name);
    assert.equal(options.credentials, 'omit');
    if (failure) throw Error('offline');
    return name === official.FILENAME ? new Response(JSON.stringify(pub)) : new Response(source, { status });
  } };
  return { requests, view };
}

test('synthetic publication and pinned raw file, general and financial profiles', async () => {
  const { view, requests } = example();
  const result = await part.load(view);
  const key = 'NASDAQ:ABNB', company = result.company(key);
  const factor = company.factors.find(f => f.id === 'q_profitability');
  assert.equal(factor.score, publication.rows[key].factors.q_profitability.score);
  assert.deepEqual(factor.metrics.map(x => x.id), ['roic', 'gross_profit_to_assets']);
  assert.equal(factor.metrics[0].value, JSON.parse(raw).records[key].metrics.roic);
  assert.ok(['LIVE','STALE'].includes(factor.metrics[0].state));
  assert.equal(company.factors.find(f => f.id === 'v_earnings_yield').state, 'RAW_NOT_PUBLIC');
  assert.equal(result.company('NASDAQ:AEP').factors.find(f => f.id === 'q_earnings_quality').state, 'NOT_APPLICABLE_PROFILE');
  assert.equal(result.company('TARGET:amd').state, 'OUTSIDE_SCOPE');
  assert.equal(result.company('toString').state, 'OUTSIDE_SCOPE');
  assert.equal(result.company('BATS:CBOE').sourceState, 'NOT_AVAILABLE');
  assert.deepEqual(requests, ['qgv-official.json','sec-qgv2-official.json']);
});

test('unpublished, mismatched or failed SEC input preserves published scores and suppresses raw values', async () => {
  for (const [options, reason] of [[{ status: 404 }, 'SOURCE_NOT_PUBLISHED'],
    [{ source: raw + '\n' }, 'SOURCE_VERSION_DIFFERS'], [{ status: 503 }, 'SOURCE_UNAVAILABLE']]) {
    const result = await part.load(example(options).view);
    const key = 'NASDAQ:ABNB', company = result.company(key);
    assert.equal(company.sourceState, reason);
    const f = company.factors.find(f => f.id === 'q_profitability');
    assert.equal(f.score, publication.rows[key].factors.q_profitability.score);
    assert.deepEqual(f.metrics, []);
  }
});
test('unreadable official publication and confirmed 404 remain distinct', async () => {
  assert.equal((await part.load(example({ failure: true }).view)).state, 'UNAVAILABLE');
  assert.equal((await part.load({ QgvOfficial: official, fetch: async () => new Response(null,{status:404}) })).state, 'NOT_COLLECTED');
});

test('inventory exposes each validated SEC field, official inputs and personal display selection separately', async () => {
  const {view} = example();
  const result = await part.load(view);
  const factors = result.inventory('NASDAQ:ABNB', {q_profitability: ['roic_avg_3y']}).factors;
  for (const factor of factors) for (const option of factor.options) assert.ok(option.label, option.id);
  assert.equal(result.detail("NASDAQ:ABNB","g_consistency","revenue_volatility_5y_rank_pct").metric.label, "5년 매출 성장률 변동성 백분위");
  const options = factors.flatMap(f => f.options);
  const fields = new Set(options.filter(x => ['FACTOR_INPUT','DESCRIPTOR'].includes(x.role)).map(x => x.id));
  assert.deepEqual(fields, new Set([...sec.METRIC_KEYS,...Object.keys(sec.EXTRA_METRICS)]));
  const roic = options.find(x => x.id === 'roic');
  assert.equal(roic.selected, false);
  assert.equal(roic.officialInput, true);
  assert.equal(roic.score, null);
  assert.equal(options.find(x => x.id === 'roic_avg_3y').selected, true);
  assert.equal(options.find(x => x.id === 'roe').reason, 'NOT_APPLICABLE_PROFILE');
  assert.equal(options.find(x => x.id === 'per').reason, 'PUBLIC_MULTIPLE_NOT_PUBLISHED');
  assert.equal(result.detail('NASDAQ:ABNB','v_earnings_yield','per').groups.market.reason, 'PUBLIC_MULTIPLE_NOT_PUBLISHED');
  assert.equal(result.detail('NASDAQ:ABNB','q_profitability','ebit_estimated_fiscal_years').groups.market.reason, 'NON_NUMERIC_METADATA');
});

test('detail resolves visible group names, means, medians and counts independently with no further requests', async () => {
  const {view, requests} = example();
  const {payload} = await official.load(view);
  const keys = Object.keys(records).filter(k => records[k].profile === 'GENERAL' && Number.isFinite(records[k].metrics.roic));
  const five = keys.slice(0,5);
  const byCompany = Object.fromEntries(five.map((k,i) => [k, {sector:{id:'s',name:'합성 섹터'},
    industry: i < 4 ? {id:'i',name:'합성 산업'} : null}]));
  const snapshot = {publicationId:payload.publication_id, evaluationDay:payload.times.price_basis_date, version:'fixture-1',byCompany};
  const result = await part.load(view,{publication:payload,classification:snapshot});
  const detail = result.detail(five[0],'q_profitability','roic');
  const values = five.map(k=>records[k].metrics.roic).sort((a,b)=>a-b);
  assert.equal(detail.groups.sector.validCount,5);
  assert.equal(detail.groups.sector.name,'합성 섹터');
  assert.equal(detail.groups.sector.median,values[2]);
  assert.ok(Math.abs(detail.groups.sector.mean-values.reduce((a,b)=>a+b)/5)<1e-12);
  assert.equal(detail.groups.sector.members.length,5);
  assert.equal(detail.groups.industry.validCount,4);
  assert.equal(detail.groups.industry.reason,'FEWER_THAN_5_VALID');
  assert.ok(detail.groups.market.validCount >= 5);
  assert.ok(detail.groups.market.members.every(m=>!m.companyId.startsWith('TARGET:')));
  assert.deepEqual(requests, ['qgv-official.json','sec-qgv2-official.json']);
  assert.equal(result.detail(five[0],'q_profitability','toString').state,'UNKNOWN_METRIC');
  const stale=await part.load(view,{publication:payload,classification:{...snapshot,evaluationDay:'1900-01-01'}});
  assert.equal(stale.detail(five[0],'q_profitability','roic').groups.sector.reason,'CLASSIFICATION_MISSING');
  assert.equal((await part.load(view,{publication:{}})).state,'UNAVAILABLE');
});

test('private RAM adapter isolates generations and each comparison group', () => {
  const expected = {boundary:'SYNTHETIC',publicationId:'verified-generation',priceDay:'2026-12-03'};
  const rows = Array.from({length:6}, (_,i)=>({...expected,companyId:'EXAMPLE:'+i,
    sector:{id:'s',name:'합성'},industry:i===0?null:{id:'i',name:'합성산업'},
    metrics:{per:i===5?{value:null,reason:'NEGATIVE_EARNINGS'}:{value:i,reason:null}}}));
  const snapshot = {...expected,priceSource:'SYNTHETIC',rows};
  const run = snap=>part.privateDetail(snap,expected,'EXAMPLE:0','v_earnings_yield','per');
  const result=run(snapshot);
  assert.equal(result.metric.value,0);
  assert.equal(result.groups.market.validCount,5);
  assert.equal(result.groups.market.median,2);
  assert.equal(result.groups.sector.mean,2);
  assert.equal(result.groups.industry.reason,'CLASSIFICATION_MISSING');
  assert.equal(run({...snapshot,priceSource:'KIS'}).state,'PRIVATE_SOURCE_UNAVAILABLE');
  assert.equal(run({...snapshot,rows:[{...rows[0],priceDay:'2026-12-02'}]}).state,'PRIVATE_SOURCE_UNAVAILABLE');
  assert.equal(run({...snapshot,rows:[...rows,rows[0]]}).state,'PRIVATE_SOURCE_UNAVAILABLE');
  assert.equal(run({...snapshot,publicationId:'stale'}).state,'PRIVATE_SOURCE_UNAVAILABLE');
});

test('verified owner view accepts the #702 decimal-string producer and percent units', () => {
  const expected={boundary:'OWNER_PRIVATE',publicationId:'fixture-only',priceDay:'2026-12-03',cutoff:'2026-12-03T21:00:00Z'};
  const producer={schema:'valuation-multiple-view/1',audience:'PRIVATE',price_source:'KIS',price_day:expected.priceDay,
    cutoff:expected.cutoff,metrics:{dividend_yield:{value:'2.50',unit:'percent',reason:null}}};
  const run = multipleView => part.privateDetail({...expected,priceSource:'KIS',rows:[{...expected,
    companyId:'EXAMPLE:0',sector:null,industry:null,metrics:{},multipleView}]},expected,
    'EXAMPLE:0','shareholder_return','dividend_yield');
  assert.equal(run(producer).metric.value,2.5);
  assert.equal(run(producer).metric.unit,'PERCENT');
  for(const change of [{audience:'PUBLIC'},{cutoff:'stale'},{price_day:'2026-12-02'}])
    assert.equal(run({...producer,...change}).state,'PRIVATE_SOURCE_UNAVAILABLE');
});
