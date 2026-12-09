'use strict';
// Synthetic only: private-pack-synthetic.js (built at run time) and stand-in clients. Run: node --test private-hookup.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const hookup = require('./private-hookup.js');
// Built at run time (no committed pack file: no populated holdings payload in repository content).
const pack = require('./private-pack-synthetic.js').syntheticPack();
const phase = require('./private-market-phase.js');
const radar = require('./stat-radar-values.js');
const qgvDetail = require('./qgv-detail.js');
const deviceMarket = require('../web_assets/device-market.js');
const patternFilter = require('./pattern-filter.js');

const DAY = pack.evaluation_day;
const NOW = () => Date.parse(DAY + 'T23:59:00Z');
const clone = v => JSON.parse(JSON.stringify(v));
const synthetic = (p = pack, opts) => hookup.createHookup({supplier: hookup.syntheticSupplier(p, opts), now: NOW});

test('the synthetic pack is marked synthetic and uses only SYN ids', () => {
  assert.equal(pack.schema, hookup.PACK_SCHEMA);
  assert.equal(pack.data_kind, 'SYNTHETIC');
  assert.equal(pack.boundary, 'SYNTHETIC');
  assert.deepEqual(Object.keys(pack.sections).sort(), [...hookup.SECTIONS].sort());
  for (const id of pack.sections.market_snapshot.snapshot.members.map(m => m.issuer_id)) assert.match(id, /^SYN\d{3}$/);
  for (const r of pack.sections.valuation_rows.rows) assert.match(r.companyId, /^SYN\d{3}$/);
  assert.ok(DAY.startsWith('2099-'), 'synthetic day far in the future, never a real session');
});

test('public screen: no supplier means audience PUBLIC and every section LOCKED without touching anything', async () => {
  const h = hookup.createHookup();
  assert.equal(h.audience, 'PUBLIC');
  for (const s of hookup.SECTIONS) {
    const r = await h.read(s, s === 'company_prices' ? {symbol: 'SYN001'} : undefined);
    assert.deepEqual([r.state, r.reason, r.value], ['LOCKED', 'PUBLIC_AUDIENCE', null]);
  }
  await assert.rejects(h.connect(), /LOGIN_UNAVAILABLE/);
});

test('AVAILABLE for every section, read once per session and frozen in RAM', async () => {
  const h = synthetic();
  assert.equal(h.audience, 'PRIVATE');
  for (const s of hookup.SECTIONS) {
    const r = await h.read(s, s === 'company_prices' ? {symbol: 'SYN001'} : undefined);
    assert.equal(r.state, 'AVAILABLE', s + ' ' + r.reason);
    assert.equal(r.boundary, 'SYNTHETIC');
    assert.equal(r.priceSource, 'SYNTHETIC');
    assert.ok(Object.isFrozen(r.value === null ? r : r.value));
  }
  const a = await h.read('stat_radar'), b = await h.read('stat_radar');
  assert.equal(a.value, b.value, 'second read is the RAM copy');
  assert.equal((await h.read('holdings')).asOf, null);
  assert.equal(h.peek('quotes').state, 'AVAILABLE');
});

test('LOADING while a read runs, then the result; subscribers see both', async () => {
  let release;
  const gateP = new Promise(r => { release = r; });
  const base = hookup.syntheticSupplier(pack);
  const supplier = {...base, fetch: async (...a) => { await gateP; return base.fetch(...a); }};
  const h = hookup.createHookup({supplier, now: NOW});
  const seen = [];
  h.subscribe(r => seen.push(r.state));
  const pending = h.read('operating_pack');
  assert.equal(h.peek('operating_pack').state, 'LOADING');
  release();
  assert.equal((await pending).state, 'AVAILABLE');
  assert.deepEqual(seen, ['LOADING', 'AVAILABLE']);
});

test('NOT_SIGNED_IN before sign-in; connect opens a session; disconnect clears the RAM copies', async () => {
  const h = synthetic(pack, {signedIn: false});
  assert.deepEqual([(await h.read('quotes')).state, (await h.read('quotes')).reason], ['NOT_SIGNED_IN', 'AUTH_REQUIRED']);
  assert.equal(h.peek('quotes').state, 'NOT_SIGNED_IN');
  await h.connect();
  assert.equal((await h.read('quotes')).state, 'AVAILABLE');
  h.disconnect();
  assert.equal((await h.read('quotes')).state, 'NOT_SIGNED_IN');
});

test('STALE after the freshness window; a future day or a broken shape is FAILED SECTION_INVALID', async () => {
  const late = hookup.createHookup({supplier: hookup.syntheticSupplier(pack), now: () => Date.parse('2099-08-20T00:00:00Z')});
  const r = await late.read('operating_pack');
  assert.equal(r.state, 'STALE');
  assert.equal(r.asOf, DAY);
  assert.ok(r.value);
  const early = hookup.createHookup({supplier: hookup.syntheticSupplier(pack), now: () => Date.parse('2099-01-01T00:00:00Z')});
  assert.deepEqual([(await early.read('operating_pack')).state, (await early.read('operating_pack')).reason], ['FAILED', 'SECTION_INVALID']);
  const broken = clone(pack);
  broken.sections.valuation_rows.rows[0].metrics.per = {value: 0, reason: 'LOSS'};
  broken.sections.quotes.quotes[0].price = 10;
  broken.sections.company_prices.SYN001.bars[1].day = broken.sections.company_prices.SYN001.bars[0].day;
  const h = synthetic(broken);
  for (const [s, p] of [['valuation_rows'], ['quotes'], ['company_prices', {symbol: 'SYN001'}]])
    assert.deepEqual([(await h.read(s, p)).state, (await h.read(s, p)).reason], ['FAILED', 'SECTION_INVALID'], s);
});

