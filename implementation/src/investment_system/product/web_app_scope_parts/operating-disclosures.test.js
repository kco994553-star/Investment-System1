'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { filename, load, select } = require('./operating-disclosures.js');

function sample(size = 504) {
  const cik = '0000000001', asOf = '2026-12-05T23:00:00Z';
  function filing(n, amended = false) {
    const accession = '0000000099-26-' + String(n).padStart(6, '0');
    const url = 'https://www.sec.gov/Archives/edgar/data/1/' + accession.replaceAll('-', '') + '/' + accession + '-index.htm';
    return [cik, accession, amended ? '8-K/A' : '8-K', '2026-09-06', '2026-09-06T21:00:00Z',
      null, ['2.02'], 'RESULTS', amended ? '0000000099-26-000001' : null, url];
  }
  return {
    schema: 'sec-disclosures-operating/1', as_of: asOf, roster_as_of: '2026-12-05', roster_sha256: 'a'.repeat(64), window_days: 90, roster_size: size,
    security_columns: ['security_key','issuer_cik','reason'],
    securities: Array.from({ length: size }, (_, i) => ['TEST:S' + i, i < 2 ? cik : i === 2 ? '0000000002' : null, i > 2 ? 'CIK_UNKNOWN' : null]),
    issuer_columns: ['issuer_cik','state','reason','acquired_at','eligible_count','omitted_count'],
    issuers: [[cik,'LIVE',null,asOf,3,1],['0000000002','LIVE',null,asOf,0,0]],
    event_columns: ['issuer_cik','accession','form','filing_date','accepted_at','event_date','items','classification','amends','filing_url'],
    events: [filing(2, true),filing(1)]
  };
}
const read = (data, pin = null) => load({ fetch: async (name, options) => {
  assert.equal(name, filename);
  assert.equal(options.credentials, 'omit');
  return new Response(JSON.stringify(data));
} }, pin);

test('dual class, actual zero, unknown CIK, outside coverage, retained and omitted counts', async () => {
  const data = await read(sample());
  assert.ok(data);
  const first = select(data, 'TEST:S0');
  assert.deepEqual(first, select(data, 'TEST:S1'));
  assert.deepEqual([first.count, first.events.length, first.eventCount, first.omitted], [3,2,1,1]);
  assert.equal(select(data).events.length, 2);
  assert.equal(select(data).state, 'PARTIAL');
  assert.equal(select(data, 'TEST:S2').count, 0);
  assert.equal(select(data, 'TEST:S3').reason, 'CIK_UNKNOWN');
  assert.equal(select(data, 'TEST:MISS').state, 'OUT_OF_SCOPE');
});
test('confirmed earnings uses the matching original only, amendment survives missing original', async () => {
  const doc = sample(), data = await read(doc), orig = doc.events[1];
  const window = { confirmed_earnings_date:'2026-09-06', earnings_confirmation: { basis:'SEC_8K_ITEM_2_02', accession:orig[1], accepted_at:orig[4] } };
  const get = (cik, record) => select(data,'TEST:S0',30,new Map([[cik,record]])).events.map(e => e.earningsDate);
  assert.deepEqual(get(orig[0], window), [null,'2026-09-06']);
  assert.deepEqual(get('0000000002', window), [null,null]);
  doc.events.pop(); doc.issuers[0][5]++;
  assert.equal(select(await read(doc),'TEST:S0').eventCount, 1);
  doc.events[0][8] = null;
  assert.equal(select(await read(doc),'TEST:S0').unresolvedAmendments, 1);
});
test('source failed with prior rows, never collected, delayed past 48 hours', async () => {
  const doc = sample();
  doc.issuers[0][1] = 'SOURCE_FAILED'; doc.issuers[0][2] = 'UPSTREAM_ERROR';
  doc.issuers[1] = ['0000000002','NOT_COLLECTED','NO_RECEIPT',null,null,null];
  const failed = await read(doc);
  assert.equal(select(failed,'TEST:S0').events.length,2);
  assert.equal(select(failed,'TEST:S0').count,null);
  assert.equal(select(failed,'TEST:S2').state,'NOT_COLLECTED');
  doc.issuers[0][1] = 'STALE'; doc.issuers[0][2] = 'RECEIPT_DELAY';
  doc.issuers[0][3] = '2026-12-03T23:00:00Z';
  assert.equal(await read(doc),null);
  doc.issuers[0][3] = '2026-12-03T22:59:59Z';
  assert.equal(select(await read(doc),'TEST:S0').state,'STALE');
});
test('invalid structure, reconciliation, dates, unsafe URLs and oversized files fail closed', async () => {
  for (const mutate of [p=>p.events.reverse(),p=>p.events[0][9]+='?x',p=>p.events[0][3]='2026-09-05',
    p=>p.events[0][4]='2026-12-05T23:00:01Z',p=>p.events[0][5]='2026-09-07',p=>p.securities.pop(),
    p=>p.events.push(p.events[1]),p=>p.issuers[0][4]=99,p=>p.events[0][7]='OTHER',p=>p.issuers.pop()]) {
    const doc = sample(); mutate(doc); assert.equal(await read(doc),null);
  }
  assert.equal(await load({fetch:async()=>new Response(' '.repeat(1800001))}),null);
  assert.equal(await load({fetch:async()=>new Response('{}',{status:404})}),null);
  assert.equal(await load({fetch:async()=>{throw new Error('offline');}}),null);
  assert.equal(select(null,'TEST:MISS').reason,'FILE_UNAVAILABLE');
});
test('valid 20 per issuer, 21 per issuer refused, file-wide 3001 refused', async () => {
  const doc = sample();
  const original = doc.events[1];
  function many(n) {
    return Array.from({length:n}, (_, i) => {
      const row=[...original], accession='0000000099-26-'+String(n-i).padStart(6,'0');
      row[1]=accession;
      row[9]='https://www.sec.gov/Archives/edgar/data/1/'+accession.replaceAll('-','')+'/'+accession+'-index.htm';
      return row;
    });
  }
  doc.events=many(20); doc.issuers[0][4]=20; doc.issuers[0][5]=0;
  assert.equal(select(await read(doc),'TEST:S0',3).events.length,3);
  doc.events=many(21); doc.issuers[0][4]++;
  assert.equal(await read(doc),null);
  doc.events=many(3001);
  assert.equal(await read(doc),null);
});

