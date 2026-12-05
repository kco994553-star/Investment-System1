'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { load } = require('./chart-sensitivity');
const engine = require('../web_assets/pattern-engine');
const bars = require('../web_assets/chart-bars');
const history = require('../web_assets/pattern-history');
const defaults = require('../web_assets/pattern-config-defaults');
const boardAPI = require('../web_app/tech-screen');
const catalogue = require('../../research/chart_display_presets.json');
const vectors = require('../../../../tests/fixtures/pattern_engine_reference_v1.json');
const boards = require('../../../../tests/fixtures/technical_leaderboard_v1.json');
const source = vectors.cases.find(x => x.id === 'pivots_zigzag_daily').input;
const hash = x => createHash('sha256').update(engine.canonicalJson(x)).digest('hex');
const daySeries = bars.normalize(source.history);
const read = (profile, series = daySeries) => load({ profile,
  readBars: () => ({ state: 'LIVE', series, actions: source.actions }) });

test('profiles match adopted indicator catalogue and pivot hashes for both timeframes', async () => {
  const ids = new Set();
  for (const [name, original] of Object.entries(catalogue.profiles)) {
    for (const series of [daySeries, bars.weekly(daySeries, source.actions)]) {
      const run = await read(name, series);
      assert.equal(run.state, 'LIVE');
      const s = run.metadata.settings;
      assert.deepEqual(s.sma.value, original.moving_average_periods);
      assert.deepEqual(s.bollinger.value, [original.bollinger_period, original.bollinger_standard_deviations]);
      assert.deepEqual(s.macd.value, [original.macd_fast, original.macd_slow, original.macd_signal]);
      assert.equal(s.rsi.value, original.rsi_period);
      assert.deepEqual(s.zone.value, { sensitive: {D:2,W:1}, standard: {D:3,W:2}, smooth: {D:5,W:3} }[name]);
      const params = { ...defaults.params, PIVOT_K: s.zone.value };
      assert.equal(run.metadata.pattern_rules.zone.params_sha256, hash(params));
      assert.equal(run.settings_id, hash(run.metadata));
      ids.add(run.settings_id);
    }
  }
  assert.equal(ids.size, 6);
});

test('official history and adopted leaderboard output stay identical after both exploration runs', async () => {
  const inputPin = hash(daySeries);
  const board = boardAPI.validate(boards.cases.interior_remainder_23).value.boards[0].board;
  const evaluate = () => [...boardAPI.evaluate(board, [{metric:'momentum_3m',condition:'ge_median'}]).rows];
  const previousFilter = structuredClone(evaluate());
  const official = await read(undefined);
  assert.deepEqual(official.result, engine.run(daySeries, defaults, source.actions));
  const book = history.createBook();
  assert.ok(book.append(official.result, daySeries.read_at).added > 0);
  const before = structuredClone(book.historyFor(official.result).records());
  for (const name of ['sensitive', 'smooth']) {
    const run = await read(name);
    assert.equal(run.result.run_mode, 'USER_SETTINGS');
    assert.equal(boardAPI.validate(run.result).ok, false);
    assert.notEqual(run.metadata.pattern_rules.zone.params_sha256, official.result.params_sha256);
    assert.throws(() => book.append(run.result, daySeries.read_at), /HISTORY_USER_SETTINGS_REFUSED/);
    assert.deepEqual(book.historyFor(official.result).records(), before);
    assert.deepEqual(evaluate(), previousFilter);
  }
  assert.equal(hash(daySeries), inputPin);
  assert.deepEqual(await read('standard'), official);
});

test('identity binds the input; unknown profile, missing inputs and read errors stay distinct', async () => {
  const revised = structuredClone(daySeries);
  revised.read_at = '2030-06-22T00:00:00Z';
  assert.notEqual((await read('smooth', revised)).settings_id, (await read('smooth')).settings_id);
  assert.equal((await read('other')).reason, 'UNKNOWN_PROFILE');
  for (const state of ['NOT_COLLECTED', 'OUT_OF_SCOPE']) assert.deepEqual(await load({ readBars: () => ({state}) }), {state});
  assert.equal((await load({ readBars: () => { throw Error('fixture'); } })).state, 'UNAVAILABLE');
});