test('FAILED reasons: unknown section, bad params, not published, supplier error codes', async () => {
  const h = synthetic();
  assert.deepEqual([(await h.read('prices_everywhere')).state, (await h.read('prices_everywhere')).reason], ['FAILED', 'SECTION_UNKNOWN']);
  assert.equal((await h.read('company_prices', {symbol: 'bad symbol'})).reason, 'REQUEST_INVALID');
  assert.equal((await h.read('quotes', {symbol: 'SYN001'})).reason, 'REQUEST_INVALID');
  assert.equal((await h.read('company_prices', {symbol: 'SYN999'})).reason, 'NOT_PUBLISHED');
  const thin = clone(pack);
  delete thin.sections.peer_comparisons;
  assert.equal((await synthetic(thin).read('peer_comparisons')).reason, 'NOT_PUBLISHED');
  for (const [code, state] of [['RATE_LIMITED', 'FAILED'], ['AUTH_FORBIDDEN', 'NOT_SIGNED_IN'], ['not a code', 'FAILED']]) {
    const supplier = {...hookup.syntheticSupplier(pack), fetch: async () => { throw Error(code); }};
    const r = await hookup.createHookup({supplier, now: NOW}).read('quotes');
    assert.deepEqual([r.state, r.reason], [state, code === 'not a code' ? 'PRIVATE_READ_FAILED' : code]);
  }
  const bad = hookup.createHookup({supplier: hookup.syntheticSupplier({schema: 'other'}), now: NOW});
  assert.deepEqual([(await bad.read('quotes')).state, (await bad.read('quotes')).reason], ['LOCKED', 'SUPPLIER_NOT_CONFIGURED']);
});

test('a sign-out while a read runs cancels it and keeps nothing', async () => {
  let release;
  const gateP = new Promise(r => { release = r; });
  const base = hookup.syntheticSupplier(pack);
  const supplier = {...base, fetch: async (...a) => { await gateP; return base.fetch(...a); }};
  const h = hookup.createHookup({supplier, now: NOW});
  const pending = h.read('stat_radar');
  supplier.disconnect();
  release();
  const r = await pending;
  assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'CANCELED', null]);
});

test('supplier swap seam: a public price supplier is recognised but stays LOCKED until approved', async () => {
  const pub = {...hookup.syntheticSupplier(pack), boundary: 'PUBLIC_RELEASE', priceSource: 'PUBLIC_CENTRAL_V'};
  const h = hookup.createHookup({supplier: pub, now: NOW});
  assert.equal(h.audience, 'PUBLIC');
  assert.equal(h.priceSource, 'PUBLIC_CENTRAL_V');
  assert.deepEqual([(await h.read('market_snapshot')).state, (await h.read('market_snapshot')).reason], ['LOCKED', 'PUBLIC_SUPPLIER_NOT_APPROVED']);
});

test('consumers run unchanged on the sections: market phase, stat radar, qgv detail, device market', async () => {
  const h = synthetic();
  const m = (await h.read('market_snapshot')).value;
  const out = phase.calculate(h.audience, m.snapshot, m.history);
  assert.equal(out.market.status, 'ESTIMATED');
  assert.equal(out.market.phase, 'RISING');
  assert.deepEqual([out.rotation.status, out.rotation.current, out.rotation.previous], ['ROTATING', 'MID', 'EARLY']);
  assert.deepEqual(phase.calculate('PUBLIC', m.snapshot), {status: 'PRIVATE_ONLY'});

  const rad = await radar.load({companyId: 'SYN004', readRadar: h.readRadar});
  assert.equal(rad.state, 'LIVE');
  assert.deepEqual(rad.axes[2], {axis: 'v', value: null, reason: 'PRICE_PHASE_PENDING'});
  assert.equal(rad.lines.length, 4);
  assert.equal((await radar.load({companyId: 'SYN999', readRadar: h.readRadar})).state, 'OUT_OF_SCOPE');
  const locked = hookup.createHookup();
  assert.equal((await radar.load({companyId: 'SYN001', readRadar: locked.readRadar})).state, 'UNAVAILABLE');

  const v = (await h.read('valuation_rows')).value;
  const expected = {boundary: v.boundary, publicationId: v.publicationId, priceDay: v.priceDay, cutoff: v.cutoff};
  const d = qgvDetail.privateDetail(v, expected, 'SYN001', 'v_earnings_yield', 'per');
  assert.equal(d.state, 'IN_SCOPE');
  assert.equal(d.metric.value, 11);
  assert.equal(d.groups.market.validCount, 5);
  assert.equal(qgvDetail.privateDetail(v, expected, 'SYN005', 'v_earnings_yield', 'per').metric.reason, 'LOSS');
  assert.equal(qgvDetail.privateDetail(v, expected, 'SYN003', 'shareholder_return', 'dividend_yield').metric.value, 0);

  const q = (await h.read('quotes')).value;
  const now = Date.parse(DAY + 'T23:00:00Z');
  const catalog = {schema: 'DEVICE_ACTUAL_CATALOG/1', target_root_version: 'synthetic', identity_map_version: 'synthetic',
    target_root_sha256: 'a'.repeat(64), identity_map_sha256: 'b'.repeat(64), total_units: 10000,
    themes: [{theme_id: 'synthetic', target_units: 10000}],
    instruments: ['SYN001', 'SYN002'].map(t => ({security_reference: {scheme: 'SYNTHETIC', value: t}, ticker: t, currency: 'USD', theme_id: 'synthetic', target_units: 5000}))};
  const market = deviceMarket.withRamQuotes(null, catalog, q.quotes, now);
  assert.equal(market.quotes.length, 2);
  const holdings = (await h.read('holdings')).value;
  assert.equal(holdings.schema, 'account-actual-holdings/1');
});

