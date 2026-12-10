import test from 'node:test';
import assert from 'node:assert/strict';
import portfolio from './portfolio.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const {load} = portfolio;
import {example} from './synthetic-example.mjs';

test('account shape, KRW denominator, FX, weighted scores and producer comparison', async () => {
  const view = example(), input = JSON.stringify(view.account);
  const got = await load(view);
  assert.equal(got.state, 'AVAILABLE');
  assert.equal(got.denominator, 30);
  assert.deepEqual(got.holdings.map(h => h.weight), [2 / 3, 1 / 3]);
  assert.equal(got.analysis.scores.total.value, 20);
  assert.deepEqual(got.analysis.sectors[0].industries[0].holdings[0].same_type.total, {value:25,n:5,reason:null});
  assert.equal(JSON.stringify(view.account), input);
  assert.doesNotMatch(JSON.stringify(got), /rows_sha256|quantity|average_cost|security_reference/);
});
test('unmapped holdings and missing axes retain their weights', async () => {
  const v = example();
  v.pack.companies.rows.pop();
  v.pack.companies.rows[0][8] = null;
  const got = await load(v);
  assert.equal(got.denominator, 30);
  assert.equal(got.analysis.scores.total.value, null);
  assert.equal(got.analysis.scores.total.missing_weight, 1 / 3);
  assert.equal(got.analysis.scores.g.missing_weight, 1);
  assert.equal(got.analysis.sectors.at(-1).industries[0].holdings[0].status, 'outside_operating');
});
test('missing market inputs preserve holdings with null weights and a reason', async () => {
  for (const [field, reason] of [['fx','FX_NOT_AVAILABLE'],['quotes','MISSING_QUOTES']]) {
    const v = example();
    v.market[field] = [];
    const got = await load(v);
    assert.equal(got.reason, reason);
    assert.equal(got.denominator, null);
    assert.deepEqual(got.holdings.map(h => h.weight), [null, null]);
  }
});
test('invalid owner, row digest, lineage or input cannot produce values', async () => {
  const changes = [v => v.account.owner.role = 'OTHER', v => v.account.rows_sha256 = '0'.repeat(64),
    v => v.account.target_root_sha256 = '1'.repeat(64), v => v.account.unknown = true];
  for (const change of changes) {
    const v = example(); change(v); const result = await load(v);
    assert.equal(result.state, 'NOT_AVAILABLE'); assert.equal(result.holdings, undefined);
  }
  assert.equal((await load({account:null})).reason, 'NO_ACTUAL');
});
test('insufficient, unconfirmed and stale comparison inputs are distinct', async () => {
  const v = example(), item = v.comparisons.companies['test:0'];
  const read = async () => (await load(v)).analysis.sectors[0].industries[0].holdings[0].same_type.total;
  item.axes.total.n = 4;
  assert.deepEqual(await read(), {value:null,n:4,reason:'PEER_COUNT_LT_5'});
  item.confirmed_type = null;
  assert.equal((await read()).reason, 'TYPE_UNCONFIRMED');
  v.comparisons.evaluation_day = '2025-01-01';
  assert.equal((await read()).reason, 'COMPARISON_PENDING');
});
test('holdings still available if generation or pack is absent or mismatched', async () => {
  for (const change of [v => v.generationId = 'other', v => v.pack = null]) {
    const v = example(); change(v); const r = await load(v);
    assert.equal(r.denominator, 30); assert.equal(r.analysis.reason, 'OPERATING_PACK_MISMATCH');
  }
});

test('classic script registers beside other screen parts and accepts an empty account', async () => {
  const context = vm.createContext({IS2ScopeParts: {existing: 1}});
  vm.runInContext(readFileSync(new URL('./portfolio.js', import.meta.url), 'utf8'), context);
  assert.equal(context.IS2ScopeParts.existing, 1);
  assert.equal(typeof context.IS2ScopeParts.portfolio.load, 'function');
  assert.equal((await context.IS2ScopeParts.portfolio.load({account:null})).reason, 'NO_ACTUAL');
});

test('market, sector and industry use distinct producer axes and issuer counts', async () => {
  const view = example();
  const read = async () => (await load(view)).analysis.sectors[0].industries[0].holdings[0];
  const holding = await read();
  for (const [name, n, value] of [['market',15,36],['sector',8,30],['industry',5,20],['same_type',5,25]]) {
    assert.deepEqual(holding[name].total, {n, value, reason:null});
    assert.deepEqual(holding[name].g, {n:0, value:null, reason:'COMPARISON_PENDING'});
  }
  const entry = view.comparisons.companies['test:0'];
  entry.market.axes.q = {n: 0, value: 0};
  entry.sector.axes.total.n = 4;
  entry.industry.axes.g = {n:5, value:0};
  const modified = await read();
  assert.deepEqual(modified.market.q, {n:0, value:null, reason:'PEER_COUNT_LT_5'});
  assert.deepEqual(modified.sector.total, {n:4, value:null, reason:'PEER_COUNT_LT_5'});
  assert.deepEqual(modified.industry.g, {n:5, value:0, reason:null});
});
test('scope identity, type version, missing groups and generation remain independent', async () => {
  const view = example();
  const read = async () => (await load(view)).analysis.sectors[0].industries[0].holdings[0];
  const entry = view.comparisons.companies['test:0'];
  entry.sector.sector_id = 'other'; entry.market.population_id = 'candidate';
  view.comparisons.type_version = 'old';
  let row = await read();
  assert.equal(row.market.total.reason, 'POPULATION_MISMATCH');
  assert.equal(row.sector.total.reason, 'CLASSIFICATION_MISMATCH');
  assert.equal(row.industry.total.value, 20);
  assert.equal(row.same_type.total.reason, 'COMPARISON_PENDING');
  view.comparisons.generation_id = 'old'; row = await read();
  for (const key of ['market','sector','industry','same_type']) assert.equal(row[key].total.reason, 'COMPARISON_PENDING');
  const item = view.pack.companies.rows[0];
  item[4] = null; item[5] = 'sector_only'; row = await read();
  assert.equal(row.industry.total.reason, 'CLASSIFICATION_UNAVAILABLE');
});

test('classic script calculates the same complete portfolio without an injected ES module', async () => {
  const context = vm.createContext({crypto: globalThis.crypto, TextEncoder});
  vm.runInContext(readFileSync(new URL('./portfolio.js', import.meta.url), 'utf8'), context);
  const view = example();
  const expected = await load(view);
  assert.equal(expected.analysis.state, 'AVAILABLE');
  delete view.devicePortfolioWeights;
  assert.deepEqual(await load(view), expected);
  const input = {ram: {state: 'AVAILABLE', rows: expected.holdings},
    pack: {...view.pack, schema: 'screen-population-pack/1'}, identityCompanies: view.identityCompanies,
    generationId: view.generationId, evaluationDay: view.evaluationDay};
  const actual = context.IS2ScopeParts.portfolio.devicePortfolioWeights(input);
  assert.equal(actual.state, 'AVAILABLE');
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), example().devicePortfolioWeights(input));
});
