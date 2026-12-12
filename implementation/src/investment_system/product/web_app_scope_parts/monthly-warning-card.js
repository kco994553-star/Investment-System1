// Static reader for Main's public month-end warning card.
(function (root, factory) {
  const api = Object.freeze(factory());
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).monthlyWarningCard = api;
})(globalThis, function () {
  'use strict';
  const ids = ['E09', 'E13', 'E14', 'E16', 'E17', 'E21', 'E22', 'E25', 'E26', 'E36'];
  const importance = ['high','high','normal','low','normal','normal','low','low','normal','normal'];
  const phases = ['GOOD', 'NORMAL', 'CAUTION', 'WARNING'];
  const keys = (obj, names) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === names.length && names.every(name => Object.hasOwn(obj, name));
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const month = value => typeof value === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
  const ordinal = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
  function validPoint(point, period) {
    if (!keys(point, ['phase','reason','source_hash','cutoff'])) return false;
    const [year, number] = period.split('-').map(Number);
    const end = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
    if (typeof point.cutoff !== 'string' || !point.cutoff.startsWith(end + 'T') ||
        !/T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(point.cutoff) ||
        !Number.isFinite(Date.parse(point.cutoff))) return false;
    const hash = typeof point.source_hash === 'string' && /^[a-f0-9]{64}$/.test(point.source_hash);
    if (point.phase === null) return (hash || point.source_hash === null) &&
      typeof point.reason === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(point.reason);
    return phases.includes(point.phase) && hash && point.reason === null;
  }
  function validRun(row) {
    const history = row.history, phase = history.at(-1).phase;
    const n = row.current_run_months, lower = row.run_is_lower_bound;
    if (phase === null) return n === null && lower === null;
    let index = history.length - 1;
    while (index >= 0 && history[index].phase === phase) index--;
    const visible = history.length - 1 - index;
    if (!Number.isSafeInteger(n) || n < visible || typeof lower !== 'boolean') return false;
    return index < 0 || (n === visible && lower === (history[index].phase === null));
  }
  function parse(doc) {
    if (!keys(doc, ['schema','as_of_month','rule_version','persistence_months','months','indicators']) ||
        doc.schema !== 'monthly-warning-card/1' || !text(doc.rule_version) ||
        ![1,2,3].includes(doc.persistence_months) || !Array.isArray(doc.months) ||
        doc.months.length < 12 || doc.months.length > 24 || doc.months.at(-1) !== doc.as_of_month ||
        !Array.isArray(doc.indicators) || doc.indicators.length !== ids.length) return null;
    const months = [...doc.months];
    if (!months.every((m,i) => month(m) && (!i || ordinal(m) === ordinal(months[i-1]) + 1))) return null;
    const indicators = [];
    for (const [i,row] of doc.indicators.entries()) {
      if (!keys(row, ['id','name','importance','history','current_run_months','run_is_lower_bound']) ||
          row.id !== ids[i] || !text(row.name) || row.importance !== importance[i] ||
          !Array.isArray(row.history) || row.history.length !== months.length ||
          ![...row.history].every((point,j) => validPoint(point, months[j])) || !validRun(row)) return null;
      const history = Object.freeze(row.history.map(point => Object.freeze({...point})));
      indicators.push(Object.freeze({...row, history}));
    }
    return Object.freeze({...doc, months:Object.freeze(months), indicators:Object.freeze(indicators)});
  }
  return {parse};
});