test('5.9 technical_indicators: one row per company, value XOR reason cells, a row reason, ranks as top %', async () => {
  const r = await synthetic().read('technical_indicators');
  assert.deepEqual([r.state, r.asOf], ['AVAILABLE', DAY]);
  const t = r.value, keys = t.columns.map(c => c.key);
  assert.equal(t.version, 'technical-indicators/1');
  assert.deepEqual(t.rows.map(x => x.company_id), ['SYN001', 'SYN002', 'SYN003', 'SYN004', 'SYN005', 'SYN006']);
  for (const row of t.rows) assert.deepEqual(Object.keys(row.cells).sort(), [...keys].sort());
  const row = id => t.rows.find(x => x.company_id === id);
  assert.deepEqual(row('SYN004').cells.momentum_3m.value, 0, 'zero is a value');
  assert.deepEqual(row('SYN002').cells.momentum_12m, {value: null, reason: 'HISTORY_SHORT'});
  assert.equal(row('SYN006').reason, 'SERIES_UNBOUND');
  assert.ok(Object.values(row('SYN006').cells).every(c => c.value === null && c.reason === 'SERIES_UNBOUND'));
  // Ranks: value descending, ties by company id; top % = rank x 100 / valid_n (rounded only for display).
  const ranks = t.rows.slice(0, 5).map(x => x.cells.momentum_3m.comparisons.market);
  assert.deepEqual(ranks.map(m => m.rank), [1, 5, 2, 4, 3]);
  assert.deepEqual(ranks.map(m => m.top_pct_numerator / m.top_pct_denominator), [20, 100, 40, 80, 60]);
  const dist = t.distributions[ranks[0].distribution_id];
  assert.equal(dist.bins.reduce((a, b) => a + b, 0), dist.valid_n);
  assert.equal(t.columns.find(c => c.key === 'efficiency10.ratio').label, '투자 유용성 미검증');
});

test('5.10 pattern_rows: the producer output as published, read unchanged by patternFilter', async () => {
  const r = await synthetic().read('pattern_rows');
  assert.deepEqual([r.state, r.asOf], ['AVAILABLE', DAY]);
  const rows = r.value.pattern_rows, row = id => rows.find(x => x.company_id === id);
  assert.deepEqual(Object.keys(row('SYN001')).sort(),
    ['company_id', 'evaluated_kinds', 'has_upper_resistance', 'inside_zone', 'live_objects', 'reason', 'resistance', 'support']);
  const box = (dir, state) => rows.map(x => patternFilter.matchPattern(x, 'BOX', dir, state));
  assert.deepEqual(box('UP', 'FORMED'), [true, false, true, false, null, null]);
  assert.deepEqual(box('UP', 'CONFIRMED_OBSERVING'), [false, true, false, false, null, null]);
  assert.deepEqual(box('DOWN', 'ANY'), [false, false, true, false, null, null]);
  assert.deepEqual(rows.map(x => patternFilter.current(x, 'NEAR_SUPPORT')), [true, false, false, null, null, null]);
  assert.deepEqual(rows.map(x => patternFilter.current(x, 'NO_UPPER_RESISTANCE')), [true, true, false, null, null, null]);
  assert.deepEqual(patternFilter.counts(rows.map(x => [patternFilter.matchPattern(x, 'BOX', 'UP', 'ANY')])), {matched: 3, evaluable: 4, total: 6});
  assert.deepEqual(rows.map(x => x.reason), [null, null, null, null, 'SESSION_GAP', 'SOURCE_MISSING']);
  assert.deepEqual(row('SYN004').support, {bp: null, reason: 'ZONE_SOURCE_MISSING'});
});

