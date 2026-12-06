// The synthetic hookup pack (scope-hookup-pack/1), BUILT AT RUN TIME for node tests and screen building. Every value is made
// up: issuers SYN001-SYN006, 2099 calendar days (not a market calendar), indexes based at 100. No pack file is committed, so
// no repository content carries a populated holdings or market payload (autonomy gate A device-actual guard). Node only; never
// published (not in build_scope_preview PUBLISHED_PARTS). Contract: docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md §7.
'use strict';
const crypto = require('node:crypto');
const deviceMarket = require('../web_assets/device-market.js');
const {GROUPS} = require('./private-market-phase.js');

function syntheticPack() {
  const day0 = Date.UTC(2099, 0, 1), DAYMS = 86400000;
  const sessions = Array.from({length: 220}, (_, i) => new Date(day0 + i * DAYMS).toISOString().slice(0, 10));
  const last = sessions.at(-1);
  const bar = (d, close) => ({close, complete: true, available_at: d + 'T22:00:00Z'});
  const at = i => sessions.at(i);
  const sorted = entries => Object.fromEntries(entries.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  // Market index 100 -> 109.95; EARLY sectors led 21 sessions ago, MID sectors lead now; 5 of 6 issuers rising now, 4 before.
  const market = Object.fromEntries(sessions.slice(-200).map((d, i) => [d, bar(d, Math.round((100 + i * 0.05) * 100) / 100)]));
  const sectors = {};
  for (const [group, keys] of Object.entries(GROUPS)) for (const key of keys)
    sectors[key] = sorted([-1, -22, -43, -64, -85].map(i =>
      [at(i), bar(at(i), (group === 'EARLY' && i === -22) || (group === 'MID' && i === -1) ? 120 : 100)]));
  const plan = [[100, 101, 102], [100, 101, 102], [100, 101, 102], [100, 99, 102], [100, 99, 102], [100, 101, 100]];
  const members = plan.map((p, k) => ({issuer_id: 'SYN00' + (k + 1),
    prices: sorted([[-43, p[0]], [-22, p[1]], [-1, p[2]]].map(([i, c]) => [at(i), bar(at(i), c)]))}));
  const snapshot = {as_of: last + 'T23:30:00Z', session_day: last, previous_as_of: at(-22) + 'T23:30:00Z', sessions, market, sectors, members};

  const day = last, generation = 'synthetic-hookup-gen-1', publicationId = 'synthetic-publication-1';
  const sector = {id: 'SYN-SECTOR-A', name: '합성 섹터 A'}, industry = {id: 'SYN-INDUSTRY-A1', name: '합성 하위 산업 A1'};
  const ids = ['SYN001', 'SYN002', 'SYN003', 'SYN004', 'SYN005', 'SYN006'];
  const metric = (v, r = null) => ({value: v, reason: v === null ? r : null});
  const rows = ids.map((id, i) => ({companyId: id, priceDay: day, publicationId, sector, industry: i === 5 ? null : industry,
    metrics: {per: i === 4 ? metric(null, 'LOSS') : metric(11 + i), ev_ebitda: metric(7 + i), peg: metric(1.1 + i / 10),
      p_fcf: metric(15 + i), pbr: metric(1.5 + i / 10), psr: metric(2 + i / 10), dividend_yield: metric(i === 2 ? 0 : 1 + i / 4)},
    multipleView: null}));
  const personal = {};
  const slots = {earnings: ['per', 'ev_ebitda', 'peg'], cash_flow: ['p_fcf'], industry_value: ['pbr', 'psr'], shareholder_return: ['dividend_yield']};
  for (const [slot, metrics] of Object.entries(slots)) for (const m of metrics)
    personal[slot + ':' + m] = {slot, metric: m, label: '내 설정 · 공식 아님', official: false,
      rows: Object.fromEntries(ids.map((id, i) => [id, slot === 'earnings' && m === 'per' && i === 4
        ? {cohort: 'operating', valid_issuers: 5, signal: null, percentile: null, reason: 'LOSS', personal_v: null, personal_total: null, loss_years_5fy: 2, gate: false}
        : {cohort: slot === 'industry_value' ? industry.id : 'operating', valid_issuers: 5, signal: String(0.05 + i / 100),
           percentile: 10 + i * 15, reason: null, personal_v: 20 + i * 10, personal_total: 30 + i * 8, loss_years_5fy: 0, gate: false}]))};

  const axes = ['q', 'g', 'v', 'price_stability', 'drawdown_defense', 'relative_strength'];
  const cells = f => Object.fromEntries(axes.map((a, i) => [a, f(i)]));
  const radar = Object.fromEntries(ids.map((id, k) => [id, {companyId: id, companyName: '합성기업 ' + id, state: 'LIVE', asOf: day,
    axes: cells(i => (k === 3 && i === 2 ? {value: null, reason: 'PRICE_PHASE_PENDING'} : {value: (10 * (i + 1) + k) % 101, reason: null})),
    comparisons: {
      market: {key: 'operating', reason: null, axes: cells(i => ({value: 50 + i, reason: null, n: 6})),
        median: {name: '합성 운영', members: 6, axes: cells(i => ({value: 49 + i, reason: null, n: 6}))}},
      sector: {key: sector.id, reason: null, axes: cells(i => ({value: 40 + i, reason: null, n: 5})),
        median: {name: sector.name, members: 5, axes: cells(i => ({value: 41 + i, reason: null, n: 5}))}},
      subindustry: k === 5 ? {key: null, reason: 'INDUSTRY_UNASSIGNED'}
        : {key: industry.id, reason: null, axes: cells(() => ({value: null, reason: 'PEER_COUNT_LT_5', n: 4}))},
      same_type: {key: 'quality', reason: null, version: 'company-display-type/2026-12-05.3', axes: cells(i => ({value: 45 + i, reason: null, n: 5}))}}}]));

  const peer = {evaluation_day: day, generation_id: generation, type_version: 'company-display-type/2026-12-05.3',
    companies: Object.fromEntries(ids.slice(0, 2).map((id, k) => [id, {confirmed_type: 'quality',
      axes: {total: {n: 5, value: 25 + k, reason: null}, q: {n: 5, value: 30, reason: null}, g: {n: 5, value: 35, reason: null}, v: {n: 4, value: null, reason: 'PEER_COUNT_LT_5'}},
      market: {population_id: 'operating', axes: {total: {n: 5, value: 36, reason: null}}},
      sector: {sector_id: sector.id, axes: {total: {n: 5, value: 30, reason: null}}},
      industry: {industry_id: industry.id, axes: {total: {n: 4, value: null, reason: 'PEER_COUNT_LT_5'}}}}]))};

  const ref = id => ({scheme: 'SYNTHETIC', value: id});
  const quote = (id, price) => ({security_reference: ref(id), price, currency: 'USD', as_of: day + 'T00:00:00Z',
    available_at: day + 'T22:00:00Z', source: 'WORKER_CLOSE', time_status: 'SESSION_CLOSE'});
  const quotes = {price_day: day, price_source: 'SYNTHETIC', quotes: [quote('SYN001', '10'), quote('SYN002', '20')]};
  const bars = sessions.slice(-5).map((d, i) => ({day: d, open: String(10 + i), high: String(11 + i), low: String(9 + i),
    close: String(10 + i), volume: i === 2 ? null : '1000'}));
  const prices = {SYN001: {symbol: 'SYN001', price_day: day, basis: 'RAW', currency: 'USD', price_source: 'SYNTHETIC', bars}};

  const themes = [{theme_id: 'synthetic', holdings: [
    {security_reference: ref('SYN001'), currency: 'USD', quantity: '1', average_cost: '1'},
    {security_reference: ref('SYN002'), currency: 'USD', quantity: '2', average_cost: '1'}]}];
  const holdings = {schema: 'account-actual-holdings/1', kind: 'ACTUAL', ownership: 'USER_ACCOUNT_PRIVATE',
    owner: {role: 'USER', storage: 'USER_ACCOUNT_PRIVATE'}, version: 1, available_at: day + 'T12:00:00Z', effective_at: day + 'T12:00:00Z',
    target_root_sha256: 'a'.repeat(64), target_root_version: 'synthetic', identity_map_sha256: 'b'.repeat(64), identity_map_version: 'synthetic', themes};
  holdings.rows_sha256 = crypto.createHash('sha256').update(deviceMarket.canonical(themes)).digest('hex');

  const columns = ['company_id', 'display_name', 'is_operating', 'sector_id', 'industry_id', 'classification_status', 'total', 'q', 'g', 'v'];
  const operating = {schema: 'screen-population-pack/2', data_kind: 'SYNTHETIC', generation_id: generation, evaluation_day: day,
    population_id: 'operating', classification_version: 'synthetic-classification-1',
    companies: {columns, rows: ids.map((id, i) => [id, '합성기업 ' + id, true, sector.id, i === 5 ? null : industry.id,
      i === 5 ? 'sector_only' : 'assigned', i === 4 ? null : String(40 + i * 5), String(40 + i), String(50 + i), i === 4 ? null : String(30 + i)])}};

  return {schema: 'scope-hookup-pack/1', data_kind: 'SYNTHETIC', data_label: '합성 자료 · 실제 값 아님', boundary: 'SYNTHETIC',
    price_source: 'SYNTHETIC', generation_id: generation, evaluation_day: day,
    sections: {operating_pack: operating, market_snapshot: {snapshot, history: {observations: {}, monthEnds: []}},
      valuation_rows: {boundary: 'SYNTHETIC', publicationId, priceDay: day, priceSource: 'SYNTHETIC', cutoff: day + 'T21:00:00Z', rows, personal},
      stat_radar: {companies: radar}, peer_comparisons: peer, quotes, company_prices: prices, holdings}};
}

module.exports = Object.freeze({syntheticPack});
