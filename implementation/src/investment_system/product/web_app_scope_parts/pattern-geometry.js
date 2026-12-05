// Reference-compatible measurements. Eligibility (confirmed pivot, complete bar, continuity) belongs to the producer.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).patternGeometry = api;
})(globalThis, function () {
  function line(a, b) {
    if (![...a, ...b].every(Number.isFinite) || b[0] <= a[0]) return null;
    const slope = (b[1] - a[1]) / (b[0] - a[0]);
    return [slope, a[1] - slope * a[0]];
  }
  function apex(upper, lower) {
    if (!upper || !lower || upper[0] === lower[0]) return null;
    return (lower[1] - upper[1]) / (upper[0] - lower[0]);
  }
  function candle(bar) {
    const [open, high, low, close] = bar;
    if (!bar.every(Number.isFinite) || high < Math.max(open, close) || low > Math.min(open, close)) return null;
    return [Math.abs(close-open), high-Math.max(open,close), Math.min(open,close)-low, high-low];
  }
  function gap(previous, current) {
    if (!candle(previous) || !candle(current)) return null;
    return Math.max(0,current[2]-previous[1]) - Math.max(0,previous[2]-current[1]);
  }
  function live_objects(transitions, asOf, ruleVersion, paramsSha256) {
    const objects = new Map();
    for (const row of transitions) {
      if (row.rule_version !== ruleVersion || row.params_sha256 !== paramsSha256) throw Error('RULE_MISMATCH');
      if (row.known_at <= asOf && row.object_kind === 'SIGNAL') objects.set(row.object_id, row);
    }
    const formed_ids = [], confirmed_observing_ids = [];
    let ended_count = 0;
    for (const key of [...objects.keys()].sort()) {
      const row = objects.get(key);
      if (row.event === 'OBSERVATION_ENDED') ended_count++;
      else if (row.state === 'FORMED') formed_ids.push(key);
      else if (row.state === 'CONFIRMED') confirmed_observing_ids.push(key);
    }
    return {formed_ids, confirmed_observing_ids, ended_count};
  }
  return Object.freeze({line, apex, candle, gap, live_objects});
});