test('5.9 / 5.10: broken shapes are FAILED SECTION_INVALID; both turn STALE after the window', async () => {
  const cases = [
    ['technical_indicators', t => { t.rows[0].cells.momentum_6m = {value: 0, reason: 'HISTORY_SHORT'}; }],
    ['technical_indicators', t => { t.rows[1].cells.momentum_6m = {value: null, reason: null}; }],
    ['technical_indicators', t => { t.rows[5].cells.momentum_6m = {value: 1, reason: null}; }],
    ['technical_indicators', t => { t.rows[5].cells.momentum_6m.reason = 'HISTORY_SHORT'; }],
    ['technical_indicators', t => { delete t.rows[0].cells.momentum_6m; }],
    ['technical_indicators', t => { t.rows[1].company_id = 'SYN001'; }],
    ['technical_indicators', t => { t.rows[0].cells.momentum_3m.comparisons.market.top_pct_numerator = 20; }],
    ['technical_indicators', t => { t.rows[0].cells.momentum_3m.comparisons.market.valid_n = 4; }],
    ['technical_indicators', t => { t.rows[0].cells.momentum_3m.comparisons.market.distribution_id = 'other'; }],
    ['technical_indicators', t => { t.distributions['syn-market-momentum_3m'].bins = [1, 1, 1, 1]; }],
    ['technical_indicators', t => { t.columns[1].key = t.columns[0].key; }],
    ['technical_indicators', t => { t.version = 'technical-indicators/2'; }],
    ['pattern_rows', p => { p.pattern_rows[3].live_objects = null; }],
    ['pattern_rows', p => { p.pattern_rows[4].reason = null; }],
    ['pattern_rows', p => { p.pattern_rows[0].live_objects[0].kind = 'CUP'; }],
    ['pattern_rows', p => { p.pattern_rows[0].live_objects[0].state = 'EXPIRED'; }],
    ['pattern_rows', p => { p.pattern_rows[0].support = {bp: -1, reason: null}; }],
    ['pattern_rows', p => { p.pattern_rows[1].support = {bp: 0, reason: 'NO_ACTIVE_SUPPORT'}; }],
    ['pattern_rows', p => { p.pattern_rows[3].support = {bp: 10, reason: null}; }],
    ['pattern_rows', p => { p.pattern_rows[0].inside_zone = null; }],
    ['pattern_rows', p => { p.pattern_rows[1].evaluated_kinds = ['CUP', 'BOX']; }],
    ['pattern_rows', p => { delete p.asOf; }],
    // Codex #755 728b350a review: a rank on a cell with no value; a rank population that differs from its distribution;
    // a zone source miss read as "no upper resistance".
    ['technical_indicators', t => { t.rows[0].cells.momentum_3m.value = null; t.rows[0].cells.momentum_3m.reason = 'HISTORY_SHORT'; }],
    ['technical_indicators', t => { const m = t.rows[0].cells.momentum_3m.comparisons.market; m.valid_n = 6; m.top_pct_denominator = 6; }],
    ['pattern_rows', p => { p.pattern_rows[3].inside_zone = false; p.pattern_rows[3].has_upper_resistance = false; }],
    ['pattern_rows', p => { p.pattern_rows[0].resistance = {bp: null, reason: 'ZONE_INPUT_INVALID'}; }],
  ];
  for (const [section, edit] of cases) {
    const broken = clone(pack);
    edit(broken.sections[section]);
    const r = await synthetic(broken).read(section);
    assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'SECTION_INVALID', null], section + ' ' + edit);
  }
  const late = hookup.createHookup({supplier: hookup.syntheticSupplier(pack), now: () => Date.parse(DAY + 'T00:00:00Z') + 5 * 86400000});
  for (const s of ['technical_indicators', 'pattern_rows']) assert.deepEqual([(await late.read(s)).state, (await late.read(s)).asOf], ['STALE', DAY]);
  const thin = clone(pack);
  delete thin.sections.technical_indicators;
  delete thin.sections.pattern_rows;
  for (const s of ['technical_indicators', 'pattern_rows']) assert.deepEqual([(await synthetic(thin).read(s)).state, (await synthetic(thin).read(s)).reason], ['FAILED', 'NOT_PUBLISHED']);
});

test('the owner reader supplier: LOCKED until the pack reader exists; stock and account routes go through the client', async () => {
  const calls = [];
  const view = {symbol: 'SYN001'};
  const kisPrivate = {ROUTE: {status: 1, stock: 1}, PARTS: {},
    stockParts: v => ({ok: v === view, value: {chart: 'chart'}}),
    requestSymbol: v => v,
    validateBars: c => ({ok: c === 'chart', value: {symbol: view.symbol, price_basis_date: '2099-08-08', basis: 'RAW', currency: 'USD',
      bars: [{date: '2099-08-08', open: '1', high: '2', low: '1', close: '2', volume: null}]}})};
  let connected = true, session = 7, packBody = null;
  const client = {
    state: () => ({ready: true, gis: true, connected}),
    session: () => session,
    connect: async () => { connected = true; session++; },
    disconnect: () => { connected = false; session++; },
    get: async (route, symbol) => { calls.push([route, symbol]); if (route === 'stock') return view; if (route === 'pack') return packBody; throw Error('ROUTE_UNKNOWN'); },
    accountRead: async kind => { calls.push(['account', kind]); return {ok: true, value: {version: 0, body: null}}; },
  };
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW});
  assert.equal(h.audience, 'PRIVATE');
  assert.equal(h.priceSource, 'KIS');
  assert.deepEqual([(await h.read('operating_pack')).state, (await h.read('operating_pack')).reason], ['LOCKED', 'READER_PENDING']);
  const p = await h.read('company_prices', {symbol: 'SYN001'});
  assert.equal(p.state, 'AVAILABLE');
  assert.deepEqual(p.value.bars[0], {day: '2099-08-08', open: '1', high: '2', low: '1', close: '2', volume: null});
  const hold = await h.read('holdings');
  assert.deepEqual([hold.state, hold.value], ['AVAILABLE', null]);
  // Once kis-private.js carries the pack reader (follow-up), the pack is read once per session for all pack sections.
  kisPrivate.ROUTE.pack = 1;
  packBody = {...clone(pack.sections.operating_pack), data_kind: 'OWNER_PRIVATE',
    hookup_sections: {peer_comparisons: clone(pack.sections.peer_comparisons), technical_indicators: clone(pack.sections.technical_indicators)}};
  const op = await h.read('operating_pack');
  assert.equal(op.state, 'AVAILABLE');
  assert.equal(Object.hasOwn(op.value, 'hookup_sections'), false);
  assert.equal((await h.read('peer_comparisons')).state, 'AVAILABLE');
  assert.equal((await h.read('stat_radar')).reason, 'NOT_PUBLISHED');
  assert.equal((await h.read('technical_indicators')).state, 'AVAILABLE');
  assert.equal((await h.read('pattern_rows')).reason, 'NOT_PUBLISHED');
  assert.equal(calls.filter(c => c[0] === 'pack').length, 1);
  client.disconnect();
  assert.equal((await h.read('operating_pack')).state, 'NOT_SIGNED_IN');
  assert.deepEqual(calls.map(c => c[0]), ['stock', 'account', 'pack']);
});

