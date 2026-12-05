// Projection of one eligible private producer snapshot. All three-valued tests return true, false or null.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).patternFilter = api;
})(globalThis, function () {
  const NEAR_BP = 300;
  const STATES = ['FORMED', 'CONFIRMED_OBSERVING'];
  const DIRECTIONS = ['UP', 'DOWN', 'NEUTRAL'];
  function matchPattern(row, kind, direction, state) {
    if (!row || !Array.isArray(row.live_objects) || !row.evaluated_kinds?.includes(kind)
        || !(direction === 'ANY' || DIRECTIONS.includes(direction))
        || !(state === 'ANY' || STATES.includes(state))) return null;
    return row.live_objects.some(o => o.kind === kind && (direction === 'ANY' || o.direction === direction)
      && STATES.includes(o.state) && (state === 'ANY' || o.state === state));
  }
  function proximity(distance, absent) {
    if (distance?.bp === null) return distance.reason === absent ? false : null;
    return Number.isFinite(distance?.bp) && distance.bp >= 0 && distance.reason === null ? distance.bp <= NEAR_BP : null;
  }
  function current(row, chip) {
    if (!row) return null;
    switch (chip) {
      case 'NEAR_SUPPORT': return proximity(row.support, 'NO_ACTIVE_SUPPORT');
      case 'NEAR_RESISTANCE': return proximity(row.resistance, 'NO_ACTIVE_RESISTANCE');
      case 'INSIDE_ZONE': return typeof row.inside_zone === 'boolean' ? row.inside_zone : null;
      case 'NO_UPPER_RESISTANCE':
        return typeof row.has_upper_resistance === 'boolean' ? !row.has_upper_resistance : null;
      default: return null;
    }
  }
  function stateBucket(row, kind, direction) {
    const observing = matchPattern(row, kind, direction, 'CONFIRMED_OBSERVING');
    if (observing === null) return null;
    if (observing) return 'CONFIRMED_OBSERVING';
    return matchPattern(row, kind, direction, 'FORMED') ? 'FORMED' : 'NONE';
  }
  // Called once per member of the chosen scope; missing selected inputs stay out of evaluable.
  function counts(results) {
    let evaluable = 0, matched = 0;
    for (const conditions of results) {
      if (!conditions.every(c => typeof c === 'boolean')) continue;
      evaluable++;
      if (conditions.every(Boolean)) matched++;
    }
    return {matched, evaluable, total:results.length};
  }
  return Object.freeze({NEAR_BP, matchPattern, current, stateBucket, counts});
});
