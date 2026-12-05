// RAM-only adapter for producer scores. No fetch, DOM, storage or price calculations.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).statRadarValues = api;
})(globalThis, function () {
  'use strict';
  const axes = Object.freeze(['q', 'g', 'v', 'price_stability', 'drawdown_defense', 'relative_strength']);
  const groups = ['market', 'sector', 'subindustry', 'same_type'];
  const types = ['growth', 'value', 'dividend', 'quality', 'cyclical', 'defensive', 'leader', 'theme'];
  const typeVersion = 'company-display-type/2026-12-05.3';
  const invalid = () => ({ state: 'UNAVAILABLE', reason: 'RADAR_VIEW_INVALID' });
  const score = value => typeof value === 'number' && value >= 0 && value <= 100;
  const reasonCode = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value);
  const validCell = cell => cell && (score(cell.value) ? cell.reason === null :
    cell.value === null && reasonCode(cell.reason));

  function series(cells, comparison) {
    const rows = [];
    for (const axis of axes) {
      const cell = cells?.[axis];
      if (!validCell(cell)) return null;
      const row = { axis, value: cell.value, reason: cell.reason };
      if (comparison) {
        if (!Number.isSafeInteger(cell.n) || cell.n < 0 || cell.n > 503) return null;
        if (cell.n < 5 && (cell.value !== null || cell.reason !== 'PEER_COUNT_LT_5')) return null;
        if (cell.n >= 5 && cell.reason === 'PEER_COUNT_LT_5') return null;
        row.n = cell.n;
      }
      rows.push(row);
    }
    return rows;
  }

  function project(companyId, record) {
    if (!companyId || typeof companyId !== 'string' || record?.companyId !== companyId) return invalid();
    if (['NOT_COLLECTED', 'OUT_OF_SCOPE', 'UNAVAILABLE'].includes(record.state)) {
      return reasonCode(record.reason) ? { state: record.state, reason: record.reason } : invalid();
    }
    if (!['LIVE', 'STALE'].includes(record.state) || !/^\d{4}-\d{2}-\d{2}$/.test(record.asOf)) return invalid();
    const date = new Date(record.asOf + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== record.asOf) return invalid();
    const company = series(record.axes, false);
    if (!company) return invalid();
    const comparisons = {};
    for (const group of groups) {
      const entry = record.comparisons?.[group];
      if (!entry && group === 'market' && !Object.hasOwn(record.comparisons ?? {}, 'market')) {
        comparisons.market = { key: null, axes: null, reason: 'MARKET_COMPARISON_PENDING' };
        continue;
      }
      if (!entry) return invalid();
      if (entry.key === null) {
        if (!reasonCode(entry.reason) || entry.axes != null) return invalid();
        comparisons[group] = { key: null, reason: entry.reason, axes: null };
        continue;
      }
      if (typeof entry.key !== 'string' || !entry.key.trim() || entry.reason !== null) return invalid();
      if (group === 'market' && entry.key !== 'operating') return invalid();
      if (group === 'same_type' && (!types.includes(entry.key) || entry.version !== typeVersion)) return invalid();
      const values = series(entry.axes, true);
      if (!values) return invalid();
      comparisons[group] = { key: entry.key, axes: values, reason: null };
      if (group === 'same_type') comparisons[group].version = typeVersion;
    }
    return { state: record.state, companyId, asOf: record.asOf, axes: company, comparisons };
  }

  async function load(view) {
    try {
      const companyId = view?.companyId;
      if (!companyId || typeof companyId !== 'string' || typeof view.readRadar !== 'function') return invalid();
      return project(companyId, await view.readRadar(companyId));
    } catch {
      return { state: 'UNAVAILABLE', reason: 'RADAR_READ_FAILED' };
    }
  }
  return Object.freeze({ axes, load });
});