test('RAM only: no storage, DOM or console use while reading', async () => {
  const trap = name => new Proxy({}, {get() { throw Error(name + ' touched'); }});
  const saved = {};
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB', 'document', 'caches'])
    { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, {value: trap(name), configurable: true}); }
  const original = {...console};
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = () => { throw Error('console used'); };
  try {
    const h = synthetic();
    for (const s of hookup.SECTIONS) await h.read(s, s === 'company_prices' ? {symbol: 'SYN001'} : undefined);
    await h.readRadar('SYN001');
    h.disconnect();
  } finally {
    Object.assign(console, original);
    for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; }
  }
});

test('#721 review: a RAM copy turns STALE when the clock passes the window (read, peek and subscribe agree)', async () => {
  let clock = Date.parse(DAY + 'T00:00:00Z');
  const h = hookup.createHookup({supplier: hookup.syntheticSupplier(pack), now: () => clock});
  const seen = [];
  h.subscribe(r => seen.push(r.state));
  assert.equal((await h.read('stat_radar')).state, 'AVAILABLE');
  assert.equal(h.peek('stat_radar').state, 'AVAILABLE');
  clock += 4 * 86400000;
  assert.equal((await h.read('stat_radar')).state, 'AVAILABLE', 'exactly 4 days is still fresh');
  clock += 86400000;
  const r = await h.read('stat_radar');
  assert.deepEqual([r.state, r.asOf], ['STALE', DAY]);
  assert.ok(r.value);
  assert.equal(h.peek('stat_radar').state, 'STALE');
  assert.equal((await h.readRadar('SYN001')).state, 'STALE');
  assert.deepEqual(seen, ['LOADING', 'AVAILABLE', 'AVAILABLE', 'STALE', 'STALE']);
});

test('#721 review: a stock answer for another symbol is FAILED SYMBOL_MISMATCH and never kept', async () => {
  let answered = 'SYN002';
  const view = {};
  const kisPrivate = {ROUTE: {stock: 1}, PARTS: {}, requestSymbol: v => v,
    stockParts: () => ({ok: true, value: {chart: 'chart'}}),
    validateBars: () => ({ok: true, value: {symbol: answered, price_basis_date: '2099-08-08', basis: 'RAW', currency: 'USD',
      bars: [{date: '2099-08-08', open: '1', high: '1', low: '1', close: '1', volume: '1'}]}})};
  const client = {state: () => ({ready: true, connected: true}), session: () => 1, connect: async () => {}, disconnect: () => {},
    get: async () => view, accountRead: async () => ({ok: false, code: 'ROUTE_NOT_FOUND'})};
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW});
  const r = await h.read('company_prices', {symbol: 'SYN001'});
  assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'SYMBOL_MISMATCH', null]);
  assert.equal(h.peek('company_prices', {symbol: 'SYN001'}), null);
  answered = 'SYN001';
  assert.equal((await h.read('company_prices', {symbol: 'SYN001'})).state, 'AVAILABLE');
});

test('#721 review: an aborted signal is CANCELED before the fetch and after it, and nothing is kept', async () => {
  let fetched = 0;
  const base = hookup.syntheticSupplier(pack);
  const supplier = {...base, fetch: async (...a) => { fetched++; return base.fetch(...a); }};
  const h = hookup.createHookup({supplier, now: NOW});
  const before = new AbortController();
  before.abort();
  const r1 = await h.read('quotes', undefined, {signal: before.signal});
  assert.deepEqual([r1.state, r1.reason, r1.value, fetched], ['FAILED', 'CANCELED', null, 0]);
  assert.equal(h.peek('quotes'), null);
  let release;
  const gateP = new Promise(r => { release = r; });
  const slow = {...base, fetch: async (...a) => { await gateP; return base.fetch(...a); }};
  const h2 = hookup.createHookup({supplier: slow, now: NOW});
  const during = new AbortController();
  const pending = h2.read('quotes', undefined, {signal: during.signal});
  during.abort();
  release();
  const r2 = await pending;
  assert.deepEqual([r2.state, r2.reason, r2.value], ['FAILED', 'CANCELED', null]);
  // The caller is answered at once; the shared request (aborted: nobody waits) then settles without keeping anything.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h2.peek('quotes'), null, 'nothing kept');
  assert.equal((await h2.read('quotes')).state, 'AVAILABLE', 'the next read fetches again');
});

