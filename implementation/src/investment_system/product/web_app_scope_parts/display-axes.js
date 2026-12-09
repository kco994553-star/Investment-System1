// Public projection of the dated operating SEC pack.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else (root.IS2ScopeParts ||= {}).displayAxes = factory(root);
})(globalThis, function (root) {
  'use strict';
  const pending = new WeakMap();
  const tags = new Set(['fast_grower', 'stalwart', 'slow_grower', 'cyclical', 'earnings_decline', 'reit_asset_review']);
  const reasons = new Set(['SOURCE_UNAVAILABLE', 'REVENUE_CAGR_MISSING', 'CYCLICAL_UNRESOLVED']);
  function fields(object, keys) {
    return object !== null && typeof object === 'object' && !Array.isArray(object) &&
      Object.keys(object).length === keys.length && keys.every(k => Object.hasOwn(object, k));
  }
  function codes(values, allowed) {
    return Array.isArray(values) && values.every(v => allowed.has(v)) && new Set(values).size === values.length;
  }
  function decode(doc) {
    const invalid = () => { throw new Error('INVALID_AXES'); };
    if (!fields(doc, ['version', 'as_of', 'records']) || doc.version !== 'operating-display-axes/1' ||
        typeof doc.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3,6}Z$/.test(doc.as_of) ||
        new Date(doc.as_of).toISOString() !== doc.as_of.slice(0, 23) + 'Z' || !doc.records || Array.isArray(doc.records) ||
        typeof doc.records !== 'object' || Object.keys(doc.records).length !== 504) invalid();
    const records = new Map();
    for (const [id, row] of Object.entries(doc.records)) {
      if (!/^(?:NYSE|NASDAQ|BATS):[A-Z][A-Z0-9.]{0,15}$/.test(id) ||
          !fields(row, ['growth', 'cycle', 'tags', 'stale', 'reasons']) ||
          ![null, 'low', 'medium', 'high'].includes(row.growth) || ![null, 'cyclical', 'not_cyclical'].includes(row.cycle) ||
          typeof row.stale !== 'boolean' || !codes(row.tags, tags) || !codes(row.reasons, reasons)) invalid();
      Object.freeze(row.tags);
      Object.freeze(row.reasons);
      records.set(id, Object.freeze(row));
    }
    return Object.freeze({state: 'ready', reason: null, asOf: doc.as_of, get: id => records.get(id) ?? null});
  }
  async function read(view) {
    const failed = reason => Object.freeze({state: 'failed', reason, asOf: null, get: () => null});
    try {
      const response = await view.fetch('operating-display-axes.json', {
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
      });
      if (!response.ok) return failed('FILE_UNAVAILABLE');
      try { return decode(await response.json()); }
      catch { return failed('INVALID_AXES'); }
    } catch { return failed('FILE_UNAVAILABLE'); }
  }
  function load(view = root) {
    if (!pending.has(view)) pending.set(view, read(view));
    return pending.get(view);
  }
  return Object.freeze({load});
});
