// Duration statistics for one published sector or industry, in calendar quarters.
(function (root, factory) {
  const api = Object.freeze(factory());
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).quarterlyCycle = api;
})(globalThis, function () {
  'use strict';
  const phases = ['RECOVERY', 'EXPANSION', 'SLOWDOWN', 'CONTRACTION'];
  function summarize(rows) {
    if (!Array.isArray(rows)) return null;
    const lengths = new Map(phases.map(phase => [phase, []]));
    let previousQuarter = null, current = null, elapsed = 0, startObserved = false;
    for (const row of rows) {
      if (!row || typeof row.quarter !== 'string' || !/^[1-9]\d{3}-Q[1-4]$/.test(row.quarter) ||
          !(row.phase === null || lengths.has(row.phase))) return null;
      const quarter = Number(row.quarter.slice(0, 4)) * 4 + Number(row.quarter[6]);
      if (previousQuarter !== null && quarter <= previousQuarter) return null;
      const consecutive = previousQuarter !== null && quarter === previousQuarter + 1;
      if (consecutive && current === row.phase && current !== null) {
        elapsed++;
      } else {
        const transition = consecutive && current !== null && row.phase !== null;
        if (transition && startObserved) lengths.get(current).push(elapsed);
        startObserved = transition;
        elapsed = row.phase === null ? 0 : 1;
      }
      current = row.phase;
      previousQuarter = quarter;
    }
    const stats = {};
    let cycle = 0;
    for (const [phase, samples] of lengths) {
      samples.sort((a, b) => a - b);
      const count = samples.length;
      const median = count ? (samples[Math.floor((count - 1) / 2)] + samples[Math.floor(count / 2)]) / 2 : null;
      stats[phase] = Object.freeze({count, median});
      if (cycle !== null) cycle = median === null ? null : cycle + median;
    }
    return Object.freeze({phase: current, observed_current_length: elapsed || null,
      current_is_lower_bound: current === null ? null : !startObserved,
      phases: Object.freeze(stats), typical_cycle: cycle});
  }

  function exact(value, fields) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
  }

  function parse(doc) {
    if (!exact(doc, ['schema', 'as_of_quarter', 'rule_version', 'scopes']) ||
        doc.schema !== 'quarterly-scope-cycle/1-draft' || typeof doc.as_of_quarter !== 'string' ||
        !/^[1-9]\d{3}-Q[1-4]$/.test(doc.as_of_quarter) || typeof doc.rule_version !== 'string' ||
        !doc.rule_version.trim() || !Array.isArray(doc.scopes)) return null;
    const seen = new Set(), scopes = [];
    for (const scope of doc.scopes) {
      if (!exact(scope, ['kind', 'id', 'name', 'rows']) || !['sector', 'industry'].includes(scope.kind) ||
          typeof scope.id !== 'string' || !scope.id.trim() || typeof scope.name !== 'string' ||
          !scope.name.trim() || !Array.isArray(scope.rows)) return null;
      const key = scope.kind + ':' + scope.id;
      if (seen.has(key) || (scope.rows.length && scope.rows.at(-1)?.quarter !== doc.as_of_quarter) ||
          !scope.rows.every(row => exact(row, ['quarter', 'phase'])) || !summarize(scope.rows)) return null;
      seen.add(key);
      const rows = Object.freeze(scope.rows.map(row => Object.freeze({...row})));
      scopes.push(Object.freeze({...scope, rows}));
    }
    return Object.freeze({...doc, scopes: Object.freeze(scopes)});
  }
  return {parse, summarize};
});