test('#721 re-review: each caller\'s own signal decides its result, also on a shared read and on the RAM copy', async () => {
  let release, fetched = 0;
  const gateP = new Promise(r => { release = r; });
  const base = hookup.syntheticSupplier(pack);
  const slow = {...base, fetch: async (...a) => { fetched++; await gateP; return base.fetch(...a); }};
  const h = hookup.createHookup({supplier: slow, now: NOW});
  // Codex case: the same stat_radar read twice while the supplier is delayed; only the second caller aborts.
  const first = h.read('stat_radar');
  const second = new AbortController();
  const pendingSecond = h.read('stat_radar', undefined, {signal: second.signal});
  second.abort();
  const r2 = await pendingSecond;
  assert.deepEqual([r2.state, r2.reason, r2.value], ['FAILED', 'CANCELED', null], 'the aborted caller is cancelled at once');
  release();
  const r1 = await first;
  assert.equal(r1.state, 'AVAILABLE');
  assert.equal(fetched, 1, 'one shared supplier request');
  // An already aborted signal reading the RAM copy is CANCELED; a live caller still gets the copy.
  const gone = new AbortController();
  gone.abort();
  const r3 = await h.read('stat_radar', undefined, {signal: gone.signal});
  assert.deepEqual([r3.state, r3.reason, r3.value], ['FAILED', 'CANCELED', null]);
  assert.equal((await h.read('stat_radar', undefined, {signal: new AbortController().signal})).state, 'AVAILABLE');
  assert.equal(fetched, 1);
  // Two callers with signals: one aborts, the other still gets the value and it is kept.
  let release2;
  const gate2 = new Promise(r => { release2 = r; });
  const slow2 = {...base, fetch: async (...a) => { await gate2; return base.fetch(...a); }};
  const h2 = hookup.createHookup({supplier: slow2, now: NOW});
  const a = new AbortController(), b = new AbortController();
  const pa = h2.read('quotes', undefined, {signal: a.signal}), pb = h2.read('quotes', undefined, {signal: b.signal});
  a.abort();
  release2();
  assert.equal((await pa).reason, 'CANCELED');
  assert.equal((await pb).state, 'AVAILABLE');
  assert.equal(h2.peek('quotes').state, 'AVAILABLE', 'kept: a caller still wanted it');
});

test('#722 f2679964 review: one section aborting does not cancel the pack request another section still waits on', async () => {
  // The owner supplier over a stand-in client whose pack read honours its signal, serving the synthetic pack.
  const packBody = {...clone(pack.sections.operating_pack), data_kind: 'OWNER_PRIVATE',
    hookup_sections: {stat_radar: clone(pack.sections.stat_radar), market_snapshot: clone(pack.sections.market_snapshot)}};
  const releases = [];
  let packCalls = 0;
  const client = {
    state: () => ({ready: true, gis: true, connected: true}), session: () => 1, connect: async () => {}, disconnect: () => {},
    get: (route, symbol, signal) => {
      assert.equal(route, 'pack');
      packCalls++;
      return new Promise((resolve, reject) => {
        if (signal) signal.addEventListener('abort', () => reject(Error('CANCELED')), {once: true});
        releases.push(() => resolve(clone(packBody)));
      });
    },
    accountRead: async () => ({ok: false, code: 'ROUTE_NOT_FOUND'}),
  };
  const kisPrivate = {ROUTE: {stock: 1, pack: 1}, PARTS: {}};
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW});
  // Codex repro: stat_radar with a signal, market_snapshot without, abort only the first.
  const ctrl = new AbortController();
  const radarRead = h.read('stat_radar', undefined, {signal: ctrl.signal});
  const phaseRead = h.read('market_snapshot');
  ctrl.abort();
  assert.deepEqual([(await radarRead).state, (await radarRead).reason], ['FAILED', 'CANCELED']);
  releases[0]();
  const phase = await phaseRead;
  assert.equal(phase.state, 'AVAILABLE', 'the other section keeps the shared pack request');
  assert.equal(packCalls, 1, 'the pack is fetched once');
  // The kept pack serves the aborted section on a fresh read without a new request.
  assert.equal((await h.read('stat_radar')).state, 'AVAILABLE');
  assert.equal(packCalls, 1);

  // When every reader of every section has aborted, the pack request is aborted and the next read starts a new one.
  const h2 = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW});
  const a = new AbortController(), b = new AbortController();
  const ra = h2.read('stat_radar', undefined, {signal: a.signal}), rb = h2.read('market_snapshot', undefined, {signal: b.signal});
  a.abort();
  b.abort();
  assert.equal((await ra).reason, 'CANCELED');
  assert.equal((await rb).reason, 'CANCELED');
  const retry = h2.read('market_snapshot');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(packCalls, 3, 'the cancelled pack request is not reused');
  releases[2]();
  assert.equal((await retry).state, 'AVAILABLE');
});

test('#721 a18b4ea8 review: a pending synthetic answer of a session ended by disconnect + connect is CANCELED', async () => {
  let release;
  const gateP = new Promise(r => { release = r; });
  const base = hookup.syntheticSupplier(pack);
  const slow = {...base, fetch: async (...a) => { await gateP; return base.fetch(...a); }};
  const h = hookup.createHookup({supplier: slow, now: NOW});
  const seen = [];
  h.subscribe(r => seen.push(r.state));
  const pending = h.read('stat_radar');
  h.disconnect();
  await h.connect();
  assert.notEqual(slow.session(), 1, 'a reconnect never reuses the old session number');
  release();
  const r = await pending;
  assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'CANCELED', null]);
  assert.equal(h.peek('stat_radar'), null, 'the old answer is not kept');
  assert.ok(!seen.includes('AVAILABLE'), 'no subscriber is told AVAILABLE');
  assert.equal((await h.read('stat_radar')).state, 'AVAILABLE', 'the new session reads for itself');
});

