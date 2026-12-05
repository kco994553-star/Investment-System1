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
      assert.deepEqual(s.sma, original.moving_average_periods);
      assert.deepEqual(s.bollinger, [original.bollinger_period, original.bollinger_standard_deviations]);
      assert.deepEqual(s.macd, [original.macd_fast, original.macd_slow, original.macd_signal]);
      assert.equal(s.rsi, original.rsi_period);
      assert.deepEqual(s.pivot, { sensitive: {D:2,W:1}, standard: {D:3,W:2}, smooth: {D:5,W:3} }[name]);
      const params = { ...defaults.params, PIVOT_K: s.pivot };
      assert.equal(run.result.params_sha256, hash(params));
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
    assert.notEqual(run.result.params_sha256, official.result.params_sha256);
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
