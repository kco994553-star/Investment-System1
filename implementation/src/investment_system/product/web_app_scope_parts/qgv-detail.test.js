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
  assert.deepEqual(requests, ['qgv-official.json','sec-qgv2.json']);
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