test('#721 a18b4ea8 review: once every waiter aborted, a retry starts its own request and is AVAILABLE', async () => {
  let calls = 0;
  const releases = [];
  const base = hookup.syntheticSupplier(pack);
  const slow = {...base, fetch: async (...a) => { calls++; await new Promise(r => releases.push(r)); return base.fetch(...a); }};
  const h = hookup.createHookup({supplier: slow, now: NOW});
  const first = new AbortController();
  const p1 = h.read('stat_radar', undefined, {signal: first.signal});
  first.abort();
  assert.equal((await p1).reason, 'CANCELED');
  const p2 = h.read('stat_radar');
  assert.equal(calls, 2, 'the retry does not join the cancelled request');
  releases[1]();
  assert.equal((await p2).state, 'AVAILABLE', 'the retry is not blocked by the cancelled request');
  releases[0]();   // the cancelled request settles late and writes nothing back
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.peek('stat_radar').state, 'AVAILABLE');
});

test('P1: the real owner reader (kis-private.js) behind kisSupplier: the pack once per session, 404 FAILED, a broken pack FAILED SECTION_INVALID', async () => {
  const kisPrivate = require('../web_app/kis-private.js');
  const ORIGIN = 'https://private-worker.example';
  const good = {schema: 'screen-population-pack/2', population_id: 'operating', data_kind: 'OWNER_PRIVATE', generation_id: 'synthetic-generation',
    evaluation_day: DAY, companies: clone(pack.sections.operating_pack.companies),
    hookup_sections: {peer_comparisons: clone(pack.sections.peer_comparisons), technical_indicators: clone(pack.sections.technical_indicators)}};
  const make = answers => {
    const sent = [], queue = [...answers];
    const google = {accounts: {oauth2: {initTokenClient: cfg => ({requestAccessToken: () => cfg.callback({access_token: 'synthetic-token', expires_in: '3600', scope: 'openid email'})})}}};
    const send = async (url, init) => { sent.push({url, init}); const a = queue.shift(); return {status: a.status, ok: a.status >= 200 && a.status < 300, json: async () => clone(a.body)}; };
    const client = kisPrivate.createClient({win: {google}, clientId: 'synthetic-client', origin: ORIGIN, send, now: NOW});
    return {sent, h: hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW})};
  };
  // A Worker without the route (the private Worker change not deployed yet): FAILED with the Worker's code, nothing kept.
  let {sent, h} = make([{status: 404, body: {error: {code: 'ROUTE_NOT_FOUND'}}}, {status: 404, body: {error: {code: 'KIS_SERIES_NOT_FOUND'}}}]);
  assert.deepEqual([(await h.read('operating_pack')).state, (await h.read('operating_pack')).reason], ['NOT_SIGNED_IN', 'AUTH_REQUIRED']);
  assert.equal(sent.length, 0);
  await h.connect();
  let r = await h.read('operating_pack');
  assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'ROUTE_NOT_FOUND', null]);
  r = await h.read('market_snapshot');
  assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'NOT_PUBLISHED', null]);
  assert.deepEqual(sent.map(x => x.url), [ORIGIN + kisPrivate.ROUTE.pack + '?population=operating', ORIGIN + kisPrivate.ROUTE.pack + '?population=operating']);
  // A pack: one request for every pack section of the session; hookup_sections are taken off the operating_pack value.
  ({sent, h} = make([{status: 200, body: good}]));
  await h.connect();
  const [op, peers, radarR] = await Promise.all([h.read('operating_pack'), h.read('peer_comparisons'), h.read('stat_radar')]);
  assert.deepEqual([op.state, op.boundary, op.priceSource, op.asOf], ['AVAILABLE', 'OWNER_PRIVATE', 'KIS', DAY]);
  assert.equal(Object.hasOwn(op.value, 'hookup_sections'), false);
  assert.equal(peers.state, 'AVAILABLE');
  assert.deepEqual([radarR.state, radarR.reason], ['FAILED', 'NOT_PUBLISHED']);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].init.headers, {Authorization: 'Bearer synthetic-token'});
  // A pack that is not /2 of the operating population fails closed for every pack section.
  ({sent, h} = make([{status: 200, body: {...good, schema: 'screen-population-pack/1'}}]));
  await h.connect();
  r = await h.read('operating_pack');
  assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'SECTION_INVALID', null]);
});

test('Codex #728 review: a pack answer of null, an array, a string or an unreadable body is FAILED SECTION_INVALID through the real reader', async () => {
  const kisPrivate = require('../web_app/kis-private.js');
  for (const [label, answer] of [['null', () => null], ['array', () => []], ['string', () => 'x'], ['unparsable', () => { throw new SyntaxError('bad'); }]]) {
    const google = {accounts: {oauth2: {initTokenClient: cfg => ({requestAccessToken: () => cfg.callback({access_token: 'synthetic-token', expires_in: '3600', scope: 'openid email'})})}}};
    const send = async () => ({status: 200, ok: true, json: async () => answer()});
    const client = kisPrivate.createClient({win: {google}, clientId: 'synthetic-client', origin: 'https://private-worker.example', send, now: NOW});
    const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW});
    await h.connect();
    for (const section of ['operating_pack', 'market_snapshot']) {
      const r = await h.read(section);
      assert.deepEqual([r.state, r.reason, r.value], ['FAILED', 'SECTION_INVALID', null], label + ' ' + section);
    }
  }
});

