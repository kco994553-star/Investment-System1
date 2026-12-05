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
    const lines = [{ scope:'company', key:companyId, name:record.companyName ?? null, members:1,
      statistic:'COMPANY', axes:company, reason:null }];
    if (record.companyName != null && (typeof record.companyName !== 'string' || !record.companyName.trim())) return invalid();
    for (const scope of ['market','sector','subindustry']) {
      const comparison = comparisons[scope], median = record.comparisons?.[scope]?.median;
      const line = {scope, key:comparison.key, name:null, members:null, statistic:'MEDIAN',
        axes:null, reason:comparison.reason ?? 'MEDIAN_NOT_PUBLISHED'};
      if (median !== undefined) {
        if (!median || comparison.key === null || typeof median.name !== 'string' || !median.name.trim() ||
            !Number.isSafeInteger(median.members) || median.members < 0) return invalid();
        const points = series(median.axes,true);
        if (!points || points.some((p,i) => p.n > median.members || p.n !== comparison.axes[i].n)) return invalid();
        Object.assign(line,{name:median.name, members:median.members, axes:points, reason:null});
      }
      lines.push(line);
    }
    return { state: record.state, companyId, asOf: record.asOf, axes: company, comparisons, lines };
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
