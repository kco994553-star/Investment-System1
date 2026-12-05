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