// DC-109 login step: ownerClient (the page's owner-private client over app-config.js) with the real kis-private.js.
function loginWindow({active = true, loads = true, defines = true} = {}) {
  const calls = [], head = [];
  const el = tag => ({tagName: tag.toUpperCase(), remove() { const i = head.indexOf(this); if (i >= 0) head.splice(i, 1); }});
  const win = {
    navigator: {userActivation: {isActive: active}},
    fetch: async (url, init) => { calls.push({url, init}); return {status: 404, ok: false, json: async () => ({error: {code: 'ROUTE_NOT_FOUND'}})}; },
    document: {
      createElement: el,
      getElementById: id => head.find(e => e.id === id) || null,
      head: {append(e) {
        head.push(e);
        setTimeout(() => {
          if (!loads) { e.onerror(); return; }
          if (e.tagName === 'SCRIPT' && defines) win.google = {accounts: {oauth2: {initTokenClient: cfg => ({requestAccessToken: () => { win.asked = (win.asked || 0) + 1;
            cfg.callback({access_token: ['synthetic', 'sign', 'in'].join('-'), expires_in: '3600', scope: 'openid email'}); }})}}};
          e.onload();
        }, 0);
      }},
    },
  };
  return {win, calls, head};
}
const LOGIN_CONFIG = {googleSheetsClientId: 'synthetic-client', privateHistoryEnabled: true, privateHistoryWorkerOrigin: 'https://private-worker.example'};

test('login step: ownerClient is null without the configuration, so the supplier stays LOCKED SUPPLIER_NOT_CONFIGURED', async () => {
  const kisPrivate = require('../web_app/kis-private.js');
  const {win, calls} = loginWindow();
  for (const config of [undefined, null, {}, {...LOGIN_CONFIG, privateHistoryEnabled: false}, {...LOGIN_CONFIG, googleSheetsClientId: ''},
    {...LOGIN_CONFIG, privateHistoryWorkerOrigin: 'http://private-worker.example'}, {...LOGIN_CONFIG, privateHistoryWorkerOrigin: 'https://private-worker.example/x'}]) {
    assert.equal(hookup.ownerClient({win, kisPrivate, config}), null, JSON.stringify(config));
  }
  assert.equal(hookup.ownerClient({win, kisPrivate: null, config: LOGIN_CONFIG}), null);
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client: null}), now: NOW});
  const r = await h.read('operating_pack');
  assert.deepEqual([r.state, r.reason, calls.length], ['LOCKED', 'SUPPLIER_NOT_CONFIGURED', 0]);
});

test('login step: nothing is requested before a click; the first click loads GIS (style, then script), the next signs in; then the Worker', async () => {
  const kisPrivate = require('../web_app/kis-private.js');
  const {win, calls, head} = loginWindow();
  const client = hookup.ownerClient({win, kisPrivate, config: LOGIN_CONFIG});
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client}), now: NOW});
  let r = await h.read('operating_pack');
  assert.deepEqual([r.state, r.reason, calls.length, head.length], ['NOT_SIGNED_IN', 'AUTH_REQUIRED', 0, 0]);
  // Outside a user activation: refused, nothing added.
  win.navigator.userActivation.isActive = false;
  await assert.rejects(h.connect(), /LOGIN_UNAVAILABLE/);
  assert.equal(head.length, 0);
  win.navigator.userActivation.isActive = true;
  assert.deepEqual(await h.connect(), {prepared: true});
  assert.deepEqual(head.map(e => [e.tagName, e.href || e.src, e.referrerPolicy]), [['LINK', 'https://accounts.google.com/gsi/style', 'no-referrer'],
    ['SCRIPT', 'https://accounts.google.com/gsi/client', 'no-referrer']]);
  assert.equal(head[0].id, 'googleidentityservice_button_styles');
  assert.deepEqual([win.asked || 0, calls.length, (await h.read('operating_pack')).state], [0, 0, 'NOT_SIGNED_IN']);
  await h.connect();
  assert.equal(win.asked, 1);
  r = await h.read('operating_pack');
  assert.deepEqual([r.state, r.reason], ['FAILED', 'ROUTE_NOT_FOUND']);
  assert.deepEqual(calls.map(c => [c.url.startsWith(LOGIN_CONFIG.privateHistoryWorkerOrigin + '/'), c.init.credentials, c.init.headers.Authorization.startsWith('Bearer ')]), [[true, 'omit', true]]);
  assert.equal(head.length, 2, 'GIS is added once');
});

test('login step: a GIS file that does not load leaves nothing behind and says LOGIN_UNAVAILABLE', async () => {
  const kisPrivate = require('../web_app/kis-private.js');
  const {win, calls, head} = loginWindow({loads: false});
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client: hookup.ownerClient({win, kisPrivate, config: LOGIN_CONFIG})}), now: NOW});
  await assert.rejects(h.connect(), /LOGIN_UNAVAILABLE/);
  assert.deepEqual([head.length, calls.length], [0, 0]);
});

test('Codex #761 0804a2d7 review: a GIS script that loads but defines nothing leaves nothing behind, so retries do not pile up', async () => {
  const kisPrivate = require('../web_app/kis-private.js');
  const {win, calls, head} = loginWindow({defines: false});
  const h = hookup.createHookup({supplier: hookup.kisSupplier({kisPrivate, client: hookup.ownerClient({win, kisPrivate, config: LOGIN_CONFIG})}), now: NOW});
  await assert.rejects(h.connect(), /LOGIN_UNAVAILABLE/);
  await assert.rejects(h.connect(), /LOGIN_UNAVAILABLE/);
  assert.deepEqual([head.length, calls.length], [0, 0]);
});
