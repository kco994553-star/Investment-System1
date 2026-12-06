'use strict';
// Synthetic, schema-valid sec-disclosures-operating/1 file for the scope screen's browser test (no real company data): the
// roster is the given security keys. Issuers, in roster order: [0] LIVE with seven events (one amended) — five shown, two behind
// 펼치기; [1] STALE (received four days before as_of) with one event; [2] LIVE with none (a real empty period); [3] NOT_COLLECTED;
// [4] no issuer link (CIK_UNRESOLVED); [5] SOURCE_FAILED with no earlier receipt; every other security LIVE with none.
// The roster is padded with unlinked synthetic securities to the operating roster's size (504) and carries the roster hash the
// screen pins (ROSTER, as Main named it in #437), so the part accepts it under that pin; another hash is refused.
const LEGACY = require('../src/investment_system/product/web_assets/sec-disclosures.js');
const ROSTER = Object.freeze({ roster_sha256: '5ca3a43896a2b049b534fea7b305cb1d2d0ad0d458a69968422a15c4f346c342', roster_size: 504 });
function payload(keys, asOf = '2026-12-05T23:00:00Z', sha = ROSTER.roster_sha256) {
  const cik = (i) => String(900000 + i).padStart(10, '0'), day = asOf.slice(0, 10);
  const back = (n) => new Date(Date.parse(day + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
  const filing = (i, n, daysAgo, form = '8-K', items = ['2.02'], cls = null, amends = null) => {
    cls = form.startsWith('8-K') ? LEGACY.classify(items) : cls;
    const acc = cik(i) + '-26-' + String(n).padStart(6, '0'), d = back(daysAgo);
    return [cik(i), acc, form, d, d + 'T21:00:00Z', form.startsWith('8-K') ? d : null, items, cls, amends,
      'https://www.sec.gov/Archives/edgar/data/' + (900000 + i) + '/' + acc.replaceAll('-', '') + '/' + acc + '-index.htm'];
  };
  const first = cik(0) + '-26-000001';
  const events = [
    filing(0, 8, 2, '8-K/A', ['2.02'], null, first), filing(0, 7, 5, '10-Q', [], 'PERIODIC_FILING'), filing(0, 6, 9, '8-K', ['5.02']),
    filing(1, 1, 12), filing(0, 5, 20, '8-K', ['8.01']), filing(0, 4, 30, '8-K', ['7.01']),
    filing(0, 3, 40, '8-K', ['1.01']), filing(0, 2, 50, '8-K', ['5.07']), filing(0, 1, 60),
  ];
  const issuers = keys.map((_, i) => i === 4 ? null
    : i === 0 ? [cik(i), 'LIVE', null, asOf, 8, 0]
      : i === 1 ? [cik(i), 'STALE', 'RECEIPT_DELAYED', back(4) + 'T23:00:00Z', 1, 0]
        : i === 3 ? [cik(i), 'NOT_COLLECTED', 'NOT_COLLECTED', null, null, null]
          : i === 5 ? [cik(i), 'SOURCE_FAILED', 'SOURCE_FAILED', null, null, null]
          : [cik(i), 'LIVE', null, asOf, 0, 0]).filter(Boolean);
  return {
    schema: 'sec-disclosures-operating/1', as_of: asOf, roster_as_of: day, roster_sha256: sha, window_days: 90, roster_size: ROSTER.roster_size,
    security_columns: ['security_key', 'issuer_cik', 'reason'],
    securities: [...keys.map((k, i) => [k, i === 4 ? null : cik(i), i === 4 ? 'CIK_UNRESOLVED' : null]),
      ...Array.from({ length: ROSTER.roster_size - keys.length }, (_, i) => ['SYNPAD:P' + i, null, 'CIK_UNRESOLVED'])],
    issuer_columns: ['issuer_cik', 'state', 'reason', 'acquired_at', 'eligible_count', 'omitted_count'], issuers,
    event_columns: ['issuer_cik', 'accession', 'form', 'filing_date', 'accepted_at', 'event_date', 'items', 'classification', 'amends', 'filing_url'], events,
  };
}
module.exports = { payload, ROSTER, FILE: 'sec-disclosures-operating.json' };
