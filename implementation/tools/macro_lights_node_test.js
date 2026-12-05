'use strict';
// Macro lights v1 (PLAYBOOK_V1 13-5): JS == Python reference vectors, CONFIG == macro_lights_v1.json, RAM-only state API. Synthetic only.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const W = path.join(__dirname, '../src/investment_system/product/web_assets');
const M = require(path.join(W, 'macro-lights.js'));
const vectors = JSON.parse(fs.readFileSync(path.join(__dirname, '../tests/fixtures/macro_lights_v1_vectors.json'), 'utf8'));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/investment_system/macro/macro_lights_v1.json'), 'utf8'));
const FN = {employment_light: M.employmentLight, inflation_light: M.inflationLight, curve_light: M.curveLight, market_light: M.marketLight,
  credit_light: M.creditLight, macro_state: M.macroState};

for (const c of vectors.cases) test('python reference vector ' + c.id, () => {
  assert.equal(c.synthetic, true);
  const args = structuredClone(c.args), before = JSON.stringify(args);
  assert.deepStrictEqual(FN[c.fn](...args), JSON.parse(c.expected_json));
  assert.equal(JSON.stringify(args), before, 'input not mutated');
});
test('embedded CONFIG equals macro_lights_v1.json (v1 · UNCALIBRATED, sell decisions off)', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(M.CONFIG)), CONFIG);
  assert.equal(M.CONFIG.version, 'v1'); assert.equal(M.CONFIG.status, 'UNCALIBRATED'); assert.equal(M.CONFIG.sell_decisions, false);
  assert.equal(vectors.config_id, CONFIG.id); assert.equal(vectors.config_version, CONFIG.version);
});
test('vectors cover every light reason and state reason', () => {
  const text = JSON.stringify(vectors.cases.map(c => JSON.parse(c.expected_json)));
  for (const code of ['LIT', 'NOT_LIT', 'NO_DATA', 'INVALID_INPUT', 'CONFLICTING_DUPLICATE', 'WINDOW_INCOMPLETE', 'INSUFFICIENT_HISTORY', 'BASE_MONTH_MISSING',
    'VALUE_MISSING', 'LIT_COUNT_GE_3', 'MARKET_AND_CREDIT_LIT', 'INFLATION_GT_8PCT_WITH_OTHER_LIT', 'LIT_COUNT_EQ_2', 'INFLATION_GT_8PCT_ALONE', 'INFLATION_GT_5PCT_AND_GROWTH_LT_0', 'LIT_COUNT_LE_1',
    'AVAILABLE_LT_3']) assert.ok(text.includes('"' + code + '"'), code);
  for (const state of ['NORMAL', 'WARNING', 'CRISIS']) assert.ok(text.includes('"state":"' + state + '"'), state);
});
test('M-RULE C (2026-10-15): CPI > 8% alone is WARNING, with another light lit it is CRISIS; other rules unchanged', () => {
  assert.equal(M.CONFIG.state.crisis_inflation_other_lit_min, 1);
  assert.deepStrictEqual(M.CONFIG.revisions.map(r => [r.id, r.decided_on, r.source_section]), [['M-RULE-C', '2026-10-15', 'PLAYBOOK_V1 18']]);
  assert.equal(M.CONFIG.revisions[0].status, 'HYPOTHESIS'); assert.ok(M.CONFIG.revisions[0].text.startsWith('가설(검증 중)'));
  const L = o => Object.assign({employment: false, inflation: false, curve: false, market: false, credit: false}, o);
  let s = M.macroState(L({inflation: true}), 0.09, 0.03);
  assert.deepStrictEqual([s.state, s.reasons], ['WARNING', ['INFLATION_GT_8PCT_ALONE']]);
  for (const other of ['employment', 'curve', 'market', 'credit']) {
    s = M.macroState(L({inflation: true, [other]: true}), 0.09, 0.03);
    assert.deepStrictEqual([s.state, s.reasons], ['CRISIS', ['INFLATION_GT_8PCT_WITH_OTHER_LIT']], other);
  }
  s = M.macroState({inflation: true, employment: null, curve: null, market: null, credit: null}, 0.09, 0.03);
  assert.deepStrictEqual([s.state, s.reasons], ['WARNING', ['INFLATION_GT_8PCT_ALONE', 'AVAILABLE_LT_3']], 'unavailable lights are not "other lit"');
  s = M.macroState(L({inflation: true}), 0.09, -0.01);
  assert.deepStrictEqual([s.state, s.reasons], ['WARNING', ['INFLATION_GT_8PCT_ALONE', 'INFLATION_GT_5PCT_AND_GROWTH_LT_0']]);
  s = M.macroState(L({inflation: true, employment: true}), 0.08, 0.03);
  assert.deepStrictEqual([s.state, s.reasons], ['WARNING', ['LIT_COUNT_EQ_2']], 'exactly 8% is not > 8%');
  assert.deepStrictEqual(M.macroState(L({market: true, credit: true}), 0.02, 0.02).reasons, ['MARKET_AND_CREDIT_LIT']);
  assert.deepStrictEqual(M.macroState(L({employment: true, curve: true, market: true}), 0.02, 0.02).reasons, ['LIT_COUNT_GE_3']);
  assert.deepStrictEqual(M.macroState(L({employment: true, curve: true}), 0.02, 0.02).reasons, ['LIT_COUNT_EQ_2']);
  assert.deepStrictEqual(M.macroState(L({inflation: true}), 0.06, -0.01).reasons, ['INFLATION_GT_5PCT_AND_GROWTH_LT_0']);
  assert.equal(M.macroState(L({inflation: true}), 0.06, 0.01).state, 'NORMAL');
});
test('missing values are never zero: a null light is excluded, not counted as off', () => {
  const s = M.macroState({employment: null, inflation: null, curve: false}, null, null);
  assert.deepStrictEqual(s, {state: 'NORMAL', lit_count: 0, available_count: 1, low_confidence: true, reasons: ['LIT_COUNT_LE_1', 'AVAILABLE_LT_3']});
  assert.equal(M.employmentLight([['2031-01', null]]).lit, null);
});
test('merge: public lights + device lights; credit stays blocked until HYG/IEF are in the Worker allowlist', () => {
  assert.deepStrictEqual([...M.WORKER_ALLOWED], ['SPY','HYG','IEF']);
  M.clearDevice();
  assert.equal(M.current(), null);
  const bundle = {'macro-screen.json': {as_of: '2031-05-01T00:00:00+00:00', data: {growth_inflation_v0: {axes: {Growth: {state: 'LIVE', value: '-0.01', period: '2031Q1'}}},
    macro_lights_v1: {lights: {
      employment: {state: 'LIVE', lit: true, reason: 'LIT', as_of: '2031-04', source: 's', values: {period: '2031-04', avg3: 4.6, low12: 4, low12_count: 12, gap: 0.6}},
      inflation: {state: 'LIVE', lit: true, reason: 'LIT', as_of: '2031-04', source: 's', values: {period: '2031-04', base_period: '2030-04', yoy: 0.06}},
      curve: {state: 'NOT_AVAILABLE', lit: null, reason: 'SOURCE_NOT_COLLECTED', as_of: null, source: 's', values: {date: null, ten_year: null, three_month: null, spread: null, run_days: null}}}}}}};
  const m = M.merge(bundle);
  assert.equal(m.lights.credit.reason, 'DEVICE_NOT_LOADED'); assert.equal(m.lights.credit.lit, null); assert.equal(m.lights.credit.estimate, true);
  assert.equal(m.lights.market.reason, 'DEVICE_NOT_LOADED');
  assert.deepStrictEqual(m.reasons, ['LIT_COUNT_EQ_2', 'INFLATION_GT_5PCT_AND_GROWTH_LT_0', 'AVAILABLE_LT_3']);
  assert.deepStrictEqual(M.current(), {state: 'WARNING', lit_count: 2, available_count: 2, low_confidence: true});
  const withMarket = M.merge(bundle, {market: {lit: true, reason: 'LIT'}, credit: {lit: true, reason: 'LIT'}});
  assert.equal(withMarket.state, 'CRISIS'); assert.deepStrictEqual(withMarket.reasons, ['LIT_COUNT_GE_3','MARKET_AND_CREDIT_LIT']);
  assert.equal(withMarket.lights.credit.lit, true);
  const empty = M.merge({});
  assert.deepStrictEqual(M.current(), {state: null, lit_count: 0, available_count: 0, low_confidence: true});
  assert.equal(empty.lights.employment.reason, 'SOURCE_NOT_COLLECTED');
  const copy = M.current(); copy.state = 'CRISIS'; assert.equal(M.current().state, null, 'current() returns a copy');
});
test('device readiness never requests prices without opt-in, approved origin and session', () => {
  assert.equal(M.readiness({}, {}, null), 'OFF');
  const view = {PrivateHistory: {parseWorkerOrigin: v => v}, localStorage: {getItem: () => 'https://a.b.workers.dev'}};
  assert.equal(M.readiness(view, {privateHistoryEnabled: true, privateHistoryWorkerOrigin: 'https://c.d.workers.dev'}, null), 'ORIGIN_UNAPPROVED');
  assert.equal(M.readiness(view, {privateHistoryEnabled: true, privateHistoryWorkerOrigin: 'https://a.b.workers.dev'}, null), 'AUTH_REQUIRED');
  assert.equal(M.readiness(view, {privateHistoryEnabled: true, privateHistoryWorkerOrigin: 'https://a.b.workers.dev'}, {state: () => ({connected: true})}), 'READY');
});
test('module source holds no storage writes, logging or network beyond the session Worker fetch and the public file read', () => {
  const src = fs.readFileSync(path.join(W, 'macro-lights.js'), 'utf8');
  for (const bad of ['setItem', 'console.', 'indexedDB', 'sendBeacon', 'XMLHttpRequest', 'fetch(']) assert.ok(!src.includes(bad), bad);
  assert.ok(src.includes('session.fetchHistory('));
  // load() (owner 2026-12-05) reads macro-screen.json only through PublicScreens.loadFile, the old screen's own read and check.
  assert.equal((src.match(/\.loadFile\(/g) || []).length, 1);
});
// load(view) for the new screen (DC-116, owner 2026-12-05): one file, the old whole-file check, never current().
function served(payload, {status = 200, raw} = {}) {
  const calls = [];
  const view = {fetch: async (name, init) => { calls.push([name, init]); return {ok: status === 200, status, text: async () => raw !== undefined ? raw : JSON.stringify(payload)}; }};
  return {view, calls};
}
test('load(view): reads macro-screen.json once with the old options and returns the three public lights, device lights not loaded', async () => {
  const MF = require('./web_app_macro_fixture.js');
  M.clearDevice(); M.merge({}); const before = M.current();
  const {view, calls} = served(MF.macroScreen());
  const r = await M.load(view);
  assert.equal(r.status, 'LOADED');
  assert.deepEqual(calls.map((c) => c[0]), ['macro-screen.json']);
  const init = calls[0][1];
  assert.deepEqual([init.cache, init.credentials, init.referrerPolicy, init.redirect], ['no-store', 'omit', 'no-referrer', 'error']);
  const v = r.value;
  assert.deepEqual(['employment', 'inflation', 'curve'].map((n) => [v.lights[n].lit, v.lights[n].reason, v.lights[n].state]),
    [[true, 'LIT', 'LIVE'], [false, 'NOT_LIT', 'LIVE'], [true, 'LIT', 'LIVE']]);
  assert.equal(v.lights.market.reason, 'DEVICE_NOT_LOADED'); assert.equal(v.lights.market.lit, null);
  assert.equal(v.lights.credit.reason, 'DEVICE_NOT_LOADED'); assert.equal(v.lights.credit.estimate, true);
  assert.equal(v.state, 'WARNING'); assert.equal(v.lit_count, 2); assert.equal(v.available_count, 3);
  assert.deepEqual(v, M.merge({'macro-screen.json': MF.macroScreen()}, null), 'the same shape and values as merge() without device rows');
  M.clearDevice(); M.merge({});
  await M.load(view);
  assert.deepEqual(M.current(), before, 'load() never sets current()');
  assert.ok(Object.isFrozen(r) && Object.isFrozen(v) && Object.isFrozen(v.lights) && Object.isFrozen(v.lights.curve) && Object.isFrozen(v.reasons));
});
test('load(view): not read, refused, without the block, or without public-screens.js is a status, never a light', async () => {
  const MF = require('./web_app_macro_fixture.js');
  assert.deepEqual(await M.load(served(null, {status: 404}).view), {status: 'NOT_AVAILABLE', value: null});
  assert.deepEqual(await M.load({fetch: async () => { throw new TypeError('offline'); }}), {status: 'NOT_AVAILABLE', value: null});
  assert.deepEqual(await M.load(served(null, {raw: 'x'.repeat(2 * 1024 * 1024 + 1)}).view), {status: 'NOT_AVAILABLE', value: null}, 'too large');
  assert.deepEqual(await M.load(served(null, {raw: '{'}).view), {status: 'INVALID', value: null});
  const bad = MF.macroScreen(); bad.data.macro_lights_v1.lights.curve.lit = false;
  assert.deepEqual(await M.load(served(bad).view), {status: 'INVALID', value: null}, 'requirePublicBlock refuses a light that disagrees with its values');
  const none = MF.macroScreen(); delete none.data.macro_lights_v1;
  assert.deepEqual(await M.load(served(none).view), {status: 'NOT_PUBLISHED', value: null}, 'a valid file without the block');
  const ac = new AbortController(); ac.abort();
  assert.deepEqual(await M.load({fetch: async (n, init) => { if (init.signal.aborted) throw new DOMException('aborted', 'AbortError'); return {ok: true, text: async () => '{}'}; }}, {signal: ac.signal}), {status: 'NOT_AVAILABLE', value: null});
  // In a page without public-screens.js (no module, no PublicScreens global) nothing is read.
  const vm = require('node:vm'), box = {globalThis: null}; box.globalThis = box;
  vm.runInNewContext(fs.readFileSync(path.join(W, 'macro-lights.js'), 'utf8'), box);
  let asked = 0;
  assert.deepEqual({...await box.MacroLights.load({fetch: async () => { asked++; return {ok: true, text: async () => '{}'}; }})}, {status: 'READER_MISSING', value: null});
  assert.equal(asked, 0);
});
test('macro screen marks the lights reference-only while the playbook gate is off (M-239), and not when it is on', () => {
  const node = tag => ({tag, attrs: {}, kids: [], text: '', setAttribute(k, v) { this.attrs[k] = String(v); }, append(...n) { this.kids.push(...n); },
    replaceChildren(...n) { this.kids = n; }, addEventListener() {}, set textContent(v) { this.text = String(v); }, get textContent() { return this.text + this.kids.map(k => k.textContent).join(''); }});
  const doc = {createElement: node, createTextNode: t => ({textContent: t})}, find = (n, attr) => n.attrs?.[attr] !== undefined ? n : (n.kids || []).map(k => find(k, attr)).find(Boolean);
  const CFG = require(path.join(W, 'playbook-config-defaults.js')), prior = globalThis.PlaybookConfigDefaults;
  assert.equal(CFG.macro.gate_active, false);
  const merged = M.merge({}, {market: {lit: true, reason: 'LIT'}, credit: {lit: true, reason: 'LIT'}});
  try {
    globalThis.PlaybookConfigDefaults = CFG;
    const host = {ownerDocument: doc, ...node('div')}, card = M.render(host, merged, {locale: 'ko-KR'});
    assert.equal(find(card, 'data-macro-lights-verdict').attrs['data-macro-lights-verdict'], merged.state, 'state is still shown');
    assert.match(find(card, 'data-macro-reference-only').textContent, /참고 표시 · 과거 재생 완료 전에는 확대 차단·U3에 쓰지 않음/);
    assert.match(find(M.render(host, merged, {locale: 'en-US'}), 'data-macro-reference-only').textContent, /Reference only/);
    globalThis.PlaybookConfigDefaults = {...CFG, macro: {...CFG.macro, gate_active: true}};
    assert.equal(find(M.render(host, merged, {locale: 'ko-KR'}), 'data-macro-reference-only'), undefined);
  } finally { if (prior === undefined) delete globalThis.PlaybookConfigDefaults; else globalThis.PlaybookConfigDefaults = prior; M.clearDevice(); }
});
