// Display/exploration only. The caller supplies an already-authorized series in RAM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../web_assets/pattern-engine.js'), require('../web_assets/pattern-config-defaults.js'));
  } else {
    (root.IS2ScopeParts ||= {}).chartSensitivity = factory(root.PatternEngine, root.PatternConfigDefaults);
  }
})(globalThis, function (engine, defaults) {
  'use strict';
  const version = 'company-chart-sensitivity/1';
  const edition = 'pattern-exploration/1';
  const profiles = {
    sensitive: { sma: [10, 30, 60], bollinger: [10, 2], rsi: 7, macd: [6, 13, 5], pivot: { D: 2, W: 1 } },
    standard: { sma: [20, 60, 120], bollinger: [20, 2], rsi: 14, macd: [12, 26, 9], pivot: { D: 3, W: 2 } },
    smooth: { sma: [30, 90, 180], bollinger: [30, 2], rsi: 21, macd: [18, 39, 14], pivot: { D: 5, W: 3 } },
  };
  const basePin = '941af1ffd8d6cfdb8afdfd48eb13d32ba0978131b468197e44d851096ba03e5b';
  const digest = async data => {
    const bytes = new TextEncoder().encode(engine.canonicalJson(data));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  };

  async function load(view) {
    try {
      const profile = view.profile === undefined ? 'standard' : view.profile;
      if (typeof profile !== 'string' || !Object.hasOwn(profiles, profile)) {
        return { state: 'UNAVAILABLE', reason: 'UNKNOWN_PROFILE' };
      }
      if (!engine || defaults?.rule_version !== 'pattern-rules/1' || defaults.params_sha256 !== basePin) {
        return { state: 'UNAVAILABLE', reason: 'RULE_EDITION_UNAVAILABLE' };
      }
      const settings = structuredClone(profiles[profile]);
      const input = structuredClone(await view.readBars());
      if (input?.state === 'NOT_COLLECTED' || input?.state === 'OUT_OF_SCOPE') return { state: input.state };
      if (input?.state !== 'LIVE' && input?.state !== 'STALE') return { state: 'UNAVAILABLE', reason: 'BARS_UNAVAILABLE' };
      const { series, actions } = input;
      // Preserve the shipped object's identity in standard mode. A distinct rule object is always USER_SETTINGS.
      let rules = defaults;
      if (profile !== 'standard') {
        const params = { ...defaults.params, PIVOT_K: { ...settings.pivot } };
        rules = { ...defaults, rule_version: edition + '/' + profile, params, params_sha256: await digest(params) };
      }
      const inputSha = await digest({ series, actions });
      const result = engine.run(series, rules, actions);
      const end = series.bars.findLast(bar => bar.state === 'COMPLETE');
      const evaluationDay = end ? (result.timeframe === 'D' ? end.session_date : end.known_at) : null;
      const metadata = {
        version, pattern_edition: edition, profile, settings, rule_version: result.rule_version,
        params_sha256: result.params_sha256, input_sha256: inputSha, symbol: result.symbol,
        timeframe: result.timeframe, basis: series.basis, evaluation_day: evaluationDay, read_at: series.read_at, run_mode: result.run_mode,
      };
      return { state: input.state, label: result.run_mode === 'OFFICIAL' ? '공식 감지' : '내 설정 탐색 · 공식 아님',
        settings_id: await digest(metadata), metadata, result };
    } catch {
      return { state: 'UNAVAILABLE', reason: 'EXPLORATION_INPUT_INVALID' };
    }
  }
  return Object.freeze({ load });
});