test('dated roster may shrink or expand; the size and hash must agree with the applicable pin', async () => {
  for (const size of [503, 505]) {
    const doc = sample(size), pin = {roster_size:size, roster_sha256:doc.roster_sha256};
    assert.equal((await read(doc)).securities.size, size);
    assert.equal((await read(doc,pin)).securities.size, size);
    assert.equal(await read(doc,{...pin,roster_size:size+1}),null);
    assert.equal(await read(doc,{...pin,roster_sha256:'b'.repeat(64)}),null);
    delete doc.roster_size;
    assert.equal(await read(doc),null);
    assert.equal((await read(doc,pin)).securities.size, size);
    doc.securities.pop();
    assert.equal(await read(doc,pin),null);
  }
});

test('company home pages distinct events while retaining original and amendment evidence', async () => {
  const { companyEvents } = require('./operating-disclosures.js');
  const doc = sample(), original = doc.events[1];
  const originals = Array.from({length:7}, (_, i) => {
    const row = [...original], accession = original[1].slice(0, -1) + (8-i);
    row[1] = accession;
    row[9] = original[9].replaceAll(original[1],accession)
      .replace(original[1].replaceAll('-',''),accession.replaceAll('-',''));
    return row;
  });
  const correction = [...doc.events[0]];
  correction[4] = '2026-09-07T12:00:00Z';
  // Accession 2 is the correction; move the last original to accession 1.
  originals[6] = original;
  correction[8] = original[1];
  doc.events = [correction, ...originals];
  doc.issuers[0][4] = 8;
  doc.issuers[0][5] = 0;
  const data = await read(doc);
  const compact = companyEvents(data,'TEST:S0'), full = companyEvents(data,'TEST:S1',true);
  assert.deepEqual([compact.totalEvents, compact.hiddenRetained, compact.events.length], [7,2,5]);
  assert.deepEqual(compact.events, full.events.slice(0,5));
  assert.deepEqual([full.events.length, full.hiddenRetained, full.events[0].filings.length], [7,0,2]);
  assert.equal(full.events[0].filings[0].accepted_at, correction[4]);
  assert.equal(companyEvents(data,'TEST:S2').totalEvents,0);
  assert.equal(companyEvents(data,'TEST:S3').totalEvents,null);
  assert.throws(() => companyEvents(data,null), /SECURITY_KEY_REQUIRED/);
  correction[8] = null;
  const unresolved = companyEvents(await read(doc),'TEST:S0');
  assert.deepEqual([unresolved.totalEvents, unresolved.unlinked.length, unresolved.retainedEvents], [null,1,7]);
  doc.issuers[0][4]++;
  doc.issuers[0][5]++;
  correction[8] = original[1];
  const truncated = companyEvents(await read(doc),'TEST:S0');
  assert.deepEqual([truncated.totalEvents,truncated.retainedEvents,truncated.omittedFilings],[null,7,1]);
});
