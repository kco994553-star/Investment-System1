// Display/exploration only. The caller supplies an already-authorized series in RAM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../web_assets/pattern-engine.js'), require('../web_assets/pattern-config-defaults.js'), require('./indicator-settings.json'));
  } else {
    (root.IS2ScopeParts ||= {}).chartSensitivity = factory(root.PatternEngine, root.PatternConfigDefaults, root.IS2ScopeParts.indicatorSettings);
  }
})(globalThis, function (engine, defaults, indicatorSettings) {
  'use strict';
  const version = 'company-chart-sensitivity/1';
  const edition = 'item-chart-exploration/1';
  const profiles = {
    sensitive: { sma: [10, 30, 60], bollinger: [10, 2], rsi: 7, macd: [6, 13, 5],
      pivot: {D:2, W:1} },
    standard: { sma: [20, 60, 120], bollinger: [20, 2], rsi: 14, macd: [12, 26, 9],
      pivot: {D:3, W:2} },
    smooth: { sma: [30, 90, 180], bollinger: [30, 2], rsi: 21, macd: [18, 39, 14],
      pivot: {D:5, W:3} },
  };
  const patterns = {
    zone: ['SUPPORT_RESISTANCE_ZONE'],
    box: ['BOX_BREAKOUT_UP', 'BOX_BREAKDOWN'],
    double: ['DOUBLE_BOTTOM', 'DOUBLE_TOP'],
  };
  const items = ['sma', 'bollinger', 'rsi', 'macd', 'returnMonths', 'volatilityMonths', 'relativeSessions',
    'volumeBars', ...Object.keys(patterns)];
  const basePin = '941af1ffd8d6cfdb8afdfd48eb13d32ba0978131b468197e44d851096ba03e5b';
  const digest = async data => {
    const bytes = new TextEncoder().encode(engine.canonicalJson(data));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  };

  async function load(view) {
    try {
      const supplied = view.settings === undefined ? {} : view.settings;
      const all = view.profile === undefined ? 'standard' : view.profile;
      if (!supplied || ![Object.prototype, null].includes(Object.getPrototypeOf(supplied)) ||
          Object.keys(supplied).some(key => !items.includes(key)) ||
          typeof all !== 'string' || !Object.hasOwn(profiles, all)) return { state: 'UNAVAILABLE', reason: 'UNKNOWN_PROFILE' };
      if (indicatorSettings?.version !== 'indicator-settings/1') return {state:'UNAVAILABLE',reason:'INDICATOR_SETTINGS_UNAVAILABLE'};
      const settings = {};
      for (const key of items) {
        const profile = Object.hasOwn(supplied, key) ? supplied[key] : all;
        if (typeof profile !== 'string' || !Object.hasOwn(profiles, profile)) return { state: 'UNAVAILABLE', reason: 'UNKNOWN_PROFILE' };
        const field = Object.hasOwn(patterns, key) ? 'pivot' : key;
        const shared = indicatorSettings.profiles[profile];
        const source = Object.hasOwn(profiles[profile], field) ? profiles[profile] : shared;
        if (!Object.hasOwn(source, field)) return {state:'UNAVAILABLE',reason:'INDICATOR_SETTINGS_UNAVAILABLE'};
        settings[key] = {profile, value: structuredClone(source[field])};
        if (key === 'returnMonths') settings[key].returnSmoothingSessions = shared.returnSmoothingSessions;
      }
      if (!engine || defaults?.rule_version !== 'pattern-rules/1' || defaults.params_sha256 !== basePin) {
        return { state: 'UNAVAILABLE', reason: 'RULE_EDITION_UNAVAILABLE' };
      }
      const input = structuredClone(await view.readBars());
      if (input?.state === 'NOT_COLLECTED' || input?.state === 'OUT_OF_SCOPE') return { state: input.state };
      if (input?.state !== 'LIVE' && input?.state !== 'STALE') return { state: 'UNAVAILABLE', reason: 'BARS_UNAVAILABLE' };
      const { series, actions } = input;
      const runs = new Map();
      const groups = {};
      const patternRules = {};
      for (const [key, kinds] of Object.entries(patterns)) {
        const {profile, value: pivot} = settings[key];
        if (!runs.has(profile)) {
          let rules = defaults;
          if (profile !== 'standard') {
            const params = {...defaults.params, PIVOT_K: pivot};
            rules = {...defaults, rule_version: edition + '/' + profile, params, params_sha256: await digest(params)};
          }
          runs.set(profile, engine.run(series, rules, actions));
        }
        const run = runs.get(profile);
        groups[key] = {objects: run.objects.filter(obj => kinds.includes(obj.pattern)),
          transitions: run.transitions.filter(tr => kinds.includes(tr.pattern))};
        patternRules[key] = {profile, rule_version: run.rule_version, params_sha256: run.params_sha256, source_mode: run.run_mode};
      }
      const official = items.every(key => settings[key].profile === 'standard');
      const end = series.bars.findLast(bar => bar.state === 'COMPLETE');
      const evaluationDay = end ? (series.timeframe === 'D' ? end.session_date : end.known_at) : null;
      const metadata = {
        version, indicator_settings_version: indicatorSettings.version, pattern_edition: edition, settings, pattern_rules: patternRules,
        input_sha256: await digest({series, actions}), symbol: series.symbol, timeframe: series.timeframe,
        basis: series.basis, evaluation_day: evaluationDay, read_at: series.read_at, run_mode: official ? 'OFFICIAL' : 'USER_SETTINGS',
      };
      const result = official ? runs.get('standard') : {run_mode: 'USER_SETTINGS', groups};
      return {state: input.state, label: official ? '공식 감지' : '내 설정 포함 · 공식 아님',
        settings_id: await digest(metadata), metadata, result, groups};
    } catch {
      return { state: 'UNAVAILABLE', reason: 'EXPLORATION_INPUT_INVALID' };
    }
  }
  return Object.freeze({ load });
});
