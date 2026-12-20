'use strict';
// Synthetic only (SYN companies, 2099 days, a stand-in token). Run: node --test private-live.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const live = require('./private-live.js');
const hookup = require('./private-hookup.js');
const kisPrivate = require('../web_app/kis-private.js');
const base = require('../web_app_scope/scope-public-live.js');

const ORIGIN = 'https://private-worker.example';
const DAY = '2099-01-02';
const tick = () => new Promise(r => setTimeout(r, 0));

function publication(day = DAY) {
  const row = (rank, total) => ({total, rank, axes: {Q: {score: 60}, G: {score: 55}, V: {score: 50}}, factors: {}, qg_reference_order: rank});
  return {publication_id: 'syn-pub-1', calc_version: 'syn', population: {version: 'syn-pop-1'}, price_source: {provider: 'KIS'},
    times: {price_basis_date: day, generated_at: day + 'T06:00:00Z'}, coverage: {ranked: 2},
    rows: {'NYSE:SYNA': row(1, 70), 'NYSE:SYNB': row(2, 65)}};
}
const doc = (kind, extra = {}, day = DAY) => ({schema: kisPrivate.PRIVATE_SCHEMA[kind], edition_day: day, ...extra});
const QGV = (day = DAY, extra = {}) => doc('qgv', {price_source: 'KIS_CLOSE', price_source_since: '2099-01-02', publication: publication(day), ...extra}, day);
const NAMES = {classification_version: 'syn-class-1', sectors: [{id: 'S1', name: '합성 섹터'}], industries: [{id: 'I1', name: '합성 하위', parent: 'S1'}]};
const CLASS = (day = DAY) => doc('classification', {classification: {schema: 'screen-public-classification/1', data_kind: 'SYNTHETIC',
  publication_id: 'syn-pub-1', evaluation_day: day, population_id: 'operating', population_version: 'syn-pop-1',
  classification_version: 'syn-class-1', country_dictionary_version: base.CLASS_COUNTRY_VERSION,
  companies: {columns: ['company_id', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code', 'headquarters_code', 'reporting_form', 'country_tags_available'],
    rows: [['NYSE:SYNA', 'S1', 'I1', 'assigned', null, null, '10-K', false], ['NYSE:SYNB', 'S1', null, 'sector_only', null, null, '10-K', false]]}}}, day);
// Stand-in validators (the real ones are exercised below): validate for the IEX baseline, validateKis for a KIS edition.
const QgvOfficial = {validate: async p => p, validateKis: async p => p, provider: p => (p.price_source.provider === 'KIS' ? 'KIS' : 'IEX'), FRESH_SESSIONS: 2, nyToday: () => DAY, sessionsAfter: () => 0};
const G = {QgvOfficial, fetch: async () => ({status: 404, ok: false})};

// A world: a signed-in-able owner client over the real kis-private.js, a programmable Worker, the reader over the real public one.
function world({answer} = {}) {
  const calls = [], pending = [];
  const win = {google: {accounts: {oauth2: {initTokenClient: cfg => ({requestAccessToken: () => cfg.callback({access_token: ['syn', 'token'].join('-'), expires_in: '3600', scope: 'openid email'})})}}}};
  const respond = (status, body) => ({status, ok: status >= 200 && status < 300, json: async () => body});
  const send = (url, init) => { calls.push({url, init}); return new Promise((resolve, reject) => pending.push({url, resolve: (s, b) => resolve(respond(s, b)), reject})); };
  const client = kisPrivate.createClient({win, clientId: 'syn-client', origin: ORIGIN, send});
  const reader = live.createPrivateLive({base, client, win: {IS2Scope: {classificationNames: NAMES}}, synthetic: true});
  // Auto answers: answer(path, query) -> [status, body] | null (leave pending).
  const auto = async () => { for (let i = 0; i < 20; i++) { await tick(); while (pending.length) { const p = pending.shift(); const u = new URL(p.url); const a = answer ? answer(u.pathname, u.search) : null; if (a) p.resolve(...a); else { pending.unshift(p); return; } } } };
  return {client, reader, calls, pending, auto};
}
const routes = (calls) => calls.map(c => new URL(c.url).pathname + new URL(c.url).search);
const ok = (bodies) => (path, query) => { const k = path + query; return Object.hasOwn(bodies, k) ? bodies[k] : [503, {error: {code: 'PRIVATE_NOT_READY'}}]; };

test('before a sign-in: signal is null and nothing is requested', async () => {
  const {reader, calls} = world();
  assert.equal(reader.signal(), null);
  assert.deepEqual(await reader.load(G), {ok: false, reason: 'AUTH_REQUIRED'});
  assert.deepEqual(await reader.loadCompany('charts', 'SYNA', G), {ok: false, reason: 'AUTH_REQUIRED'});
  assert.deepEqual(await reader.loadMacro({MacroEvidence: {validate: v => v}}), {ok: false, reason: 'AUTH_REQUIRED'});
  assert.equal(calls.length, 0);
  // The public reader's names are kept (the screen still uses them).
  for (const k of ['fromOfficial', 'joinClassification', 'sameOrigin', 'loadNews', 'loadLights']) assert.equal(typeof reader[k], 'function', k);
});

test('signed in: load reads the edition and the classification once each and joins them', async () => {
  const w = world({answer: ok({'/private/qgv': [200, QGV()], '/private/classification': [200, CLASS()]})});
  await w.client.connect();
  const s = w.reader.signal();
  assert.equal(typeof s, 'number');
  const p = w.reader.load(G); await w.auto(); const r = await p;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(routes(w.calls).sort(), ['/private/classification', '/private/qgv']);
  for (const c of w.calls) assert.deepEqual([c.init.method, c.init.credentials, c.init.cache, c.init.redirect, c.init.headers.Authorization.startsWith('Bearer ')], ['GET', 'omit', 'no-store', 'error', true]);
  assert.deepEqual([r.data.source.kind, r.data.source.edition_day, r.data.source.price_source, r.data.source.price_source_since, r.data.source.classification_reason],
    ['PRIVATE_EDITION', DAY, 'KIS_CLOSE', '2099-01-02', null]);
  assert.deepEqual(r.data.sectors.map(x => x.id), ['S1']);
  // A second load in the same session asks nothing again.
  const again = await w.reader.load(G);
  assert.equal(again.ok, true);
  assert.equal(w.calls.length, 2);
});

test('the classification is optional: the edition loads and says why it has none', async () => {
  for (const [answer, why] of [[[503, {error: {code: 'PRIVATE_NOT_READY'}}], 'PRIVATE_NOT_READY'],
    [[200, doc('classification', {classification: null})], 'PRIVATE_DOC_INVALID'],
    [[200, (() => { const c = CLASS(); c.classification.publication_id = 'other'; return c; })()], 'CLASSIFICATION_PUBLICATION_MISMATCH']]) {
    const w = world({answer: ok({'/private/qgv': [200, QGV()], '/private/classification': answer})});
    await w.client.connect();
    const p = w.reader.load(G); await w.auto(); const r = await p;
    assert.deepEqual([r.ok, r.data.source.classification_reason, r.data.rows.length], [true, why, 2], why);
  }
});

test('load fails closed on the edition: no edition, a wrong schema, a basis day that is not the edition day, an unknown price source', async () => {
  const cases = [[[503, {error: {code: 'PRIVATE_NOT_READY'}}], 'PRIVATE_NOT_READY'],
    [[200, {...QGV(), schema: kisPrivate.PRIVATE_SCHEMA.qgv.replace('/1', '/2')}], 'PRIVATE_DOC_INVALID'],
    [[200, {...QGV(), edition_day: '2099-02-30'}], 'PRIVATE_DOC_INVALID'],
    [[200, QGV(DAY, {publication: publication('2099-01-01')})], 'PRIVATE_DOC_INVALID'],
    [[200, QGV(DAY, {price_source: 'IEX'})], 'PRIVATE_DOC_INVALID'],
    [[502, {error: {code: 'PRIVATE_ASSET_INVALID'}}], 'PRIVATE_ASSET_INVALID'],
    [[404, null], 'ROUTE_NOT_FOUND'], [[500, null], 'UPSTREAM_UNAVAILABLE']];
  for (const [answer, why] of cases) {
    const w = world({answer: ok({'/private/qgv': answer, '/private/classification': [200, CLASS()]})});
    await w.client.connect();
    const p = w.reader.load(G); await w.auto();
    assert.deepEqual(await p, {ok: false, reason: why}, why);
  }
  // The baseline edition keeps its 11/11 basis day under a later edition day.
  const baseline = publication('2026-11-11'); baseline.price_source = {provider: 'IEX_HIST'};
  const w = world({answer: ok({'/private/qgv': [200, QGV(DAY, {price_source: 'BASELINE_20261111', price_source_since: null, publication: baseline})], '/private/classification': [503, {error: {code: 'PRIVATE_NOT_READY'}}]})});
  await w.client.connect();
  const p = w.reader.load(G); await w.auto();
  assert.equal((await p).ok, true);
});

test('a company: only its three routes, each once; one failure stays that company\'s', async () => {
  const w = world({answer: ok({'/private/charts?company=SYNA': [200, doc('charts', {key: 'SYNA', trends: {}})],
    '/private/relations?company=SYNA': [404, {error: {code: 'PRIVATE_COMPANY_NOT_FOUND'}}],
    '/private/charts?company=SYNB': [200, doc('charts', {key: 'SYNB'})]})});
  await w.client.connect();
  const ps = [w.reader.loadCompany('charts', 'SYNA', G), w.reader.loadCompany('charts', 'SYNA', G), w.reader.loadCompany('relations', 'SYNA', G),
    w.reader.loadCompany('disclosures', 'SYNA', G), w.reader.loadCompany('charts', 'SYNB', G)];
  await w.auto();
  const [a, a2, rel, dis, b] = await Promise.all(ps);
  assert.equal(a.ok, true); assert.equal(a2.doc, a.doc, 'one request, one answer');
  assert.deepEqual(rel, {ok: false, reason: 'PRIVATE_COMPANY_NOT_FOUND'});
  assert.deepEqual(dis, {ok: false, reason: 'PRIVATE_NOT_READY'});
  assert.equal(b.ok, true);
  assert.deepEqual(routes(w.calls).sort(), ['/private/charts?company=SYNA', '/private/charts?company=SYNB', '/private/disclosures?company=SYNA', '/private/relations?company=SYNA']);
  // Kept for the session; a failure is asked again (only when the screen asks, on a press).
  assert.equal((await w.reader.loadCompany('charts', 'SYNA', G)).doc, a.doc);
  const again = w.reader.loadCompany('relations', 'SYNA', G); await w.auto(); await again;
  assert.equal(w.calls.length, 5);
  assert.ok(Object.isFrozen(a.doc));
});

test('a company answer must be the company asked and the route\'s document; bad keys and kinds are refused without a request', async () => {
  const w = world({answer: ok({'/private/charts?company=SYNA': [200, doc('charts', {key: 'SYNB'})], '/private/disclosures?company=SYNA': [200, doc('relations', {key: 'SYNA'})]})});
  await w.client.connect();
  const ps = [w.reader.loadCompany('charts', 'SYNA', G), w.reader.loadCompany('disclosures', 'SYNA', G)];
  await w.auto();
  assert.deepEqual(await Promise.all(ps), [{ok: false, reason: 'PRIVATE_DOC_INVALID'}, {ok: false, reason: 'PRIVATE_DOC_INVALID'}]);
  const n = w.calls.length;
  for (const [kind, key] of [['qgv', 'SYNA'], ['prices', 'SYNA'], ['charts', 'syna'], ['charts', 'SYNA?x'], ['charts', ''], ['charts', null], ['charts', 'ABCDEFGHIJK']])
    assert.deepEqual(await w.reader.loadCompany(kind, key, G), {ok: false, reason: 'REQUEST_INVALID'}, kind + ' ' + key);
  assert.equal(w.calls.length, n);
});

test('one session, one edition: a document of another edition is PRIVATE_EDITION_CHANGED', async () => {
  const w = world({answer: ok({'/private/qgv': [200, QGV()], '/private/classification': [200, CLASS()],
    '/private/charts?company=SYNA': [200, doc('charts', {key: 'SYNA'}, '2099-01-03')]})});
  await w.client.connect();
  let p = w.reader.load(G); await w.auto(); assert.equal((await p).ok, true);
  p = w.reader.loadCompany('charts', 'SYNA', G); await w.auto();
  assert.deepEqual(await p, {ok: false, reason: 'PRIVATE_EDITION_CHANGED'});
});

test('a sign-out or a new sign-in while a read runs: the late answer is dropped, and the new session asks again', async () => {
  const w = world();
  await w.client.connect();
  const s1 = w.reader.signal();
  const p = w.reader.loadCompany('charts', 'SYNA', G);
  const l = w.reader.load(G);
  await tick();
  assert.equal(w.pending.length, 3);
  w.client.disconnect();
  assert.equal(w.reader.signal(), null);
  for (const x of w.pending.splice(0)) x.resolve(200, x.url.includes('charts') ? doc('charts', {key: 'SYNA'}) : x.url.endsWith('qgv') ? QGV() : CLASS());
  assert.deepEqual(await p, {ok: false, reason: 'CANCELED'});
  assert.deepEqual(await l, {ok: false, reason: 'CANCELED'});
  await w.client.connect();
  assert.notEqual(w.reader.signal(), s1);
  const q = w.reader.loadCompany('charts', 'SYNA', G);
  await tick();
  assert.equal(w.pending.length, 1, 'nothing of the old session is reused');
  w.pending.shift().resolve(200, doc('charts', {key: 'SYNA'}));
  assert.equal((await q).ok, true);
});

test('a 403 signs out (the session number changes) and is said as AUTH_FORBIDDEN', async () => {
  const w = world({answer: ok({'/private/charts?company=SYNA': [403, {error: {code: 'AUTH_FORBIDDEN'}}]})});
  await w.client.connect();
  const p = w.reader.loadCompany('charts', 'SYNA', G); await w.auto();
  assert.deepEqual(await p, {ok: false, reason: 'AUTH_FORBIDDEN'});
  assert.equal(w.reader.signal(), null);
});

test('loadMacro reads /private/macro once and checks the evidence with the site\'s own validator', async () => {
  const evidence = {schema: 'macro-evidence/2', kind: 'MACRO_EVIDENCE_LINES'};
  const w = world({answer: ok({'/private/macro': [200, doc('macro', {evidence, lights: {}})]})});
  await w.client.connect();
  const seen = [];
  let p = w.reader.loadMacro({MacroEvidence: {validate: v => { seen.push(v); return v; }}}); await w.auto();
  const r = await p;
  assert.deepEqual([r.ok, r.payload.schema, seen.length], [true, 'macro-evidence/2', 1]);
  // Kept once validated: no second request and no second check in the session.
  p = w.reader.loadMacro({MacroEvidence: {validate: () => null}}); await w.auto();
  assert.equal((await p).ok, true);
  assert.deepEqual([w.calls.length, seen.length], [1, 1]);
  assert.deepEqual(await w.reader.loadMacro({}), {ok: false, reason: 'MACRO_READER_MISSING'});
});

test('install: only over the public reader with an owner client; the screen\'s hookup and the reader share one client', () => {
  const config = {googleSheetsClientId: 'syn-client', privateHistoryEnabled: true, privateHistoryWorkerOrigin: ORIGIN};
  const mk = (cfg) => ({fetch: async () => ({status: 404, ok: false}), IS2Scope: {live: base}, IS2ScopeParts: {privateHookup: hookup}, IS2: {kisPrivate}, InvestmentAppConfig: cfg});
  const none = mk({});
  assert.equal(live.install(none), null);
  assert.equal(none.IS2Scope.live, base);
  const win = mk(config);
  const r = live.install(win);
  assert.ok(r && win.IS2Scope.live === r && typeof r.signal === 'function' && typeof r.loadCompany === 'function');
  assert.equal(hookup.ownerClient({win, kisPrivate, config}), hookup.ownerClient({win, kisPrivate, config}), 'one client per window');
  assert.equal(r.signal(), null);
  assert.equal(live.install({}), null);
});

test('privateGet (kis-private.js): exact URLs and queries, refusals before any request', async () => {
  const w = world({answer: ok({})});
  await assert.rejects(w.client.privateGet('qgv', null), /AUTH_REQUIRED/);
  await w.client.connect();
  for (const [k, key] of [['qgv', 'SYNA'], ['charts', null], ['nope', null], ['charts', 'SY NA']]) await assert.rejects(w.client.privateGet(k, key), /REQUEST_INVALID|ROUTE_UNKNOWN/);
  assert.equal(w.calls.length, 0);
  const ps = Object.keys(kisPrivate.PRIVATE_ROUTE).map(k => w.client.privateGet(k, kisPrivate.PRIVATE_COMPANY.includes(k) ? 'SYN-A' : null).catch(e => e.message));
  await w.auto();
  assert.deepEqual(await Promise.all(ps), Array(6).fill('PRIVATE_NOT_READY'));
  assert.deepEqual(w.calls.map(c => c.url), ['/private/qgv', '/private/classification', '/private/macro', '/private/charts?company=SYN-A',
    '/private/relations?company=SYN-A', '/private/disclosures?company=SYN-A'].map(x => ORIGIN + x));
});

test('without the test option a SYNTHETIC classification never joins (real files must be OPERATING)', async () => {
  const w = world({answer: ok({'/private/qgv': [200, QGV()], '/private/classification': [200, CLASS()]})});
  const strict = live.createPrivateLive({base, client: w.client, win: {IS2Scope: {classificationNames: NAMES}}});
  await w.client.connect();
  const p = strict.load(G); await w.auto(); const r = await p;
  assert.deepEqual([r.ok, r.data.source.classification_reason], [true, 'CLASSIFICATION_DATA_KIND']);
});

// Codex #806 repro 1 / bot finding 2: a document that fails a later check is not kept, so the next ask reads it again.
test('a document that fails a later check is dropped: macro evidence, the edition and the classification are read again', async () => {
  const evidence = {schema: 'macro-evidence/2', kind: 'MACRO_EVIDENCE_LINES'};
  let n = 0;
  const w = world({answer: (path) => {
    n++;
    if (path === '/private/macro') return [200, doc('macro', {evidence: n === 1 ? null : evidence, lights: {}})];
    return null;
  }});
  await w.client.connect();
  const E = {MacroEvidence: {validate: v => (v && v.schema ? v : null)}};
  let p = w.reader.loadMacro(E); await w.auto();
  assert.deepEqual(await p, {ok: false, reason: 'MACRO_INVALID'});
  p = w.reader.loadMacro(E); await w.auto();
  const r = await p;
  assert.deepEqual([r.ok, r.payload.schema, w.calls.length], [true, 'macro-evidence/2', 2]);
  // Kept once it passes.
  assert.equal((await w.reader.loadMacro(E)).ok, true);
  assert.equal(w.calls.length, 2);

  let q = 0, c = 0;
  const v = world({answer: (path) => {
    if (path === '/private/qgv') { q++; return [200, q === 1 ? QGV(DAY, {publication: {...publication(), times: null}}) : QGV()]; }
    if (path === '/private/classification') { c++; return [200, c === 1 ? doc('classification', {classification: null}) : CLASS()]; }
    return null;
  }});
  await v.client.connect();
  const bad = {...G, QgvOfficial: {...QgvOfficial, validateKis: async pub => { if (!pub.times) throw Error('OFFICIAL_INVALID'); return pub; }}};
  let l = v.reader.load(bad); await v.auto();
  assert.deepEqual(await l, {ok: false, reason: 'OFFICIAL_INVALID'});
  l = v.reader.load(bad); await v.auto();
  const x = await l;
  assert.deepEqual([x.ok, x.data.source.classification_reason, q, c], [true, null, 2, 2], 'both read again, then joined');
});

// Codex #806 repro 2 / r4991164814: each price source through its own REAL validator (qgv-official.js), no stand-in.
const RealOfficial = require('../web_assets/qgv-official.js');
const fixture = require('../../../../tools/qgv_official_fixture.js');
const realRun = async (qgv, g = {...G, QgvOfficial: RealOfficial}) => {
  const w = world({answer: ok({'/private/qgv': [200, qgv], '/private/classification': [503, {error: {code: 'PRIVATE_NOT_READY'}}]})});
  await w.client.connect();
  const p = w.reader.load(g); await w.auto();
  return p;
};
const IEX = () => JSON.parse(fixture.PUB_TEXT), BASIS = IEX().times.price_basis_date;
const kisDoc = (pub = fixture.kisVariant(), extra = {}, day = pub.times.price_basis_date) => doc('qgv', {price_source: 'KIS_CLOSE', price_source_since: day, publication: pub, ...extra}, day);
const baseDoc = (pub = IEX(), extra = {}, day = BASIS) => doc('qgv', {price_source: 'BASELINE_20261111', price_source_since: null, publication: pub, ...extra}, day);

test('real validators: validate takes only the IEX baseline, validateKis only a KIS edition, provider() tells which', async () => {
  const kis = fixture.kisVariant(), iex = IEX();
  assert.equal(await RealOfficial.validateKis(kis), kis);
  assert.equal(RealOfficial.provider(kis), 'KIS');
  assert.equal(await RealOfficial.validate(iex), iex);
  assert.equal(RealOfficial.provider(iex), 'IEX');
  await assert.rejects(RealOfficial.validate(fixture.kisVariant()), /OFFICIAL_INVALID/);
  await assert.rejects(RealOfficial.validateKis(IEX()), /OFFICIAL_INVALID/);
  assert.equal(RealOfficial.provider({}), null);
  // The IEX constants are untouched.
  assert.deepEqual([RealOfficial.PRICE_SOURCE.provider, RealOfficial.MONTH_END.store, RealOfficial.STATUS_CODES.includes('NO_IEX_TRADE')], ['IEX_HIST', 'iex-monthend/1', true]);
  assert.equal(RealOfficial.KIS_STATUS_CODES.includes('NO_IEX_TRADE'), false);
});

test('KIS_CLOSE edition: a valid one loads through validateKis; every broken one is refused by the real validator or the reader', async () => {
  let iexCalls = 0, kisCalls = 0;
  const spy = {...G, QgvOfficial: {...RealOfficial, validate: async p => { iexCalls++; return RealOfficial.validate(p); }, validateKis: async p => { kisCalls++; return RealOfficial.validateKis(p); }}};
  const good = await realRun(kisDoc(), spy);
  assert.deepEqual([good.ok, good.data.source.price_source, good.data.source.edition_day, good.data.source.price_source_since, iexCalls, kisCalls], [true, 'KIS_CLOSE', BASIS, BASIS, 0, 1]);
  const v = fixture.kisVariant;
  const cases = [
    ['an IEX source in a KIS edition', kisDoc(IEX()), 'PRIVATE_PRICE_SOURCE_MISMATCH'],
    ['another provider', kisDoc(v(p => { p.price_source.provider = 'KIS_OTHER'; })), 'PRIVATE_PRICE_SOURCE_MISMATCH'],
    ['another feed', kisDoc(v(p => { p.price_source.feed = 'TOPS 1.6'; })), 'OFFICIAL_INVALID'],
    ['another basis kind', kisDoc(v(p => { p.price_source.basis_kind = 'IEX_LAST_REGULAR_SESSION_TRADE'; })), 'OFFICIAL_INVALID'],
    ['another currency', kisDoc(v(p => { p.price_source.currency = 'KRW'; })), 'OFFICIAL_INVALID'],
    ['another adjustment basis', kisDoc(v(p => { p.price_source.adjustment_basis = 'SPLIT_ADJUSTED'; })), 'OFFICIAL_INVALID'],
    ['the IEX month-end store', kisDoc(v(p => { p.price_source.month_end.store = 'iex-monthend/1'; })), 'OFFICIAL_INVALID'],
    ['the IEX attribution', kisDoc(v(p => { p.attribution = {...RealOfficial.ATTRIBUTION}; })), 'OFFICIAL_INVALID'],
    ['an IEX status code', kisDoc(v(p => { const k = Object.keys(p.rows).find(x => p.rows[x].price_status === 'NO_KIS_CLOSE'); p.rows[k].price_status = 'NO_IEX_TRADE'; })), 'OFFICIAL_INVALID'],
    ['a last-trade session close', kisDoc(v(p => { p.times.price_session_close_at = p.times.price_basis_date + 'T20:00:00Z'; })), 'OFFICIAL_INVALID'],
    ['times basis day not the source basis day', kisDoc(v(p => { p.times.price_basis_date = '2026-10-12'; }), {}, BASIS), 'OFFICIAL_INVALID'],
    ['a basis day that is no NYSE session', kisDoc(v(p => { for (const o of [p.price_source]) { o.basis_date = '2026-10-10'; o.requested_basis_date = '2026-10-10'; } p.times.price_basis_date = '2026-10-10'; })), 'OFFICIAL_INVALID'],
    ['a basis day that is not the edition day', kisDoc(v(), {}, '2026-10-14'), 'PRIVATE_DOC_INVALID'],
    ['no switch day', kisDoc(v(), {price_source_since: null}), 'PRIVATE_DOC_INVALID'],
    ['a switch day after the edition day', kisDoc(v(), {price_source_since: '2026-10-14'}), 'PRIVATE_DOC_INVALID'],
    ['a broken row', kisDoc(v(p => { Object.values(p.rows)[0].total = 'x'; })), 'OFFICIAL_INVALID'],
    ['a population digest that does not match', kisDoc(v(p => { p.population.pooled_digest = '0'.repeat(64); })), 'OFFICIAL_INVALID']];
  for (const [name, qgv, why] of cases) assert.deepEqual(await realRun(qgv, spy), {ok: false, reason: why}, name);
  assert.equal(iexCalls, 0, 'the IEX validator never sees a KIS edition');
});

test('BASELINE_20261111 edition: the IEX baseline through validate; no KIS, no switch day, no basis after 11/11 or the edition', async () => {
  let kisCalls = 0;
  const spy = {...G, QgvOfficial: {...RealOfficial, validateKis: async p => { kisCalls++; return RealOfficial.validateKis(p); }}};
  const b = await realRun(baseDoc(IEX(), {}, '2026-11-12'), spy);
  assert.deepEqual([b.ok, b.data.source.price_source, b.data.source.price_basis_date, b.data.source.edition_day], [true, 'BASELINE_20261111', BASIS, '2026-11-12']);
  const cases = [
    ['a KIS publication', baseDoc(fixture.kisVariant()), 'PRIVATE_PRICE_SOURCE_MISMATCH'],
    ['a switch day', baseDoc(IEX(), {price_source_since: BASIS}), 'PRIVATE_DOC_INVALID'],
    ['a basis after the edition day', baseDoc(IEX(), {}, '2026-10-12'), 'PRIVATE_DOC_INVALID'],
    ['another IEX feed', baseDoc(fixture.variant('target_live_unplaced_valid', p => { p.price_source.feed = 'DEEP'; })), 'OFFICIAL_INVALID'],
    ['an unknown price source', baseDoc(IEX(), {price_source: 'IEX'}), 'PRIVATE_DOC_INVALID']];
  for (const [name, qgv, why] of cases) assert.deepEqual(await realRun(qgv, spy), {ok: false, reason: why}, name);
  const late = IEX(); late.price_source.basis_date = late.price_source.requested_basis_date = late.times.price_basis_date = '2026-11-12';
  assert.deepEqual(await realRun(baseDoc(late, {}, '2026-11-12'), {...G, QgvOfficial: {...RealOfficial, validate: async p => p, provider: () => 'IEX'}}), {ok: false, reason: 'PRIVATE_DOC_INVALID'}, 'a baseline newer than 11/11');
  assert.equal(kisCalls, 0);
  // A reader without the KIS validator fails closed (it never falls back to the IEX one).
  const {validateKis, ...old} = RealOfficial; void validateKis;
  assert.deepEqual(await realRun(kisDoc(), {...G, QgvOfficial: old}), {ok: false, reason: 'PRIVATE_VALIDATOR_MISSING'});
});

// Codex #806 r4991164815: bad answer -> the server is fixed -> the same session reads again -> recovered, for all six routes.
test('cache: on every route a bad answer is not kept, the same session reads again and recovers, and the recovered answer stays kept', async () => {
  const evidence = {schema: 'macro-evidence/2', kind: 'MACRO_EVIDENCE_LINES'};
  const fixed = {qgv: false, classification: false, macro: false, charts: false, relations: false, disclosures: false};
  const answers = {
    '/private/qgv': () => (fixed.qgv ? [200, kisDoc()] : [200, kisDoc(fixture.kisVariant(p => { p.price_source.currency = 'KRW'; }))]),
    '/private/classification': () => (fixed.classification ? [200, CLASS(BASIS)] : [200, doc('classification', {classification: null}, BASIS)]),
    '/private/macro': () => [200, doc('macro', {evidence: fixed.macro ? evidence : {schema: 'bad'}, lights: {}}, BASIS)],
    '/private/charts?company=SYNA': () => (fixed.charts ? [200, doc('charts', {key: 'SYNA'}, BASIS)] : [502, {error: {code: 'PRIVATE_SHARD_INVALID'}}]),
    '/private/relations?company=SYNA': () => [200, doc('relations', {key: fixed.relations ? 'SYNA' : 'SYNB'}, BASIS)],
    '/private/disclosures?company=SYNA': () => (fixed.disclosures ? [200, doc('disclosures', {key: 'SYNA'}, BASIS)] : [200, {...doc('disclosures', {key: 'SYNA'}, BASIS), schema: 'x'}])};
  const w = world({answer: (path, query) => { const f = answers[path + query]; return f ? f() : null; }});
  await w.client.connect();
  const g = {...G, QgvOfficial: RealOfficial, MacroEvidence: {validate: v => (v && v.schema === 'macro-evidence/2' ? v : null)}};
  // Classification needs the real publication's population and day to join; the synthetic CLASS joins the synthetic one only.
  const asks = {
    qgv: () => w.reader.load(g),
    macro: () => w.reader.loadMacro(g),
    charts: () => w.reader.loadCompany('charts', 'SYNA', g),
    relations: () => w.reader.loadCompany('relations', 'SYNA', g),
    disclosures: () => w.reader.loadCompany('disclosures', 'SYNA', g)};
  const count = (r) => routes(w.calls).filter(x => x.startsWith('/private/' + r)).length;
  for (const r of Object.keys(asks)) {
    let p = asks[r](); await w.auto();
    assert.equal((await p).ok, false, r + ' bad');
    p = asks[r](); await w.auto();
    assert.equal((await p).ok, false, r + ' still bad');
    fixed[r] = true;
    p = asks[r](); await w.auto();
    assert.equal((await p).ok, true, r + ' recovered');
    p = asks[r](); await w.auto();
    assert.equal((await p).ok, true, r + ' kept');
    assert.equal(count(r), 3, r + ': two failures, one recovery, then kept');
  }
  // A good entry is never replaced by a later failure: the server breaks again, the session keeps its validated answers.
  for (const r of Object.keys(fixed)) fixed[r] = false;
  for (const r of Object.keys(asks)) { const p = asks[r](); await w.auto(); assert.equal((await p).ok, true, r + ' still the kept one'); assert.equal(count(r), 3); }
  // The classification was bad all along (beside the qgv reads): three failures, then the per-session limit, no fourth request.
  assert.equal(count('classification'), 3);
  // The classification route on its own: bad -> fixed -> same session -> joined, the kept qgv is not asked again.
  let good = false;
  const cw = world({answer: (path) => (path === '/private/qgv' ? [200, QGV()] : path === '/private/classification' ? [200, good ? CLASS() : doc('classification', {classification: null})] : null)});
  await cw.client.connect();
  let l = cw.reader.load(G); await cw.auto();
  assert.equal((await l).data.source.classification_reason, 'PRIVATE_DOC_INVALID');
  good = true;
  l = cw.reader.load(G); await cw.auto();
  const x = await l;
  assert.deepEqual([x.data.source.classification_reason, x.data.rows.length > 0], [null, true]);
  assert.deepEqual(routes(cw.calls).sort(), ['/private/classification', '/private/classification', '/private/qgv']);
});

test('cache: at most 3 failures per read and session (no loop on the Worker); a new sign-in starts over; an old session never fills the new one', async () => {
  let broken = true;
  const w = world({answer: (path) => (path === '/private/charts' ? (broken ? [502, {error: {code: 'PRIVATE_SHARD_INVALID'}}] : [200, doc('charts', {key: 'SYNA'})]) : null)});
  await w.client.connect();
  const ask = async () => { const p = w.reader.loadCompany('charts', 'SYNA', G); await w.auto(); return p; };
  for (let i = 0; i < 3; i++) assert.deepEqual(await ask(), {ok: false, reason: 'PRIVATE_SHARD_INVALID'});
  assert.deepEqual(await ask(), {ok: false, reason: 'PRIVATE_RETRY_LIMIT'});
  assert.equal(w.calls.length, 3, 'no fourth request');
  broken = false;
  assert.deepEqual(await ask(), {ok: false, reason: 'PRIVATE_RETRY_LIMIT'}, 'the limit holds for the session');
  w.client.disconnect(); await w.client.connect();
  assert.equal((await ask()).ok, true, 'a new sign-in reads again');
  assert.equal(w.calls.length, 4);
  // A late answer of the old session: asked, signed out, signed in, then it arrives -> CANCELED and not kept in the new session.
  const v = world();
  await v.client.connect();
  const late = v.reader.loadCompany('charts', 'SYNB', G); await tick();
  v.client.disconnect(); await v.client.connect();
  v.pending.shift().resolve(200, doc('charts', {key: 'SYNB'}));
  assert.deepEqual(await late, {ok: false, reason: 'CANCELED'});
  const again = v.reader.loadCompany('charts', 'SYNB', G); await tick();
  assert.equal(v.calls.length, 2, 'the new session reads it itself');
  v.pending.shift().resolve(200, doc('charts', {key: 'SYNB'}));
  assert.equal((await again).ok, true);
  // Sign-out drops the memory: nothing is answered from it afterwards.
  v.client.disconnect();
  assert.deepEqual(await v.reader.loadCompany('charts', 'SYNB', G), {ok: false, reason: 'AUTH_REQUIRED'});
});

// Codex #806 r4991511276: the QGV detail reads the session's validated private publication.
test('loadDetail: the session\'s validated private publication goes to the detail part; none before a load; none after sign-out', async () => {
  const w = world({answer: ok({'/private/qgv': [200, kisDoc()], '/private/classification': [503, {error: {code: 'PRIVATE_NOT_READY'}}]})});
  const seen = [];
  const Part = {load: async (env, {publication}) => { seen.push([publication, env.QgvOfficial === RealOfficial]); return {state: 'AVAILABLE', inventory: () => [], detail: () => null}; }};
  const g = {...G, QgvOfficial: RealOfficial, SecQgv2: {}, Part};
  assert.deepEqual(await w.reader.loadDetail(g), {ok: false, reason: 'AUTH_REQUIRED'});
  await w.client.connect();
  assert.deepEqual(await w.reader.loadDetail(g), {ok: false, reason: 'DETAIL_NO_PUBLICATION'});
  let p = w.reader.load(g); await w.auto();
  assert.equal((await p).ok, true);
  const n = w.calls.length;
  const d = await w.reader.loadDetail(g);
  assert.equal(d.ok, true);
  assert.equal(seen.length, 1);
  assert.equal(RealOfficial.provider(seen[0][0]), 'KIS');
  assert.equal(seen[0][1], true);
  assert.equal(w.calls.length, n, 'no second request for the publication');
  assert.deepEqual(await w.reader.loadDetail({...g, Part: {load: async () => ({state: 'SOURCE_MISMATCH'})}}), {ok: false, reason: 'DETAIL_SOURCE_MISMATCH'});
  assert.deepEqual(await w.reader.loadDetail({}), {ok: false, reason: 'DETAIL_READER_MISSING'});
  w.client.disconnect();
  assert.deepEqual(await w.reader.loadDetail(g), {ok: false, reason: 'AUTH_REQUIRED'});
});

// Codex #806 review 7882205337: an optional classification of another edition, answered before the official edition, must not
// fix the session's edition; the official edition loads and the classification is read again next time.
test('optional classification of another edition answered first: the official edition still loads, the classification is read again', async () => {
  let day = '2026-12-17';
  const w = world();
  await w.client.connect();
  const g = {...G, QgvOfficial: RealOfficial};
  const answerFirst = async (first) => {
    for (let i = 0; i < 20 && w.pending.length < 2; i++) await tick();
    const order = [...w.pending].sort((a, b) => (new URL(a.url).pathname === first ? -1 : new URL(b.url).pathname === first ? 1 : 0));
    w.pending.length = 0;
    for (const p of order) {
      const path = new URL(p.url).pathname;
      p.resolve(200, path === '/private/classification' ? doc('classification', {classification: {}}, day) : baseDoc(IEX(), {}, '2026-12-18'));
      await tick();
    }
  };
  let p = w.reader.load(g); await answerFirst('/private/classification');
  let r = await p;
  assert.deepEqual([r.ok, r.data && r.data.source.edition_day, r.data && r.data.source.classification_reason], [true, '2026-12-18', 'PRIVATE_EDITION_CHANGED']);
  // The server is fixed: both 12/18. Only the classification is asked again; the kept edition is not.
  day = '2026-12-18';
  p = w.reader.load(g);
  for (let i = 0; i < 20 && !w.pending.length; i++) await tick();
  w.pending.shift().resolve(200, doc('classification', {classification: {}}, day));
  r = await p;
  assert.equal(r.ok, true);
  assert.notEqual(r.data.source.classification_reason, 'PRIVATE_EDITION_CHANGED');
  assert.deepEqual(routes(w.calls).sort(), ['/private/classification', '/private/classification', '/private/qgv']);
  // A later document of another edition is still refused (no mixing once the edition is fixed).
  const c = w.reader.loadCompany('charts', 'SYNA', g); await tick();
  w.pending.shift().resolve(200, doc('charts', {key: 'SYNA'}, '2026-12-17'));
  assert.deepEqual(await c, {ok: false, reason: 'PRIVATE_EDITION_CHANGED'});
});

test('a macro answer kept before the official edition under another edition is dropped and read again', async () => {
  const evidence = {schema: 'macro-evidence/2', kind: 'MACRO_EVIDENCE_LINES'};
  let mday = '2026-12-17';
  const w = world({answer: (path) => (path === '/private/macro' ? [200, doc('macro', {evidence, lights: {}}, mday)] : path === '/private/qgv' ? [200, baseDoc(IEX(), {}, '2026-12-18')] : path === '/private/classification' ? [503, {error: {code: 'PRIVATE_NOT_READY'}}] : null)});
  await w.client.connect();
  const g = {...G, QgvOfficial: RealOfficial, MacroEvidence: {validate: v => v}};
  let p = w.reader.loadMacro(g); await w.auto();
  assert.equal((await p).ok, true);
  p = w.reader.load(g); await w.auto();
  assert.equal((await p).ok, true);
  mday = '2026-12-18';
  p = w.reader.loadMacro(g); await w.auto();
  assert.equal((await p).ok, true);
  assert.equal(routes(w.calls).filter(x => x === '/private/macro').length, 2, 'the old-edition macro was read again');
});

// #807 (consultant 12/20 08:01Z): the screen refuses a kept body (charts: null) -> invalidate -> the server is fixed -> read again.
test('invalidate: a kept answer the screen refused is read again from the server, bounded by the same retry limit', async () => {
  let body = null;
  const w = world({answer: (path) => (path === '/private/charts' ? [200, doc('charts', {key: 'SYNA', charts: body})] : null)});
  assert.deepEqual(w.reader.invalidate('charts', 'SYNA'), {ok: false, reason: 'AUTH_REQUIRED'});
  await w.client.connect();
  const ask = async () => { const p = w.reader.loadCompany('charts', 'SYNA', G); await w.auto(); return p; };
  assert.deepEqual(w.reader.invalidate('charts', 'SYNA'), {ok: false, reason: 'NOT_KEPT'});
  let r = await ask();
  assert.deepEqual([r.ok, r.doc.charts], [true, null]);
  assert.deepEqual(w.reader.invalidate('charts', 'SYNA'), {ok: true}, 'the screen says PRIVATE_DOC_INVALID');
  body = {trends: {}};
  r = await ask();
  assert.deepEqual([r.ok, r.doc.charts], [true, {trends: {}}]);
  assert.equal((await ask()).ok, true);
  assert.equal(w.calls.length, 2, 'kept again after the re-read');
  // Bounded: invalidations count as failures of that read (3 per session), then no request.
  body = null;
  assert.equal(w.reader.invalidate('charts', 'SYNA').ok, true);
  await ask();
  assert.equal(w.reader.invalidate('charts', 'SYNA').ok, true);
  assert.deepEqual(await ask(), {ok: false, reason: 'PRIVATE_RETRY_LIMIT'});
  assert.equal(w.calls.length, 3);
  // Refusals without a request: the official edition, bad kinds and keys.
  for (const [k, key] of [['qgv', null], ['charts', 'bad key'], ['macro', 'SYNA'], ['nope', null]]) assert.deepEqual(w.reader.invalidate(k, key), {ok: false, reason: 'REQUEST_INVALID'}, k);
  assert.equal(w.calls.length, 3);
});

// Codex #806 r4991877318: an impossible calendar day is refused at the envelope and never kept.
test('an impossible calendar day (2026-02-30) is refused in every private document and not kept', async () => {
  for (const bad of ['2026-02-30', '2026-13-01', '2026-04-31']) {
    let day = bad;
    const w = world({answer: (path) => (path === '/private/charts' ? [200, doc('charts', {key: 'SYNA'}, day)] : null)});
    await w.client.connect();
    let p = w.reader.loadCompany('charts', 'SYNA', G); await w.auto();
    assert.deepEqual(await p, {ok: false, reason: 'PRIVATE_DOC_INVALID'}, bad);
    day = '2026-02-28';
    p = w.reader.loadCompany('charts', 'SYNA', G); await w.auto();
    assert.equal((await p).ok, true);
    assert.equal(w.calls.length, 2, 'read again after the refusal');
  }
  const w = world({answer: ok({'/private/qgv': [200, kisDoc(undefined, {price_source_since: '2026-02-30'})], '/private/classification': [503, {error: {code: 'PRIVATE_NOT_READY'}}]})});
  await w.client.connect();
  const p = w.reader.load({...G, QgvOfficial: RealOfficial}); await w.auto();
  assert.deepEqual(await p, {ok: false, reason: 'PRIVATE_DOC_INVALID'}, 'switch day');
});
