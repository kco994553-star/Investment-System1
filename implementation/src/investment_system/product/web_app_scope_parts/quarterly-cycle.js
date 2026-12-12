// Duration statistics for one published sector or industry, in calendar quarters.
(function (root, factory) {
  const api = Object.freeze({summarize: factory()});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).quarterlyCycle = api;
})(globalThis, function () {
  'use strict';
  const phases = ['RECOVERY', 'EXPANSION', 'SLOWDOWN', 'CONTRACTION'];
  return function summarize(rows) {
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
  };
});