test('each setting has an independent identity and keeps all ten other defaults', async () => {
  const readBars = () => ({state:'LIVE', series:daySeries, actions:source.actions});
  const plain = await load({readBars});
  const keys = Object.keys(plain.metadata.settings);
  assert.equal(keys.length, 11);
  const ids = new Set([plain.settings_id]);
  for (const key of keys) {
    const changed = await load({readBars, settings:{[key]:'sensitive'}});
    assert.equal(changed.label, '내 설정 포함 · 공식 아님');
    assert.throws(() => history.createBook().append(changed.result, daySeries.read_at), /HISTORY_USER_SETTINGS_REFUSED/);
    ids.add(changed.settings_id);
    for (const other of keys) {
      const item = changed.metadata.settings[other];
      assert.equal(item.profile, other === key ? 'sensitive' : 'standard');
      if (other === key && key === 'returnMonths') assert.notEqual(item.returnSmoothingSessions, plain.metadata.settings[key].returnSmoothingSessions);
      else if (other === key) assert.notDeepEqual(item.value, plain.metadata.settings[key].value);
      else assert.deepEqual(item, plain.metadata.settings[other]);
    }
  }
  assert.equal(ids.size, 12);
  assert.deepEqual(await read('smooth'), await load({readBars, settings:Object.fromEntries(keys.map(k => [k,'smooth']))}));
  for (const settings of [{zone:null}, {typo:'smooth'}, [], null]) {
    assert.deepEqual(await load({settings, readBars}), {state:'UNAVAILABLE',reason:'UNKNOWN_PROFILE'});
  }
});

test('mixed group settings only return the requested family from its selected engine run', async () => {
  const counts = {zone:0,box:0,double:0};
  const signals = require('../../../../tests/fixtures/pattern_signals_reference_v1.json');
  const kinds = {zone:['SUPPORT_RESISTANCE_ZONE'], box:['BOX_BREAKOUT_UP','BOX_BREAKDOWN'], double:['DOUBLE_BOTTOM','DOUBLE_TOP']};
  const settings = {zone:'sensitive', box:'standard', double:'smooth'};
  for (const c of signals.cases.filter(c => c.operation === 'run' && c.input.timeframe === 'D').slice(0,70)) {
    const series = bars.normalize(c.input.history);
    const readBars = () => ({state:'LIVE',series,actions:c.input.actions});
    const mixed = await load({readBars,settings});
    assert.equal(mixed.result.run_mode,'USER_SETTINGS');
    for (const [key, names] of Object.entries(kinds)) {
      const sourceRules = mixed.metadata.pattern_rules[key];
      const params = {...defaults.params, PIVOT_K: mixed.metadata.settings[key].value};
      const rules = settings[key] === 'standard' ? defaults :
        {...defaults, rule_version:sourceRules.rule_version, params, params_sha256:hash(params)};
      const result = engine.run(series, rules, c.input.actions);
      const expected = result.objects.filter(obj => names.includes(obj.pattern));
      counts[key] += expected.length;
      assert.deepEqual(mixed.groups[key].objects,expected);
      assert.deepEqual(mixed.groups[key].transitions,result.transitions.filter(tr => names.includes(tr.pattern)));
    }
  }
  for (const n of Object.values(counts)) assert.ok(n > 0, JSON.stringify(counts));
});

test('chart and comparisons use the same canonical periods; browser bundle supplies config without a request', async () => {
  const vm = require('node:vm'), fs = require('node:fs');
  const config = require('./indicator-settings.json');
  const browser = {PatternEngine: engine, PatternConfigDefaults: defaults, crypto, TextEncoder, structuredClone,
    IS2ScopeParts: {indicatorSettings: config}, fetch: () => assert.fail('unexpected fetch')};
  vm.runInNewContext(fs.readFileSync(require.resolve('./chart-sensitivity'), 'utf8'), browser);
  for (const name of Object.keys(config.profiles)) {
    const run = await read(name);
    const chosen = run.metadata.settings, shared = config.profiles[name];
    for (const key of ['returnMonths','volatilityMonths','relativeSessions','volumeBars']) {
      assert.deepEqual(chosen[key].value, shared[key]);
    }
    assert.equal(chosen.returnMonths.returnSmoothingSessions, shared.returnSmoothingSessions);
    const browserResult = await browser.IS2ScopeParts.chartSensitivity.load({profile:name,
      readBars: () => ({state:'LIVE',series:daySeries,actions:source.actions})});
    assert.equal(browserResult.settings_id, run.settings_id);
  }
});
