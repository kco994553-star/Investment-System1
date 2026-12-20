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
const QgvOfficial = {validate: async p => p, validateKis: async p => p, FRESH_SESSIONS: 2, nyToday: () => DAY, sessionsAfter: () => 0};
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
  const baseline = publication('2099-01-01'); baseline.price_source = {provider: 'IEX_HIST'};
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
  p = w.reader.loadMacro({MacroEvidence: {validate: () => null}}); await w.auto();
  assert.deepEqual(await p, {ok: false, reason: 'MACRO_INVALID'});
  assert.equal(w.calls.length, 1);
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

// Codex #806 repro 2 / bot finding 1: a KIS edition is never put through the IEX validator and no IEX source is borrowed.
test('price source: the real validator checks the IEX baseline; a KIS edition needs its own KIS validator (fails closed without it)', async () => {
  const RealOfficial = require('../web_assets/qgv-official.js');
  const fixture = require('../../../../tools/qgv_official_fixture.js');
  const real = {...G, QgvOfficial: RealOfficial};
  const run = async (qgv, g = real) => {
    const w = world({answer: ok({'/private/qgv': [200, qgv], '/private/classification': [503, {error: {code: 'PRIVATE_NOT_READY'}}]})});
    await w.client.connect();
    const p = w.reader.load(g); await w.auto();
    return p;
  };
  const iex = JSON.parse(fixture.PUB_TEXT), basis = iex.times.price_basis_date;
  assert.equal(iex.price_source.provider, 'IEX_HIST');
  // The baseline through the site's own validator.
  const b = await run(doc('qgv', {price_source: 'BASELINE_20261111', price_source_since: null, publication: JSON.parse(fixture.PUB_TEXT)}, basis));
  assert.deepEqual([b.ok, b.data.source.price_source, b.data.source.price_basis_date], [true, 'BASELINE_20261111', basis]);
  // A KIS edition that carries the IEX source: refused before any validator.
  let called = 0;
  const spy = {...real, QgvOfficial: {...RealOfficial, validate: async p => { called++; return RealOfficial.validate(p); }}};
  assert.deepEqual(await run(doc('qgv', {price_source: 'KIS_CLOSE', price_source_since: basis, publication: JSON.parse(fixture.PUB_TEXT)}, basis), spy),
    {ok: false, reason: 'PRIVATE_PRICE_SOURCE_MISMATCH'});
  assert.equal(called, 0);
  // A KIS edition that names KIS: the real reader has no KIS validator yet, so it fails closed (never the IEX one).
  const kisPub = JSON.parse(fixture.PUB_TEXT); kisPub.price_source = {...kisPub.price_source, provider: 'KIS'};
  assert.equal(typeof RealOfficial.validateKis, 'undefined');
  assert.deepEqual(await run(doc('qgv', {price_source: 'KIS_CLOSE', price_source_since: basis, publication: kisPub}, basis), spy),
    {ok: false, reason: 'PRIVATE_VALIDATOR_MISSING'});
  assert.equal(called, 0);
  // A baseline that names KIS is refused too.
  assert.deepEqual(await run(doc('qgv', {price_source: 'BASELINE_20261111', price_source_since: null, publication: kisPub}, basis)),
    {ok: false, reason: 'PRIVATE_PRICE_SOURCE_MISMATCH'});
});
